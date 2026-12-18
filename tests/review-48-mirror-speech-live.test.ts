/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import {
  MIRROR_HEARTBEAT_MS,
  mirrorTreeKey,
  setTextIfChanged,
  type MirrorTextTarget,
} from "../src/ui/mirror";

/**
 * Regression: the instructor mirror rendered the student's speech line into an
 * ordinary `<p>`, so a blind instructor heard the polite connection status but
 * never heard the incoming announcement the mirror exists to carry (measured in
 * Chromium: `#mirror-w-speech` resolved to AX role "paragraph" with no live
 * properties, while `#mirror-wait` was `status` / `live="polite"`).
 *
 * Making the line a live region is only half a fix: the student republishes an
 * unchanged snapshot on every 800 ms heartbeat, and `renderMirrorWindow` used to
 * assign `textContent` unconditionally. That rewrote identical text three times
 * in 2.6 s of idle beats, which makes a live region re-announce the same
 * sentence and bounces a screen reader's reading position. Every mirror field
 * now writes through `setTextIfChanged`, and the read-only structure is only
 * rebuilt when the document body actually changed.
 */

const SPEECH_MIRROR_IDS = [
  "mirror-w-cursor",
  "mirror-w-haptic",
  "mirror-w-issues",
  "mirror-w-pack",
  "mirror-w-register",
  "mirror-w-nodes",
  "mirror-w-speech",
] as const;

function elementTag(id: string): string {
  const match = html.match(new RegExp(`<p[^>]*id="${id}"[^>]*>`));
  expect(match, `index.html ships a <p id="${id}">`).not.toBeNull();
  return match![0];
}

function renderMirrorBody(): string {
  const start = mainSource.indexOf("function renderMirrorWindow");
  expect(start, "main.ts still renders the mirror").toBeGreaterThan(-1);
  const end = mainSource.indexOf("function bootMirrorWindow", start);
  expect(end).toBeGreaterThan(start);
  return mainSource.slice(start, end);
}

type Recorder = MirrorTextTarget & { writes: number };

/** A text node stub that records every real write, like a DOM mutation. */
function recorder(initial: string | null): Recorder {
  const node = {
    writes: 0,
    _text: initial,
    get textContent(): string | null {
      return this._text;
    },
    set textContent(value: string | null) {
      this.writes += 1;
      this._text = value;
    },
  };
  return node as Recorder;
}

