#!/usr/bin/env python3
"""STAVE web server: the built app plus a same-origin model proxy.

Owner order, 16 Dec 2026: STAVE must be LLM-backed. A browser cannot hold a
provider key, so this server is the only place a key lives. It serves `dist/`
and forwards POST /v1/chat/completions to the fixed gateway origin, adding the
credential server-side and dropping anything the browser sent as Authorization.

Properties:
- The client can only reach one route, with an allowlisted model name, a bounded
  body and a bounded output. No arbitrary proxying, no streaming, no tools.
- If the gateway is down or slow the proxy returns a JSON error quickly, and the
  client router answers from the local teacher instead of stalling.
- Static files are served from one directory with traversal blocked.
- No prompt or answer content is logged. No credential is logged or returned.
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
BIND = os.environ.get("STAVE_BIND", "0.0.0.0")
PORT = int(os.environ.get("STAVE_PORT", "8080"))
GATEWAY_URL = os.environ.get("STAVE_GATEWAY", "http://172.30.77.1:4080/v1/chat/completions")
GATEWAY_TOKEN = os.environ.get("STAVE_GATEWAY_TOKEN", "").strip()
ALLOWED_MODELS = {
    # The learner's brain. Ember and NIM are the development backbone for the
    # STAVE agents, not the tutor: `noesis-tutor` leads with the fast healthy
    # providers and keeps the rest as hedges. The others stay allowlisted so a
    # future flash or voice model can be selected without a code change.
    "noesis-tutor",
    "noesis-code",
    "noesis-primary",
    "noesis-fast",
    "muse-ember-1.1-free",
}
MAX_BODY = 256 * 1024
MAX_MESSAGES = 40
MAX_TOKENS = 1024
UPSTREAM_TIMEOUT = 25.0
RATE_PER_MINUTE = 60
RATE_BURST = 12
ALLOW_ORIGIN = os.environ.get("STAVE_ALLOW_ORIGIN", "").strip()

_RATE_LOCK = threading.Lock()
_RATE: dict[str, deque[float]] = {}


def rate_ok(ip: str) -> bool:
    now = time.monotonic()
    with _RATE_LOCK:
        bucket = _RATE.setdefault(ip, deque())
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= max(RATE_BURST, RATE_PER_MINUTE):
            return False
        bucket.append(now)
        if len(_RATE) > 4096:
            for key in list(_RATE)[:1024]:
                if key != ip:
                    _RATE.pop(key, None)
        return True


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
        if urlparse(self.path).path == "/health":
            return self._json(200, {"status": "ready", "gateway": bool(GATEWAY_URL), "dist": ROOT.is_dir()})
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
        if urlparse(self.path).path != "/v1/chat/completions":
            return self._json(404, {"error": "not_found"})
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            return self._json(411, {"error": "length_required"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self._json(400, {"error": "bad_length"})
        if length <= 0 or length > MAX_BODY:
            return self._json(413, {"error": "body_too_large"})
        ip = self.client_address[0]
        if not rate_ok(ip):
            return self._json(429, {"error": "rate_limited"})
        try:
            body = json.loads(self.rfile.read(length))
        except (ValueError, OSError):
            return self._json(400, {"error": "bad_json"})
        if not isinstance(body, dict):
            return self._json(400, {"error": "bad_json"})

        model = body.get("model", "noesis-code")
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


def main() -> int:
    if not ROOT.is_dir():
        sys.stderr.write("stave-web: dist directory missing: %s\n" % ROOT)
        return 2
    server = ThreadingHTTPServer((BIND, PORT), Handler)
    server.daemon_threads = True
    sys.stderr.write("stave-web: serving %s on %s:%d\n" % (ROOT, BIND, PORT))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
