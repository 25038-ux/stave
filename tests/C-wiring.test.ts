/// <reference types="vite/client" />
// Vitest 4 stubs CSS imports, so the stylesheet is read from disk; node:fs is
// untyped in this project because the shared tsconfig lists only vitest globals.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { helpRows } from "../src/ui/describe";
import { isTextEntryTarget, shortcutForEvent } from "../src/ui/keys";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Static wiring checks for the DOM shell. They cannot execute the page (no DOM
 * environment is installed), but they do catch the failure modes that would
 * throw or go silent at runtime: an `el()` lookup with no matching id, a
 * network primitive, or a named shortcut missing from the help table.
 */

function markupIds(source: string): Set<string> {
  return new Set(Array.from(source.matchAll(/id="([^"]+)"/g), (match) => match[1]));
}

function lookedUpIds(source: string): string[] {
  const patterns = [
    /el(?:<[^>]*>)?\("([^"]+)"\)/g,
    /getElementById\("([^"]+)"\)/g,
  ];
  const ids = new Set<string>();
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) ids.add(match[1]);
  }
  return Array.from(ids).sort();
}

const fakeTarget = (tagName: string, extra: Record<string, unknown> = {}) =>
  ({ tagName, isContentEditable: false, getAttribute: () => null, ...extra }) as unknown as EventTarget;

describe("C wiring: element ids", () => {
  it("resolves every element lookup to an id that exists in the markup", () => {
    const ids = markupIds(html);
    const missing = lookedUpIds(main).filter((id) => !ids.has(id));
    expect(missing).toEqual([]);
  });

  it("looks up a non-trivial number of elements so the check is meaningful", () => {
    expect(lookedUpIds(main).length).toBeGreaterThan(40);
  });
});

describe("C wiring: offline guarantee", () => {
  const sources = [main, css, html];

  it("contains no network primitive in the shipped surface", () => {
    for (const source of sources) {
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
      // The SVG XML namespace is an identifier, not a request target.
      const withoutNamespace = source.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "");
      expect(withoutNamespace).not.toMatch(/https?:\/\//i);
      expect(withoutNamespace).not.toMatch(/@import|url\(\s*["']?https?:/i);
    }
  });

  it("keeps the local mirror on BroadcastChannel only", () => {
    expect(main).toContain("new MirrorBridge(MIRROR_CHANNEL");
    expect(main).toContain("mirror.publish(mirrorMessage())");
    const mirrorBoot = main.slice(
      main.indexOf("function bootMirrorWindow"),
      main.indexOf("function graphDescription"),
    );
    expect(mirrorBoot).not.toMatch(/localStorage|saveState|resetState|publish\(/);
  });
});

describe("C wiring: documented behaviours", () => {
  it("stops sonification on Escape, as the help table promises", () => {
    const escapeCase = main.slice(main.indexOf('case "escape":'), main.indexOf('case "tab":'));
    // Escape must cancel the in-flight sweep, not just silence the tones, so a
    // late sweep callback cannot rewrite the status after the user stopped it.
    expect(escapeCase).toContain("cancelSweep()");
    expect(escapeCase).not.toContain("presenter.stop()");
    expect(helpRows().some((row) => /escape/i.test(row.keys) && /stop sonification/i.test(row.action))).toBe(true);
  });

  it("lets M hide an open mirror preview instead of only reopening it", () => {
    const mirrorCase = main.slice(main.indexOf('case "toggle-mirror":'), main.indexOf('case "coordinate-table":'));
    expect(mirrorCase).toContain('el("mirror-panel").hidden');
    expect(mirrorCase).toContain("togglePreview()");
    expect(main).toMatch(/mirror preview hidden/i);
  });
});

describe("C wiring: keyboard contract", () => {
  it("never routes named single-key shortcuts from a text field", () => {
    for (const key of ["s", "p", "r", "m", "t", "?"]) {
      expect(shortcutForEvent({ key, target: fakeTarget("INPUT") })).toBeNull();
      expect(shortcutForEvent({ key, target: fakeTarget("TEXTAREA") })).toBeNull();
      expect(shortcutForEvent({ key, target: fakeTarget("SELECT") })).toBeNull();
      expect(
        shortcutForEvent({ key, target: fakeTarget("DIV", { isContentEditable: true }) }),
      ).toBeNull();
    }
  });

  it("keeps Escape as the only way out of a text field and ignores OS chords", () => {
    expect(shortcutForEvent({ key: "Escape", target: fakeTarget("INPUT") })).toBe("escape");
    expect(isTextEntryTarget(fakeTarget("INPUT"))).toBe(true);
    expect(shortcutForEvent({ key: "s", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "p", metaKey: true })).toBeNull();
  });

  it("still routes structural and named keys outside text entry", () => {
    expect(shortcutForEvent({ key: "ArrowDown", target: fakeTarget("SECTION") })).toBe("down");
    expect(shortcutForEvent({ key: "Enter", target: fakeTarget("BUTTON") })).toBe("enter");
    expect(shortcutForEvent({ key: "?", target: fakeTarget("BUTTON") })).toBe("help");
    expect(shortcutForEvent({ key: "S", target: fakeTarget("BUTTON") })).toBe("speak-coordinates");
  });

  it("documents every named shortcut in the help table", () => {
    const help = helpRows()
      .map((row) => `${row.keys} ${row.action}`)
      .join("\n")
      .toLowerCase();
    for (const token of ["left", "right", "up", "down", "enter", "escape", "tab"]) {
      expect(help).toContain(token);
    }
    for (const named of ["s", "p", "r", "m", "t", "?"]) {
      expect(help).toMatch(new RegExp(`(^|\\s)${named === "?" ? "\\?" : named}(\\s|$)`));
    }
  });
});
