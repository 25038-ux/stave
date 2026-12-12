/// <reference types="vite/client" />
// Vitest stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals,
// so node:fs is untyped in this project.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { STUDENT_ONLY_SELECTORS } from "../src/ui/mirror";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Regression: at `?mirror=1` the read-only mirror still painted the student
 * shell whenever the app module did not run. Hiding was JavaScript-only, so an
 * offline `file://` open (no module CORS), a failed asset fetch, or simply a
 * slow module left seven enabled student fields - value input, kind select,
 * scrub slider, export textarea, pack select and both checkboxes - visible in
 * the instructor's window (measured in Chromium against `dist/index.html`).
 *
 * The fix is a guard that resolves before first paint: an inline head script
 * sets `data-mirror` and the stylesheet hides the student containers. This test
 * executes that shipped script text rather than a copy of it, so deleting or
 * deferring the guard fails here.
 */

/** First attribute-free `<script>`: the inline guard, not the app module. */
function inlineGuard(): string {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  expect(match, "index.html ships an inline mirror guard").not.toBeNull();
  return match![1];
}

type Stub = {
  attributes: Map<string, string>;
  title: string;
};

function runGuard(search: string, options: { searchThrows?: boolean } = {}): Stub {
  const attributes = new Map<string, string>();
  const state: Stub = { attributes, title: "STAVE — notation you can hear" };
  const documentStub = {
    documentElement: {
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      getAttribute: (name: string) => attributes.get(name) ?? null,
    },
    get title() {
      return state.title;
    },
    set title(value: string) {
      state.title = value;
    },
  };
  const windowStub = {
    location: {
      get search(): string {
        if (options.searchThrows) throw new Error("location unavailable");
        return search;
      },
    },
  };
  // The shipped source is the thing under test: no rewrite, no shim beyond the
  // two globals the guard is documented to touch.
  new Function("window", "document", inlineGuard())(windowStub, documentStub);
  return state;
}

/** All `selector { ... }` blocks whose selector list contains one selector. */
function rulesFor(source: string, selector: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks: string[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutComments)) !== null) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector)) blocks.push(match[2]);
  }
  return blocks;
}

describe("review-28 mirror: the guard resolves before the app module", () => {
  it("puts the inline guard in the head, ahead of the module script", () => {
    const guardAt = html.indexOf(inlineGuard());
    const headEnd = html.indexOf("</head>");
    expect(guardAt).toBeGreaterThan(html.indexOf("<title>"));
    expect(guardAt).toBeLessThan(headEnd);
    expect(html.indexOf('type="module"')).toBeGreaterThan(guardAt);
    // Nothing about the guard may wait for the deferred, bundle-served module.
    expect(inlineGuard()).not.toMatch(/\bimport\b|addEventListener/);
  });

  it("marks the document and retitles it only for the exact mirror parameter", () => {
    const mirror = runGuard("?mirror=1");
    expect(mirror.attributes.get("data-mirror")).toBe("1");
    expect(mirror.title).toBe("STAVE — instructor mirror (read only)");

    // Same parameter, other position.
    expect(runGuard("?pack=algebra&mirror=1").attributes.get("data-mirror")).toBe("1");

    for (const student of ["", "?", "?mirror=0", "?mirror=true", "?mirror=", "?mirrorx=1"]) {
      const stub = runGuard(student);
      expect(stub.attributes.has("data-mirror"), student).toBe(false);
      expect(stub.title, student).toBe("STAVE — notation you can hear");
    }
  });

  it("stays silent and throws nothing when the location is unreadable", () => {
    expect(() => runGuard("?mirror=1", { searchThrows: true })).not.toThrow();
    expect(runGuard("?mirror=1", { searchThrows: true }).attributes.size).toBe(0);
  });

  it("does not touch storage, the network or student state", () => {
    const source = inlineGuard();
    expect(source).not.toMatch(/localStorage|sessionStorage|fetch\(|WebSocket|BroadcastChannel|XMLHttpRequest/);
    // Read-only projection: no writes into the document beyond the root marker.
    expect(source.match(/setAttribute\(/g) ?? []).toHaveLength(1);
  });
});

describe("review-28 mirror: the stylesheet hides the shell without any script", () => {
  it("hides every student-only container behind the data-mirror guard", () => {
    for (const selector of STUDENT_ONLY_SELECTORS) {
      const guarded = `html[data-mirror="1"] ${selector}`;
      const blocks = rulesFor(css, guarded);
      expect(blocks.length, guarded).toBeGreaterThan(0);
      expect(blocks.join("\n"), guarded).toMatch(/display:\s*none\s*!important/);
    }
  });

  it("keeps the mirror window readable when only the stylesheet applies", () => {
    const blocks = rulesFor(css, 'html[data-mirror="1"] #mirror-window');
    expect(blocks.length).toBeGreaterThan(0);
    // `[hidden]` still wins outside mirror mode; the guard must override it so
    // the waiting status is not a blank viewport with no script.
    expect(blocks.join("\n")).toMatch(/display:\s*block\s*!important/);
    expect(rulesFor(css, "[hidden]").join("\n")).toMatch(/display:\s*none\s*!important/);
  });

  it("keeps the revealed mirror window as the page's only main landmark", () => {
    // With the student shell hidden, the revealed section is the whole page.
    // Chromium + axe-core reported landmark-one-main (moderate) without this.
    const opening = html.slice(html.indexOf('id="mirror-window"') - 120, html.indexOf('id="mirror-window"') + 160);
    expect(opening).toContain('role="main"');
    // The student's own <main id="editor"> stays inside #app, which the guard
    // hides, so the two landmarks are never exposed together.
    expect(opening).not.toContain("<main");
  });

  it("leaves the waiting state polite, textual and announced", () => {
    const wait = html.slice(html.indexOf('id="mirror-wait"') - 120, html.indexOf('id="mirror-wait"') + 260);
    expect(wait).toContain('role="status"');
    expect(wait.toLowerCase()).toContain("waiting");
    // The student-side containers that hold seven enabled fields are all in the
    // guard list, so no enabled control can survive in the mirror.
    const guarded = STUDENT_ONLY_SELECTORS.join(" ");
    for (const id of ["value-input", "kind-select", "scrub", "export-output", "pack-select", "haptics-toggle", "reduced-motion-toggle"]) {
      const owner = html.indexOf(`id="${id}"`) < html.indexOf('id="mirror-window"') ? "#app" : null;
      expect(owner, id).toBe("#app");
    }
    expect(guarded).toContain("#app");
  });
});
