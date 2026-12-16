#!/usr/bin/env python3
"""Keep the LLM layer wired and the public build current after every pass.

The engineering pass promotes only the paths its own check tree changed. A pass
that started before the model layer landed can therefore overwrite `main.ts`,
`voice.ts` or `index.html` with a copy that has no tutor wiring. This guard runs
every minute: if a marker is missing it restores the canonical module, re-applies
the idempotent wiring, commits, rebuilds `dist/` and restarts stave-web. It also
rebuilds when a promoted source file is newer than `dist/index.html`.
"""
from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

REPO = Path("/home/ubuntu/stave-verified")
LAYER = Path("/opt/noesis/stave-control/model-layer")
LOG = Path("/home/ubuntu/stave-run/model-guard.log")
DOCKER = ["sudo", "-n", "docker", "run", "--rm", "--network", "none", "-v", f"{REPO}:/w", "-w", "/w", "stave-design:1", "-c"]

FILES = ["src/ui/model-router.ts", "src/ui/tutor-agent.ts", "src/ui/tutor-panel.ts", "src/ui/model-setup.ts", "server.py"]
MARKERS = [
    ("src/main.ts", "bindTutorPanel"),
    ("src/ui/voice.ts", "onQuestion"),
    ("index.html", "tutor-ask-input"),
    ("server.py", "noesis-tutor"),
    ("src/ui/model-setup.ts", "noesis-tutor"),
]


def log(message: str) -> None:
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf8") as handle:
        handle.write(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()) + " " + message + "\n")


def run(args: list[str], cwd: Path | None = None, timeout: int = 300) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, cwd=str(cwd) if cwd else None, capture_output=True, text=True, timeout=timeout)


def git(*args: str) -> subprocess.CompletedProcess[str]:
    return run(["git", "-c", "user.name=STAVE", "-c", "user.email=stave@local", *args], cwd=REPO, timeout=60)


def missing() -> list[str]:
    gaps = [rel for rel in FILES if not (REPO / rel).is_file()]
    for rel, marker in MARKERS:
        path = REPO / rel
        if path.is_file() and marker not in path.read_text(encoding="utf8", errors="replace"):
            gaps.append(f"{rel}:{marker}")
    return gaps


def rebuild() -> bool:
    result = run(DOCKER + ["./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build"], timeout=240)
    if result.returncode != 0:
        log("build failed: " + (result.stdout + result.stderr)[-400:].replace("\n", " "))
        return False
    run(["sudo", "-n", "systemctl", "restart", "stave-web.service"], timeout=30)
    log("rebuilt dist and restarted stave-web")
    return True


def stale() -> bool:
    dist = REPO / "dist" / "index.html"
    if not dist.is_file():
        return True
    built = dist.stat().st_mtime
    sources = [REPO / "index.html", *(REPO / "src").rglob("*.ts")]
    return any(path.is_file() and path.stat().st_mtime > built for path in sources)


def main() -> int:
    if not REPO.is_dir():
        return 0
    gaps = missing()
    changed = False
    if gaps:
        log("gaps: " + ", ".join(gaps))
        for rel in FILES:
            source = LAYER / Path(rel).name
            target = REPO / rel
            if source.is_file() and (not target.is_file() or target.read_bytes() != source.read_bytes()):
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(source.read_bytes())
                changed = True
        wire = LAYER / "wire_tutor.py"
        if wire.is_file():
            result = run(["python3", str(wire), str(REPO)], timeout=60)
            log("wire: " + (result.stdout + result.stderr).strip()[-300:].replace("\n", " "))
            if "wired: nothing to do" not in result.stdout:
                changed = True
        git("add", "-A", "src", "index.html", "server.py")
        if git("status", "--porcelain").stdout.strip():
            commit = git("commit", "-m", "chore: model guard re-wired the LLM tutor layer")
            log("commit: " + (commit.stdout.strip().splitlines()[-1] if commit.stdout.strip() else "failed"))
            changed = True
    if changed or stale():
        rebuild()
    return 0


if __name__ == "__main__":
    sys.exit(main())
