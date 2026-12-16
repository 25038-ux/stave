#!/usr/bin/env python3
"""Idempotent wiring of the LLM tutor layer into main.ts, voice.ts, index.html.

Each piece is applied only when its marker is absent, so the script can run
after any pass promotion without duplicating imports or callbacks.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/ubuntu/stave-verified")
changed: list[str] = []


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf8")


def write(rel: str, text: str) -> None:
    (ROOT / rel).write_text(text, encoding="utf8", newline="\n")
    changed.append(rel)


IMPORTS = (
    'import { createStaveRouter } from "./ui/model-setup";\n'
    'import { bindTutorPanel } from "./ui/tutor-panel";\n'
    'import { createTutorBrain } from "./ui/tutor-agent";\n'
)

BLOCK = """  // Pass 389: the tutor panel is LLM-backed. The router uses the same-origin
  // model proxy when it is healthy and the deterministic teacher otherwise,
  // so a dead provider is invisible to the learner.
  const modelRouter = createStaveRouter();
  const tutorPanel = bindTutorPanel({
    brain: createTutorBrain({ router: modelRouter }),
    context: () => ({
      display: (expression.textContent ?? "").trim(),
      summary: (el<HTMLElement>("expression-summary").textContent ?? "").trim(),
      subject: state.pack,
    }),
    speak: (line) => announceVisible(line),
  });
  el("stop-button").addEventListener("click", () => {
    modelRouter.cancelAll();
    tutorPanel?.controller.cancel();
  });
"""


def wire_main() -> None:
    src = read("src/main.ts")
    if "bindTutorPanel" in src:
        return
    if 'from "./ui/model-setup"' not in src:
        anchor = 'import { toolsDisclosure } from "./ui/tools-disclosure";\n'
        if anchor in src:
            src = src.replace(anchor, anchor + IMPORTS, 1)
        else:
            matches = list(re.finditer(r"^import .*;\n", src, re.MULTILINE))
            if not matches:
                print("main.ts: no import anchor")
                return
            at = matches[-1].end()
            src = src[:at] + IMPORTS + src[at:]
    anchor = '  if (document.querySelector("#earth")) voiceControl = setupVoice('
    if anchor in src:
        src = src.replace(anchor, BLOCK + anchor, 1)
    else:
        print("main.ts: setupVoice anchor not found; imports only")
    hook_old = "  }, runVoiceCommand);"
    if hook_old in src:
        src = src.replace(
            hook_old,
            "  }, runVoiceCommand, (text) => {\n    void tutorPanel?.controller.askQuestion(text);\n  });",
            1,
        )
    else:
        print("main.ts: setupVoice tail not found; voice hook skipped")
    write("src/main.ts", src)


def wire_voice() -> None:
    src = read("src/ui/voice.ts")
    if "onQuestion" in src:
        return
    pairs = [
        (
            "export function setupVoice(insert:(t:StaveTree)=>void, runCommand:(command:VoiceCommand)=>void): VoiceControl {",
            "export function setupVoice(insert:(t:StaveTree)=>void, runCommand:(command:VoiceCommand)=>void, onQuestion?:(text:string)=>void): VoiceControl {",
        ),
        (
            '    if(parsed.status==="unknown"){setNote(parsed.message);field.focus();return}',
            '    if(parsed.status==="unknown"){\n'
            '      if(onQuestion){const said=field.value.trim();field.value="";onQuestion(said);return}\n'
            '      setNote(parsed.message);field.focus();return\n'
            '    }',
        ),
        (
            '        const parsed=parseVoiceInput(field.value);\n        if(parsed.status==="command")submit();else preview();',
            '        const parsed=parseVoiceInput(field.value);\n'
            '        if(parsed.status==="command")submit();\n'
            '        else if(parsed.status==="unknown"&&onQuestion){const said=field.value.trim();field.value="";onQuestion(said);}\n'
            '        else preview();',
        ),
    ]
    for old, new in pairs:
        if old in src:
            src = src.replace(old, new, 1)
        else:
            print("voice.ts: pattern missing:", old[:60])
    if "onQuestion" in src:
        write("src/ui/voice.ts", src)


def wire_html() -> None:
    src = read("index.html")
    if "tutor-ask-input" in src:
        return
    old = (
        '          <div class="tutor-actions">\n'
        '            <button type="button" id="tutor-why">Why</button>\n'
        '            <button type="button" id="tutor-hint">Hint</button>\n'
        '            <button type="button" id="tutor-quiz">Quiz me</button>\n'
        '          </div>'
    )
    new = (
        old
        + '\n          <label for="tutor-ask-input">Ask the tutor</label>\n'
        '          <input id="tutor-ask-input" type="text" autocomplete="off" spellcheck="false" placeholder="why does the curve open up?" />\n'
        '          <button type="button" id="tutor-ask">Ask</button>'
    )
    if old in src:
        write("index.html", src.replace(old, new, 1))
    else:
        print("index.html: tutor-actions anchor missing")


wire_main()
wire_voice()
wire_html()
print("wired:", ", ".join(changed) if changed else "nothing to do")
