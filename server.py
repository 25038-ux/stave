#!/usr/bin/env python3
"""STAVE web server: the built app plus same-origin model and voice proxies.

Owner order, 16 Dec 2026: STAVE must be LLM-backed. A browser cannot hold a
provider key, so this server is the only place a key lives. It serves `dist/`
and forwards:
  POST /v1/chat/completions     -> fixed gateway origin, allowlisted model.
  POST /v1/audio/speech         -> gateway TTS (PCM24k stream or WAV).
  POST /v1/audio/transcriptions -> gateway Whisper transcription (multipart).
  GET  /health                  -> readiness plus voice capabilities (no keys).

Properties:
- The client can only reach these routes, with bounded bodies and outputs. No
  arbitrary proxying. The chat path stays non-streaming.
- If the gateway is down or slow the proxies return a JSON error quickly, and
  the client router answers from the local teacher instead of stalling.
- Static files are served from one directory with traversal blocked.
- No prompt, reply or audio content is logged. No credential is logged or
  returned.
"""
from __future__ import annotations

import json
import mimetypes
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(os.environ.get("STAVE_DIST", Path(__file__).resolve().parent / "dist")).resolve()
BIND = os.environ.get("STAVE_BIND", "127.0.0.1")
PORT = int(os.environ.get("STAVE_PORT", "8080"))
GATEWAY_URL = os.environ.get("STAVE_GATEWAY", "http://127.0.0.1:4080/v1/chat/completions")
GATEWAY_TOKEN = os.environ.get("STAVE_GATEWAY_TOKEN", "").strip()


def _gateway_base() -> str:
    explicit = os.environ.get("STAVE_GATEWAY_BASE", "").strip().rstrip("/")
    if explicit:
        return explicit
    base = GATEWAY_URL.split("/v1/", 1)[0]
    return base.rstrip("/")


GATEWAY_BASE = _gateway_base()
# Voice and MathCAT upstreams may live on separate local services. Chat always
# goes to GATEWAY_URL; voice routes prefer STAVE_VOICE_BASE and otherwise fall
# back to GATEWAY_BASE for compatibility with a combined gateway.
VOICE_BASE = os.environ.get("STAVE_VOICE_BASE", "").strip().rstrip("/") or GATEWAY_BASE
MATHCAT_BASE = os.environ.get("STAVE_MATHCAT", "http://127.0.0.1:4091").strip().rstrip("/")
ALLOWED_MODELS = {
    # The learner's brain. Explabs leads on the local gateway with Groq,
    # Gemini, OpenRouter, NVIDIA, OpenCode and Ollama as backup routes.
    "noesis-tutor",
    "noesis-code",
    "noesis-primary",
    "noesis-fast",
    "noesis-explabs",
    "muse-ember-1.1-free",
}
MAX_BODY = 256 * 1024
MAX_SPEECH_BODY = 64 * 1024
MAX_AUDIO_BODY = 12 * 1024 * 1024
MAX_MESSAGES = 40
MAX_TOKENS = 1024
MAX_SPEECH_CHARS = 4000
UPSTREAM_TIMEOUT = 25.0
HEALTH_UPSTREAM_TIMEOUT = 0.7
RATE_PER_MINUTE = 60
RATE_BURST = 12
VOICE_RATE_PER_MINUTE = 240
VOICE_RATE_BURST = 40
ALLOW_ORIGIN = os.environ.get("STAVE_ALLOW_ORIGIN", "").strip()

_RATE_LOCK = threading.Lock()
_RATE: dict[str, deque[float]] = {}
_VOICE_RATE: dict[str, deque[float]] = {}


def _rate_ok(table: dict[str, deque[float]], ip: str, per_minute: int, burst: int) -> bool:
    now = time.monotonic()
    with _RATE_LOCK:
        bucket = table.setdefault(ip, deque())
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= max(burst, per_minute):
            return False
        bucket.append(now)
        if len(table) > 4096:
            for key in list(table)[:1024]:
                if key != ip:
                    table.pop(key, None)
        return True


