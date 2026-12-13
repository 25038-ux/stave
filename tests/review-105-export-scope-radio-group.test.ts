/**
 * Review-105 (accessibility audit, measured in headless Chromium on built
 * `dist/` before the fix):
 *
 * 1. The accessibility tree exposed TWO groups named "Export scope", each
 *    holding one radio, so a screen reader announced "Whole document, radio
 *    button, 1 of 1" and then a second "Export scope" containing one more
 *    option. Two options of one choice were reported as two one-option groups.
 *    Cause: `index.html` carried `role="radiogroup"` on each `.switch-row`.
 * 2. With focus on `#export-scope-document`, ArrowDown did not move the
 *    selection (document stayed checked, part stayed unchecked, focus stayed
 *    put) but the equation cursor DID move: `#cursor-line` went from
 *    "Depth 0. row. at the root." to "Depth 1. row. depth 1, inside row.".
 *    The global router released arrows only to range sliders, so the key that
 *    should choose "Focused part only" performed an invisible structural edit.
 *
 * This guard pins the structure (one group, both radios, labels intact) and the
 * routing rule (radios keep their native arrows, letters still reach commands).
 */
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { isRadioTarget, isSliderTarget, shortcutForEvent } from "../src/ui/keys";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** The markup of the element that opens at `start` (a div), via depth counting. */
function divAt(source: string, start: number): string {
  const open = source.lastIndexOf("<", start);
  if (open < 0) throw new Error("no opening tag before the radiogroup marker");
  const tag = /^<([a-zA-Z0-9-]+)/.exec(source.slice(open))?.[1];
  if (!tag) throw new Error("could not read the tag name");
  if (tag !== "div") return source.slice(open, source.indexOf(">", open) + 1);
  const scanner = /<div\b|<\/div>/g;
  scanner.lastIndex = open;
  let depth = 0;
  for (let match = scanner.exec(source); match; match = scanner.exec(source)) {
    depth += match[0] === "</div>" ? -1 : 1;
    if (depth === 0) return source.slice(open, match.index + match[0].length);
  }
  throw new Error("unbalanced markup around the export scope group");
}

function stub(tagName: string, attributes: Record<string, string> = {}) {
  return {
    tagName,
    isContentEditable: false,
    getAttribute: (name: string) => attributes[name] ?? null,
  } as unknown as EventTarget;
}

const radio = () => stub("INPUT", { type: "radio" });
const checkbox = () => stub("INPUT", { type: "checkbox" });
const slider = () => stub("INPUT", { type: "range" });

function key(k: string, target: EventTarget | null) {
  return { key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
}

describe("review-105 export scope is one radio group, not two", () => {
  it("declares the group exactly once", () => {
    const markers = html.split('role="radiogroup" aria-label="Export scope"').length - 1;
    expect(markers).toBe(1);
  });

  it("keeps both options and their labels inside that one group", () => {
    const marker = html.indexOf('role="radiogroup" aria-label="Export scope"');
    expect(marker).toBeGreaterThan(-1);
    const group = divAt(html, marker);

    for (const id of ["export-scope-document", "export-scope-part"]) {
      expect(group, `${id} radio lives in the group`).toMatch(
        new RegExp(`<input[^>]+id="${id}"[^>]*>`),
      );
      expect(group, `${id} keeps its visible label`).toMatch(new RegExp(`<label for="${id}">`));
    }
    expect(group).toContain('name="export-scope"');
    // One group means one place for the browser to report "1 of 2, 2 of 2".
    expect(html.split("<input id=\"export-scope-").length - 1).toBe(2);
  });

  it("still starts on the whole document", () => {
    const documentRadio =
      /<input[^>]+id="export-scope-document"[^>]*>/.exec(html)?.[0] ?? "";
    const partRadio = /<input[^>]+id="export-scope-part"[^>]*>/.exec(html)?.[0] ?? "";
    expect(documentRadio).toContain("checked");
    expect(partRadio).not.toContain("checked");
  });
});

describe("review-105 a focused radio keeps its own arrow keys", () => {
  it("recognises radio buttons without calling them text entry", () => {
    expect(isRadioTarget(radio())).toBe(true);
    expect(isRadioTarget(stub("INPUT", { type: "RADIO" }))).toBe(true);
    expect(isRadioTarget(checkbox())).toBe(false);
    expect(isRadioTarget(slider())).toBe(false);
    expect(isRadioTarget(stub("BUTTON"))).toBe(false);
  });

  it("releases all four arrows to the radio group", () => {
    for (const arrow of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
      expect(shortcutForEvent(key(arrow, radio())), arrow).toBeNull();
    }
  });

  it("still routes letters and Escape from a radio", () => {
    expect(shortcutForEvent(key("u", radio()))).toBe("undo");
    expect(shortcutForEvent(key("?", radio()))).toBe("help");
    expect(shortcutForEvent(key("Escape", radio()))).toBe("escape");
  });

  it("does not release arrows anywhere else", () => {
    // A checkbox has no native arrow behaviour, so the structural cursor keeps them.
    expect(shortcutForEvent(key("ArrowDown", checkbox()))).toBe("down");
    expect(shortcutForEvent(key("ArrowDown", stub("BODY")))).toBe("down");
    expect(shortcutForEvent(key("ArrowDown", null))).toBe("down");
    // The slider release from review-29 is unchanged.
    expect(shortcutForEvent(key("ArrowDown", slider()))).toBeNull();
    expect(isSliderTarget(slider())).toBe(true);
  });
});
