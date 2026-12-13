// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { createAppState, reduce } from "../src/ui/app";
import { DEFAULT_SETTINGS } from "../src/ui/state";
import { REGISTER_LABEL, REGISTER_ORDER, nextRegister } from "../src/core/speech";
import { REGISTER_OPTIONS } from "../src/ui/view";

/**
 * Pass 147 (visual/affordance pass): the speech register that `V` cycles is now
 * visible inside the equation panel.
 *
 * Before this change the only visible trace of the register was `#status`
 * (measured in headless Chromium at 320 px wide: top 5501 px, so five screens
 * below the equation) and the instructor mirror's `Register` fact. A sighted
 * user with the sound off, or a deaf user, could press V three times and see
 * nothing change in the panel -- the one setting that changes *how* the equation
 * sounds had no visual affordance next to the key that changes it.
 *
 * The readout is plain text beside the V chip: no tab stop, no live region, no
 * new interactive target. These tests pin the markup, the single render site and
 * the values it can show. Screen-reader and browser measurements are recorded in
 * decision.txt; nothing here is claimed as assistive-technology evidence.
 */

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The V chip and everything up to the next legend item. */
function registerChip(source: string): string {
  const legend = source.slice(source.indexOf('id="key-legend"'));
  const start = legend.indexOf("<kbd>V</kbd>");
  expect(start).toBeGreaterThan(-1);
  const end = legend.indexOf("</span>", legend.indexOf('id="register-name"'));
  return legend.slice(start, end);
}

describe("pass 147: the active register is visible beside the V key", () => {
  it("puts the current register inside the V legend chip", () => {
    const chip = registerChip(html);
    expect(chip).toContain('id="register-name"');
    expect(chip).toContain("register");
    // The static markup must already agree with the default the app starts on,
    // otherwise the first paint lies until the first render writes over it.
    expect(chip).toMatch(new RegExp(`id="register-name"[^>]*>${DEFAULT_SETTINGS.register}$`));
  });

  it("is a plain text readout, not a second control or live region", () => {
    const match = html.match(/<(\w+)([^>]*id="register-name"[^>]*)>/);
    expect(match).not.toBeNull();
    const [, tag, attributes] = match as RegExpMatchArray;
    expect(tag).toBe("span");
    expect(attributes).not.toMatch(/tabindex|contenteditable|role=|aria-live/);
    // One readout only: a duplicate id would make el("register-name") ambiguous.
    expect(html.match(/id="register-name"/g)?.length).toBe(1);
  });

  it("shows exactly the names the settings radio group can store", () => {
    // The radio group is built at runtime, so the option list is the source of
    // truth; the readout writes the stored value, so every reachable value must
    // be one of these words.
    expect(REGISTER_OPTIONS.map((option) => option.value)).toEqual([...REGISTER_ORDER]);
    for (const register of REGISTER_ORDER) {
      expect(REGISTER_LABEL[register].toLowerCase()).toBe(register);
    }
    // main.ts builds the register group from that list, not from hand-typed HTML.
    expect(mainSource).toContain('el("registers"),\n      "register",\n      REGISTER_OPTIONS,');
  });

  it("renders the stored register from one place in the settings sync", () => {
    const start = mainSource.indexOf("function syncSettingInputs(): void {");
    expect(start).toBeGreaterThan(-1);
    const body = mainSource.slice(start, mainSource.indexOf("\n  }", start));
    expect(body).toContain('setTextIfChanged(el("register-name"), state.settings.register)');
    // It rides the same function as the radios, so a change from V, from the
    // radio group or from restored storage updates the same visible text.
    expect(body).toContain('querySelectorAll<HTMLInputElement>(\'input[name="register"]\')');
  });

  it("cannot drift from the register the reducer stores", () => {
    let state = createAppState();
    const shown: string[] = [];
    for (let step = 0; step < REGISTER_ORDER.length; step += 1) {
      state = reduce(state, {
        type: "settings",
        patch: { register: nextRegister(state.settings.register) },
      }).state;
      shown.push(state.settings.register);
    }
    // One full cycle lands back where it started: standard, verbose, terse.
    expect(shown).toEqual(["verbose", "terse", "standard"]);
    expect(new Set(shown).size).toBe(REGISTER_ORDER.length);
  });

  it("marks the readout as live state and pays for it with the wrap gap", () => {
    expect(css).toMatch(/\.key-legend-state\s*\{[^}]*color:\s*var\(--structure\)/);
    // The measured layout in decision.txt depends on this compaction: at 0.9rem
    // the V chip pushed "? all keys" onto a third line at 1280 px.
    expect(css).toMatch(/\.key-legend\s*\{[^}]*gap:\s*0\.25rem 0\.6rem/);
  });
});