describe("review-48 mirror speech is an announced, churn-free live region", () => {
  it("keeps the student document at one live region until the mirror boot", () => {
    // C-surface: the student surface has exactly one speaking channel.
    const live = [...html.matchAll(/aria-live="([^"]+)"/g)]
      .map((m) => m[1])
      .filter((value) => value !== "off");
    // pass 28: #state-line (app state) joins #announcer as a polite region;
    // both are listed here so a third, accidental one still fails.
    expect(live).toEqual(["polite", "polite"]);
    expect(elementTag("mirror-w-speech")).not.toContain("aria-live");
    // ...and the mirror promotes its received line at boot, where the student
    // #announcer is inside the hidden, inert app.
    const boot = mainSource.slice(mainSource.indexOf("function bootMirrorWindow"));
    expect(boot).toContain('el("mirror-w-speech").setAttribute("aria-live", "polite")');
    expect(boot).toContain('el("mirror-w-speech").setAttribute("aria-atomic", "true")');
    // The waiting / live / stale wording keeps its own status role.
    expect(html).toMatch(/id="mirror-wait"[^>]*role="status"/);
  });

  it("writes a field only when its text really changed", () => {
    const node = recorder("Root row · depth 0");
    expect(setTextIfChanged(node, "Root row · depth 0")).toBe(false);
    expect(node.writes).toBe(0);
    expect(setTextIfChanged(node, "numerator · depth 1")).toBe(true);
    expect(node.writes).toBe(1);
    expect(node.textContent).toBe("numerator · depth 1");
    // Repeating the new value is still inert.
    expect(setTextIfChanged(node, "numerator · depth 1")).toBe(false);
    expect(node.writes).toBe(1);
  });

  it("treats an empty or initial text as a writable value, not as 'unchanged'", () => {
    const empty = recorder("");
    expect(setTextIfChanged(empty, "No announcement yet.")).toBe(true);
    const fresh = recorder(null);
    expect(setTextIfChanged(fresh, "No announcement yet.")).toBe(true);
  });

  it("hears one announcement for one new speech line, and none while idle", () => {
    // Mirrors the render path per received message: seven guarded fields, one
    // of which (speech) is the live region.
    const fields = new Map(SPEECH_MIRROR_IDS.map((id) => [id, recorder("—")]));
    const render = (speech: string) => {
      setTextIfChanged(fields.get("mirror-w-cursor")!, "row · depth 0");
      setTextIfChanged(fields.get("mirror-w-haptic")!, "no structural cue");
      setTextIfChanged(fields.get("mirror-w-issues")!, "No issues");
      setTextIfChanged(fields.get("mirror-w-pack")!, "Quadratic");
      setTextIfChanged(fields.get("mirror-w-register")!, "Spoken");
      setTextIfChanged(fields.get("mirror-w-nodes")!, "6 nodes");
      setTextIfChanged(fields.get("mirror-w-speech")!, speech);
    };

    render("Row, two terms. Cursor on the first term.");
    const afterFirst = fields.get("mirror-w-speech")!.writes;
    expect(afterFirst).toBe(1);

    // Idle heartbeats: 400 identical beats, zero further mutations.
    for (let beat = 0; beat < 400; beat++) {
      render("Row, two terms. Cursor on the first term.");
    }
    expect(fields.get("mirror-w-speech")!.writes).toBe(afterFirst);

    // A real student move is announced exactly once, even if it coincides with
    // the next heartbeat.
    render("Denominator, term two. Cursor on the term.");
    render("Denominator, term two. Cursor on the term.");
    expect(fields.get("mirror-w-speech")!.writes).toBe(afterFirst + 1);
    for (const id of SPEECH_MIRROR_IDS) {
      expect(fields.get(id)!.writes, `idle writes for ${id}`).toBeLessThanOrEqual(2);
    }
  });

  it("reconciles a full heartbeat's worth of elapsed time without churn", () => {
    // The cadence constant is the reason the guard is needed: without it a
    // session sees one rewrite per beat for as long as the mirror is open.
    const beats = Math.round(60_000 / MIRROR_HEARTBEAT_MS);
    const speech = recorder("Root row. Cursor on the row.");
    setTextIfChanged(speech, "Root row. Cursor on the row.");
    for (let beat = 0; beat < beats; beat++) {
      setTextIfChanged(speech, "Root row. Cursor on the row.");
    }
    expect(speech.writes).toBeLessThanOrEqual(1);
  });

  it("keys the read-only structure on the document body, not on the heartbeat", () => {
    const tree = {
      root: "root",
      nodes: { root: { id: "root", kind: "row", children: ["a"] }, a: { id: "a", kind: "num", value: "1" } },
    };
    const republished = JSON.parse(JSON.stringify(tree));
    expect(mirrorTreeKey(republished)).toBe(mirrorTreeKey(tree));

    const moved = { ...tree, nodes: { ...tree.nodes, a: { id: "a", kind: "num", value: "2" } } };
    expect(mirrorTreeKey(moved)).not.toBe(mirrorTreeKey(tree));
    expect(mirrorTreeKey(undefined)).toBe("");
  });

  it("routes every mirror field and the structure rebuild through the guards", () => {
    const body = renderMirrorBody();
    for (const id of SPEECH_MIRROR_IDS) {
      expect(body).toContain(`setTextIfChanged(el("${id}")`);
      // No unguarded assignment may remain for a mirror field.
      expect(body).not.toMatch(new RegExp(`el\\("${id}"\\)\\.textContent\\s*=`));
    }
    expect(body).toContain("mirrorTreeKey(message.tree)");
    expect(body).toMatch(/if \(treeKey !== lastMirrorTreeKey\) \{/);
    // The rebuild stays inside that branch: compare positions in the source.
    expect(body.indexOf("renderMath(message.tree")).toBeGreaterThan(
      body.indexOf("if (treeKey !== lastMirrorTreeKey)"),
    );
  });
});
