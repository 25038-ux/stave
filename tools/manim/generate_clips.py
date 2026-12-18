#!/usr/bin/env python3
"""Reproducible generator for STAVE's cached Manim math clips.

Pass 36 (marker: manim-clips). Emits public/manim/clips.json plus, for every
clip, a small poster SVG, a short deterministic SVG frame sequence (captions
carried per frame) and a full text alternative.

When Manim is importable we note that in the manifest and would render WebM;
the SVG frame sequence stays the canonical, deterministic asset so the tests
and the reduced-motion fallback are byte-reproducible on any box.

Usage: python3 tools/manim/generate_clips.py
"""
from __future__ import annotations

import hashlib
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "manim"
W, H = 320, 180

try:  # manim is optional; the SVG path is always deterministic
    import manim  # type: ignore  # noqa: F401

    MANIM = True
except Exception:  # pragma: no cover - environment dependent
    MANIM = False

CLIPS = [
    {
        "id": "x-squared-roots",
        "title": "Solving x squared equals 9",
        "topic": "algebra",
        "durationMs": 2400,
        "frames": 4,
        "captions": [
            "Start with x squared equals 9.",
            "Take the square root of both sides.",
            "The square root of 9 is 3.",
            "So x is 3 or negative 3.",
        ],
        "alt": (
            "Animated clip: solving x squared equals 9. x squared equals 9 is rewritten "
            "as x equals plus or minus the square root of 9, which is x equals 3 or x equals negative 3. "
            "Two points, 3 and negative 3, appear on a number line."
        ),
    },
    {
        "id": "slope-rise-over-run",
        "title": "Slope as rise over run",
        "topic": "algebra",
        "durationMs": 1800,
        "frames": 3,
        "captions": [
            "Slope is rise over run.",
            "From (0, 0) to (2, 4) the rise is 4 and the run is 2.",
            "So the slope is 4 over 2, which is 2.",
        ],
        "alt": (
            "Animated clip: slope as rise over run. A line leaves the origin, climbs 4 units "
            "while moving 2 units right, and the slope is written as 4 over 2 equals 2."
        ),
    },
]


def header(fid: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
        f'role="img" data-manim-clip="{fid}">'
        '<rect width="100%" height="100%" fill="#0b0d14"/>'
        '<g fill="none" stroke="#cfc9e6" stroke-width="2" stroke-linecap="round">'
    )


def tail(fid: str, label: str) -> str:
    return (
        "</g>"
        f'<text x="12" y="{H - 12}" fill="#e8e4f5" font-family="Inter, sans-serif" '
        f'font-size="12">{label}</text></svg>\n'
    )


def frames_for(clip: dict) -> list[str]:
    fid, n = clip["id"], clip["frames"]
    out = []
    for i in range(n):
        t = i / max(1, n - 1)
        body = ""
        if fid == "x-squared-roots":
            x3 = 90 + t * 60
            xn = 230 - t * 60
            body += f'<circle cx="{x3:.1f}" cy="96" r="{4 + t * 4:.1f}" fill="#d6b477" stroke="none"/>'
            if i >= 1:
                body += f'<circle cx="{xn:.1f}" cy="96" r="{4 + t * 4:.1f}" fill="#d6b477" stroke="none"/>'
            body += '<path d="M40 96H280"/>'
        else:
            body += '<path d="M40 150H280M60 160V20"/>'
            if i >= 1:
                body += f'<path d="M60 150L{60 + 40 * t:.1f} {150 - 80 * t:.1f}"/>'
                body += f'<path d="M60 150h{40 * t:.1f}v{-80 * t:.1f}" stroke-dasharray="4 4"/>'
            else:
                body += '<circle cx="60" cy="150" r="4" fill="#d6b477" stroke="none"/>'
        out.append(header(fid) + body + tail(fid, clip["captions"][i]))
    return out


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {"version": 1, "generator": "tools/manim/generate_clips.py", "manim": MANIM, "clips": []}
    for clip in CLIPS:
        fid = clip["id"]
        d = OUT / fid
        d.mkdir(parents=True, exist_ok=True)
        frames = frames_for(clip)
        for idx, svg in enumerate(frames):
            (d / f"frame-{idx}.svg").write_text(svg, encoding="utf-8")
        (d / "poster.svg").write_text(frames[0], encoding="utf-8")
        (d / "alt.txt").write_text(clip["alt"] + "\n", encoding="utf-8")
        # drop stale frames if the schema shrank
        for old in d.glob("frame-*.svg"):
            if int(old.name.split("-")[1].split(".")[0]) >= len(frames):
                old.unlink()
        manifest["clips"].append(
            {
                "id": fid,
                "title": clip["title"],
                "topic": clip["topic"],
                "durationMs": clip["durationMs"],
                "frameMs": round(clip["durationMs"] / len(frames)),
                "frames": [f"/manim/{fid}/frame-{i}.svg" for i in range(len(frames))],
                "poster": f"/manim/{fid}/poster.svg",
                "captions": [{"atMs": round(i * clip["durationMs"] / len(frames)), "text": c} for i, c in enumerate(clip["captions"])],
                "alt": clip["alt"],
            }
        )
    payload = json.dumps(manifest, indent=2) + "\n"
    (OUT / "clips.json").write_text(payload, encoding="utf-8")
    digest = hashlib.sha256(payload.encode()).hexdigest()[:16]
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"wrote {len(manifest['clips'])} clips, {total} bytes, manifest sha256:{digest}, manim={MANIM}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
