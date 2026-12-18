// PASS 152 (marker: whiteboard-open-fix)
// Measured on the pass 150 live build (Playwright Chromium): clicking
// #open-sketch produced an unhandled rejection
//   Error: STAVE: missing #sketch-close
// and #sketch-host stayed visible but empty with no way to close it.
// Cause: index.html keeps #sketch-text and #sketch-close inside #sketch-host's
// .sketch-bar, but openSketch()/closeSketch() did `host.innerHTML = ""` BEFORE
// querying #sketch-close / #sketch-text, so the code wiped the bar it was
// about to read. `el()` then threw, and the boot-time click listener on
// #sketch-close was bound to a detached node.
//
// This pins the fix:
//   * neither openSketch() nor closeSketch() assigns host.innerHTML,
//   * openSketch() drops only a stale .sketch-canvas mount before mounting,
//   * closeSketch() drops only the .sketch-canvas mount and resets the
//     text alternative, leaving the static .sketch-bar (and its close button)
//     in place so the whiteboard can be reopened and closed repeatedly,
//   * the mount node is focusable so mount.focus(...) actually moves focus.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const mainSrc = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** Strip line + block comments so prose about the fix cannot match code checks. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Source text of a named function in src/main.ts (brace matched, comments removed). */
function fnSource(name: string): string {
  const start = mainSrc.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  let i = mainSrc.indexOf("{", start);
  const open = i;
  for (; i < mainSrc.length; i += 1) {
    const ch = mainSrc[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  expect(open).toBeGreaterThan(-1);
  return stripComments(mainSrc.slice(start, i + 1));
}

describe("pass 152 — whiteboard-open-fix (open + close keep the .sketch-bar)", () => {
  it("index.html keeps the close button and text alternative inside #sketch-host's bar", () => {
    const host = indexHtml.slice(indexHtml.indexOf('id="sketch-host"'));
    expect(host).toContain('class="sketch-bar"');
    expect(host).toContain('id="sketch-close"');
    expect(host).toContain('id="sketch-text"');
    // the bar is static markup the JS must not destroy
    expect(host.indexOf('class="sketch-bar"')).toBeLessThan(host.indexOf('id="sketch-close"'));
  });

  it("openSketch no longer wipes host.innerHTML before reading the bar", () => {
    const open = fnSource("openSketch");
    expect(open).not.toContain("host.innerHTML");
    // the mount node is the only thing cleared before a re-open
    expect(open).toContain('host.querySelector(".sketch-canvas")');
    expect(open).toContain('mount.className = "sketch-canvas"');
    // still reads the live static nodes
    expect(open).toContain('el<HTMLElement>("sketch-close")');
    expect(open).toContain('el<HTMLElement>("sketch-text")');
    // and the mount can actually take focus
    expect(open).toContain("mount.tabIndex = -1");
    expect(open).toContain("announce(sentence)");
  });

  it("closeSketch removes only the .sketch-canvas mount and keeps the bar", () => {
    const close = fnSource("closeSketch");
    expect(close).not.toContain("host.innerHTML");
    expect(close).toContain('host.querySelector(".sketch-canvas")');
    // the guard and the close announcement stay
    expect(close).toContain("if (!sketchOpen && !sketchUnmount) return;");
    expect(close).toContain("announceClose");
    // the text alternative is reset so the next open starts clean
    expect(close).toContain('el<HTMLElement>("sketch-text")');
    expect(close).toContain("The sketch is empty.");
  });

  it("the boot-time close listener is bound to a node that survives open/close", () => {
    // The listener is attached once at boot; it only stays useful if
    // #sketch-close is never removed from the document.
    expect(mainSrc).toContain('el<HTMLButtonElement>("sketch-close").addEventListener("click"');
    for (const name of ["openSketch", "closeSketch"]) {
      // only the stale mount node is ever removed, never the bar
      expect(fnSource(name)).not.toMatch(/\.remove\(\)[\s\S]*sketch-close.*\.remove\(\)/);
      expect(fnSource(name)).not.toContain("innerHTML");
    }
  });
});