def rate_ok(ip: str) -> bool:
    return _rate_ok(_RATE, ip, RATE_PER_MINUTE, RATE_BURST)


def voice_rate_ok(ip: str) -> bool:
    return _rate_ok(_VOICE_RATE, ip, VOICE_RATE_PER_MINUTE, VOICE_RATE_BURST)


def clean_messages(raw: object) -> list[dict[str, str]] | None:
    if not isinstance(raw, list) or not raw or len(raw) > MAX_MESSAGES:
        return None
    out: list[dict[str, str]] = []
    for message in raw:
        if not isinstance(message, dict):
            return None
        role = message.get("role")
        content = message.get("content")
        if role not in ("system", "user", "assistant") or not isinstance(content, str):
            return None
        if len(content) > 32_000:
            return None
        out.append({"role": role, "content": content})
    return out


# The gateway can be unreachable or answer without a voice block; /health must
# still report every field below, or the request raises and the shell gets an
# empty (ERR_EMPTY_RESPONSE) reply instead of a page.
VOICE_EMPTY = {"tts": [], "stt": [], "liveWarm": 0, "cloudflare": False}


def gateway_voice() -> dict[str, object]:
    """Reads the gateway's capability summary (never any key)."""
    url = VOICE_BASE + "/health"
    request = urllib.request.Request(url, headers={"User-Agent": "stave-web/1.0"}, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=HEALTH_UPSTREAM_TIMEOUT) as response:
            if response.status != 200:
                return VOICE_EMPTY
            body = json.loads(response.read(64 * 1024))
    except Exception:
        return VOICE_EMPTY
    voice = body.get("voice") if isinstance(body, dict) else None
    tts = voice.get("tts") if isinstance(voice, dict) else None
    stt = voice.get("stt") if isinstance(voice, dict) else None
    tts_chain = [str(x) for x in tts.get("chain", [])] if isinstance(tts, dict) else []
    stt_chain = [str(x) for x in stt.get("chain", [])] if isinstance(stt, dict) else []
    live_warm = int(tts.get("liveWarm", 0)) if isinstance(tts, dict) else 0
    cloudflare = bool(stt.get("cloudflare")) if isinstance(stt, dict) else False
    return {"tts": tts_chain[:8], "stt": stt_chain[:8], "liveWarm": live_warm, "cloudflare": cloudflare}


class Handler(BaseHTTPRequestHandler):
    server_version = "stave-web/1.0"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: object) -> None:  # noqa: D401 - no prompt content
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))

    def _headers(self, status: int, content_type: str, length: int) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store" if content_type.startswith("application/json") else "no-cache")
        if ALLOW_ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ALLOW_ORIGIN)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        self.end_headers()

    def _json(self, status: int, payload: dict[str, object]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self._headers(status, "application/json; charset=utf-8", len(body))
        if self.command != "HEAD":
            self.wfile.write(body)

    def _read_raw(self, limit: int) -> bytes | None:
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            self._json(411, {"error": "length_required"})
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._json(400, {"error": "bad_length"})
            return None
        if length <= 0 or length > limit:
            self._json(413, {"error": "body_too_large"})
            return None
        try:
            return self.rfile.read(length)
        except OSError:
            self._json(400, {"error": "bad_body"})
            return None

    def do_OPTIONS(self) -> None:  # noqa: N802
        if not ALLOW_ORIGIN:
            return self._json(405, {"error": "cors_disabled"})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", ALLOW_ORIGIN)
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:  # noqa: N802
        self._static(head=True)

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path == "/health":
            voice = gateway_voice()
            return self._json(
                200,
                {
                    "status": "ready",
                    "gateway": bool(GATEWAY_URL),
                    "dist": ROOT.is_dir(),
                    "voice": {
                        "tts": voice["tts"],
                        "stt": voice["stt"],
                        "liveWarm": voice["liveWarm"],
                        "cloudflare": voice["cloudflare"],
                    },
                },
            )
        self._static(head=False)

    def _static(self, head: bool) -> None:
        path = unquote(urlparse(self.path).path)
        if path in ("", "/"):
            path = "/index.html"
        target = (ROOT / path.lstrip("/")).resolve()
        try:
            target.relative_to(ROOT)
        except ValueError:
            return self._json(404, {"error": "not_found"})
        if not target.is_file():
            # A single-page app: unknown paths return the shell, not a listing.
            target = ROOT / "index.html"
            if not target.is_file():
                return self._json(404, {"error": "not_found"})
        body = target.read_bytes()
        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if content_type == "text/html":
            content_type = "text/html; charset=utf-8"
        self._headers(200, content_type, len(body))
        if not head:
            self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path == "/v1/chat/completions":
            return self._chat()
        if path == "/v1/audio/speech":
            return self._speech()
        if path == "/v1/audio/transcriptions":
            return self._transcriptions()
        if path == "/v1/mathcat":
            return self._mathcat()
        return self._json(404, {"error": "not_found"})

    def _chat(self) -> None:
        raw = self._read_raw(MAX_BODY)
        if raw is None:
            return
        ip = self.client_address[0]
        if not rate_ok(ip):
            return self._json(429, {"error": "rate_limited"})
        try:
            body = json.loads(raw)
        except (ValueError, OSError):
            return self._json(400, {"error": "bad_json"})
        if not isinstance(body, dict):
            return self._json(400, {"error": "bad_json"})

        model = body.get("model", "noesis-tutor")
        if model not in ALLOWED_MODELS:
            return self._json(400, {"error": "model_not_allowed"})
        messages = clean_messages(body.get("messages"))
        if messages is None:
            return self._json(400, {"error": "bad_messages"})
        try:
            max_tokens = int(body.get("max_tokens", 256))
        except (TypeError, ValueError):
            return self._json(400, {"error": "bad_max_tokens"})
        max_tokens = max(16, min(MAX_TOKENS, max_tokens))

        payload = json.dumps(
            {"model": model, "messages": messages, "max_tokens": max_tokens, "stream": False}
        ).encode("utf-8")
        headers = {"Content-Type": "application/json", "User-Agent": "stave-web/1.0"}
        if GATEWAY_TOKEN:
            headers["Authorization"] = "Bearer " + GATEWAY_TOKEN
        request = urllib.request.Request(GATEWAY_URL, data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=UPSTREAM_TIMEOUT) as response:
                raw = response.read()
                status = response.status
        except urllib.error.HTTPError as error:
            raw = error.read()[:4096]
            status = error.code
        except (urllib.error.URLError, TimeoutError, OSError):
            return self._json(502, {"error": "upstream_unavailable"})

        if status != 200:
            return self._json(502, {"error": "upstream_error", "status": status})
        self._headers(200, "application/json; charset=utf-8", len(raw))
        self.wfile.write(raw)

    def _speech(self) -> None:
        raw = self._read_raw(MAX_SPEECH_BODY)
        if raw is None:
            return
        if not voice_rate_ok(self.client_address[0]):
            return self._json(429, {"error": "rate_limited"})
        try:
            body = json.loads(raw)
        except (ValueError, OSError):
            return self._json(400, {"error": "bad_json"})
        if not isinstance(body, dict):
            return self._json(400, {"error": "bad_json"})
        text = body.get("input")
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_SPEECH_CHARS:
            return self._json(400, {"error": "bad_input"})
        want_wav = body.get("response_format") == "wav" or body.get("stream") is False
        upstream_payload: dict[str, object] = {
            "model": "stave-voice",
            "input": text.strip(),
            "stream": not want_wav,
        }
        voice = body.get("voice")
        if isinstance(voice, str) and voice.isascii() and voice.isalnum() and 1 <= len(voice) <= 24:
            upstream_payload["voice"] = voice
        if want_wav:
            upstream_payload["response_format"] = "wav"
        request = urllib.request.Request(
            VOICE_BASE + "/v1/audio/speech",
            data=json.dumps(upstream_payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Accept": "audio/wav" if want_wav else "audio/L16",
                "User-Agent": "stave-web/1.0",
            },
            method="POST",
        )
        try:
            response = urllib.request.urlopen(request, timeout=UPSTREAM_TIMEOUT + 5)
        except urllib.error.HTTPError as error:
            error.read(256)
            return self._json(502, {"error": "speech_unavailable"})
        except (urllib.error.URLError, TimeoutError, OSError):
            return self._json(502, {"error": "speech_unavailable"})

        try:
            content_type = response.headers.get("Content-Type", "audio/L16;rate=24000;channels=1")
            provider = response.headers.get("X-Voice-Provider", "stave-voice")
            if want_wav:
                audio = response.read(MAX_AUDIO_BODY)
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(audio)))
                self.send_header("X-Voice-Provider", provider)
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
                self.wfile.write(audio)
                return
            # Stream PCM chunks as they arrive. HTTP/1.1 without Content-Length:
            # the response ends when this connection closes.
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("X-Voice-Provider", provider)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            total = 0
            while True:
                chunk = response.read(4096)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
                total += len(chunk)
                if total > MAX_AUDIO_BODY:
                    break
        except (OSError, TimeoutError):
            pass
        finally:
            try:
                response.close()
            except Exception:
                pass

    def _transcriptions(self) -> None:
        raw = self._read_raw(MAX_AUDIO_BODY)
        if raw is None:
            return
        if not voice_rate_ok(self.client_address[0]):
            return self._json(429, {"error": "rate_limited"})
        content_type = self.headers.get("Content-Type", "")
        if not content_type.lower().startswith("multipart/form-data"):
            return self._json(400, {"error": "multipart_required"})
        request = urllib.request.Request(
            VOICE_BASE + "/v1/audio/transcriptions",
            data=raw,
            headers={"Content-Type": content_type, "User-Agent": "stave-web/1.0", "Accept": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=UPSTREAM_TIMEOUT) as response:
                body = response.read(256 * 1024)
                provider = response.headers.get("X-Voice-Provider", "stave-whisper")
        except urllib.error.HTTPError as error:
            error.read(256)
            return self._json(502, {"error": "transcription_unavailable"})
        except (urllib.error.URLError, TimeoutError, OSError):
            return self._json(502, {"error": "transcription_unavailable"})
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Voice-Provider", provider)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _mathcat(self) -> None:
        raw = self._read_raw(MAX_SPEECH_BODY)
        if raw is None:
            return
        if not voice_rate_ok(self.client_address[0]):
            return self._json(429, {"error": "rate_limited"})
        try:
            body = json.loads(raw)
        except (ValueError, OSError):
            return self._json(400, {"error": "bad_json"})
        if not isinstance(body, dict):
            return self._json(400, {"error": "bad_json"})
        mathml = body.get("mathml")
        if not isinstance(mathml, str) or not mathml.strip() or len(mathml) > 32000:
            return self._json(400, {"error": "bad_mathml"})
        payload: dict[str, object] = {"mathml": mathml.strip()}
        language = body.get("language")
        if isinstance(language, str) and language.isascii() and language.isalpha() and len(language) == 2:
            payload["language"] = language.lower()
        output = body.get("output")
        if output in ("text", "braille"):
            payload["output"] = output
        request = urllib.request.Request(
            MATHCAT_BASE + "/v1/mathcat",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "stave-web/1.0"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=8.0) as response:
                answer = response.read(64 * 1024)
                provider = response.headers.get("X-Mathcat-Provider", "mathcat")
        except urllib.error.HTTPError as error:
            error.read(256)
            return self._json(502, {"error": "mathcat_unavailable"})
        except (urllib.error.URLError, TimeoutError, OSError):
            return self._json(502, {"error": "mathcat_unavailable"})
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(answer)))
        self.send_header("X-Mathcat-Provider", provider)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(answer)


def main() -> int:
    if not ROOT.is_dir():
        sys.stderr.write("stave-web: dist directory missing: %s\n" % ROOT)
        return 2
    server = ThreadingHTTPServer((BIND, PORT), Handler)
    server.daemon_threads = True
    sys.stderr.write("stave-web: serving %s on %s:%d (gateway %s)\n" % (ROOT, BIND, PORT, GATEWAY_BASE))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
