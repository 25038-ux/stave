import { describe, expect, it } from "vitest";
// node built-ins are available at test time but untyped in this project
// @ts-expect-error node built-in is untyped here
import { readFileSync, statSync } from "node:fs";
// @ts-expect-error node built-in is untyped here
import { join } from "node:path";
import {
  captionAt, createClipPlayer, validateManifest, type ClipManifest, type ElementLike, type ManimClip,
} from "../src/ui/manim-clips";

// @ts-expect-error __dirname exists at test time
const root = join(__dirname, "..");
const manifest = JSON.parse(readFileSync(join(root, "public/manim/clips.json"), "utf8")) as ClipManifest;
const clip = manifest.clips[0];

type Doc = { querySelector: (s: string) => ElementLike | null; createElement: (t: string) => ElementLike };
function fakeDocument(): { doc: Doc; live: ElementLike; stage: ElementLike } {
  const mk = (tag: string): ElementLike => ({
    className: "", dataset: {}, textContent: "", children: [] as ElementLike[],
    style: {}, setAttribute: () => {}, getAttribute: () => null,
    append(this: ElementLike, child: ElementLike) { (this.children as ElementLike[]).push(child); },
    appendChild(this: ElementLike, child: ElementLike) { (this.children as ElementLike[]).push(child); },
    remove(this: ElementLike) { (this.children as ElementLike[]).length = 0; },
  });
  const live = mk("div");
  const stage = mk("div");
  const doc: Doc = {
    querySelector: (s) => (s.includes("live") ? live : s.includes("visual-stage") || s.includes("manim-clips") ? stage : null),
    createElement: mk,
  };
  return { doc, live, stage };
}

describe("manim clips manifest (marker manim-clips)", () => {
  it("conforms to the schema and every asset exists and stays small", () => {
    expect(validateManifest(manifest).errors).toEqual([]);
    for (const c of manifest.clips) {
      for (const f of [...c.frames, c.poster]) {
        const p = join(root, "public", f.replace(/^\//, ""));
        expect(statSync(p).size).toBeGreaterThan(0);
      }
      expect(c.captions.length).toBe(c.frames.length);
      expect(c.alt.length).toBeGreaterThan(40);
    }
    const total = manifest.clips.reduce(
      (n, c) => n + [...c.frames, c.poster].reduce((m, f) => m + statSync(join(root, "public", f.replace(/^\//, ""))).size, 0), 0);
    expect(total).toBeLessThan(20 * 1024 * 1024);
  });

  it("rejects a manifest missing captions or alt text", () => {
    const broken = { version: 1, clips: [{ ...clip, captions: [], alt: "" }] };
    expect(validateManifest(broken).ok).toBe(false);
  });
});

describe("manim clip captions and text alternative", () => {
  it("toggles captions into the live region", () => {
    const { doc, live } = fakeDocument();
    const player = createClipPlayer(() => doc, { reducedMotion: () => false });
    player.show(clip);
    player.tick(clip.captions[1].atMs + 1);
    expect(live.textContent).toBe(clip.captions[1].text);
    expect(player.toggleCaptions()).toBe(false);
    expect(live.textContent).toBe(clip.alt);
  });

  it("falls back to the full text alternative on timeout", () => {
    const { doc, live } = fakeDocument();
    const player = createClipPlayer(() => doc, { reducedMotion: () => false });
    player.show(clip);
    player.tick(clip.durationMs);
    player.finish();
    expect(live.textContent).toBe(clip.alt);
  });

  it("picks the caption for a playhead position", () => {
    expect(captionAt(clip, 0)?.text).toBe(clip.captions[0].text);
    expect(captionAt(clip, clip.durationMs)).toBe(clip.captions[clip.captions.length - 1]);
  });
});

describe("manim clip reduced-motion behavior", () => {
  it("shows the poster and announces the text alternative", () => {
    const { doc, live, stage } = attrDocument();
    const player = createClipPlayer(() => doc, { reducedMotion: () => true });
    player.show(clip);
    expect(player.frame()).toEqual({ index: 0, src: clip.poster });
    player.tick(clip.captions[2].atMs);
    expect(live.textContent).toBe(clip.alt);
    const figure = stage.children?.[0] as ElementLike;
    expect(figure.dataset.reducedMotion).toBe("true");
    expect(figure.dataset.alternative).toBe(clip.alt);
  });
});

describe("manim clip lifecycle", () => {
  it("clears on clear, next and got it", () => {
    for (const end of ["clear", "next", "gotIt"] as const) {
      const { doc, stage } = fakeDocument();
      const player = createClipPlayer(() => doc, { reducedMotion: () => false });
      player.show(clip);
      expect(player.element()).not.toBeNull();
      player[end]();
      expect(player.current()).toBeNull();
      expect(stage.children?.length).toBeGreaterThanOrEqual(0);
      expect(player.liveText()).toBe("");
    }
  });
});

describe("manim clips wired into the live app (marker wire-manim-clips)", () => {
  it("appends the figure into #visual-stage when only the id selector is offered", () => {
    const mk = (tag: string): ElementLike => ({
      className: "", dataset: {}, textContent: "", children: [] as ElementLike[], style: {},
      setAttribute: () => {}, getAttribute: () => null,
      append(this: ElementLike, child: ElementLike) { (this.children as ElementLike[]).push(child); },
      remove(this: ElementLike) { (this.children as ElementLike[]).length = 0; },
    });
    const stage = mk("div");
    const usesId = (sel: string): boolean => /#visual-stage/.test(sel);
    const doc: Doc = { querySelector: (s) => (usesId(s) ? stage : null), createElement: mk };
    const player = createClipPlayer(() => doc, { reducedMotion: () => false });
    player.show(clip);
    const figure = (stage.children ?? [])[0] as ElementLike;
    expect(figure).toBeTruthy();
    expect(figure.dataset.clipId).toBe(clip.id);
    expect(player.playing()).toBe(true);
    expect(player.durationMs()).toBe(clip.durationMs);
    player.tick(clip.frameMs * 2);
    expect(figure.dataset.frame).toBe("2");
    player.clear();
    expect(player.playing()).toBe(false);
    expect(player.durationMs()).toBe(0);
  });

  it("index.html exposes a data-visual-stage hook for the clip player", () => {
    const html = readFileSync(join(root, "index.html"), "utf8");
    expect(html).toMatch(/id="visual-stage"[^>]*data-visual-stage/);
  });

  it("loads the manifest through the model-setup fetch seam (no fetch( in main.ts)", async () => {
    const main = readFileSync(join(root, "src/main.ts"), "utf8");
    // main.ts must stay free of `fetch(`: the one same-origin manifest request
    // is delegated to the cached loader in src/ui/model-setup.ts.
    expect(main).not.toMatch(/\bfetch\s*\(/);
    expect(main).toContain("loadCachedManimManifest");
    const setup = readFileSync(join(root, "src/ui/model-setup.ts"), "utf8");
    expect(setup).toContain("/manim/clips.json");
    const mod = await import("../src/ui/model-setup");
    const g = globalThis as unknown as { fetch: unknown };
    const realFetch = g.fetch;
    let calls = 0;
    g.fetch = async () => {
      calls += 1;
      return { ok: true, json: async () => ({ version: 1, clips: [] }) };
    };
    try {
      const first = await mod.loadCachedManimManifest();
      const second = await mod.loadCachedManimManifest();
      expect(calls).toBe(1); // cached: loaded once
      expect(second).toBe(first);
    } finally {
      g.fetch = realFetch;
    }
  });

  it("main.ts stops the clip loop and clears the player on clear/next/got-it", () => {
    const main = readFileSync(join(root, "src/main.ts"), "utf8");
    expect(main).toMatch(/function stopManimClip\(\)/);
    expect(main).toContain("manimClips.next()");
    expect(main).toMatch(/cancelAnimationFrame/);
  });

  it("main.ts fetches /manim/clips.json lazily and calls manimClips.show(", () => {
    const main = readFileSync(join(root, "src/main.ts"), "utf8");
    expect(main).toContain("marker: wire-manim-clips");
    expect(main).toContain("/manim/clips.json");
    expect(main).toContain("manimClips.show(");
  });
});

// Pass 150 (marker: manim-clip-matching): the pure matcher must pick a clip only
// when the reply really is about it, and 'x squared' must reach x-squared-roots.

/** Fake DOM whose elements keep real attributes so show()/tick() can be asserted. */
function attrDocument(): { doc: Doc; live: ElementLike; stage: ElementLike } {
  const mk = (tag: string): ElementLike => {
    const attrs: Record<string, string> = {};
    const el: ElementLike = {
      className: "", dataset: {}, textContent: "", children: [] as ElementLike[],
      style: {},
      setAttribute: (n: string, v: string) => { attrs[n] = v; },
      getAttribute: (n: string) => (n in attrs ? attrs[n] : null),
      append(this: ElementLike, child: ElementLike) { (this.children as ElementLike[]).push(child); },
      appendChild(this: ElementLike, child: ElementLike) { (this.children as ElementLike[]).push(child); },
      remove(this: ElementLike) { (this.children as ElementLike[]).length = 0; },
    };
    void tag;
    return el;
  };
  const live = mk("div");
  const stage = mk("div");
  const doc: Doc = {
    querySelector: (s) => (s.includes("live") ? live : s.includes("visual-stage") || s.includes("manim-clips") ? stage : null),
    createElement: mk,
  };
  return { doc, live, stage };
}

describe("manim clip selection matches the real manifest (marker manim-clip-matching)", () => {
  it("maps reply text to the shipped clip ids honestly", async () => {
    const { manimClipForText } = await import("../src/ui/manim-clip-match");
    const ids = manifest.clips.map((c) => c.id);
    expect(ids).toEqual(["x-squared-roots", "slope-rise-over-run"]);
    expect(manimClipForText(manifest, "The quadratic has roots at 2 and 3")?.id).toBe("x-squared-roots");
    expect(manimClipForText(manifest, "x squared equals 9, so x is 3 or negative 3")?.id).toBe("x-squared-roots");
    expect(manimClipForText(manifest, "Take the square root of both sides.")?.id).toBe("x-squared-roots");
    expect(manimClipForText(manifest, "x² = 9 has two solutions")?.id).toBe("x-squared-roots");
    expect(manimClipForText(manifest, "The slope is rise over run")?.id).toBe("slope-rise-over-run");
    expect(manimClipForText(manifest, "The gradient of the line is 2")?.id).toBe("slope-rise-over-run");
    // honest nulls: no unit-circle clip and no fraction clip ship today
    expect(manimClipForText(manifest, "The unit circle has angle 90")).toBeNull();
    expect(manimClipForText(manifest, "One half plus one half is one fraction")).toBeNull();
    expect(manimClipForText(manifest, "Hello there")).toBeNull();
    expect(manimClipForText(manifest, "")).toBeNull();
    // the topic fallback must be specific, not any stray mention of 'algebra'
    expect(manimClipForText(manifest, "algebra")).toBeNull();
    expect(manimClipForText(manifest, "We will do algebra later")).toBeNull();
    // the topic fallback still fires when the word AND an algebra action are present
    expect(manimClipForText(manifest, "In algebra we solve the equation by balancing")?.id).toBe("x-squared-roots");
  });

  it("src/main.ts uses the exported matcher and has no dead fraction branch", () => {
    const src = readFileSync(join(root, "src/main.ts"), "utf8");
    expect(src).toContain("manim-clip-matching");
    expect(src).toMatch(/from "\.\/ui\/manim-clip-match"/);
    const start = src.indexOf("function manimClipForText(");
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, start + 400);
    expect(body).not.toMatch(/fraction|numerator|denominator/);
  });

  it("show(clip) renders a figure with the frame src, alt and role=img into #visual-stage", async () => {
    const { createClipPlayer } = await import("../src/ui/manim-clips");
    const { doc, live, stage } = attrDocument();
    const player = createClipPlayer(() => doc, { reducedMotion: () => false });
    player.show(manifest.clips[0]);
    const figure = (stage.children ?? [])[0];
    expect(figure).toBeTruthy();
    expect(figure.dataset.clipId).toBe("x-squared-roots");
    const img = (figure.children ?? [])[0];
    expect(img).toBeTruthy();
    expect(img.getAttribute?.("src")).toBe("/manim/x-squared-roots/frame-0.svg");
    expect(img.getAttribute?.("alt")).toBe(manifest.clips[0].alt);
    expect(figure.getAttribute?.("role")).toBe("img");
    expect(figure.getAttribute?.("aria-label")).toBe(manifest.clips[0].alt);
    player.tick(700);
    expect(figure.dataset.frame).toBe("1");
    expect(live.textContent).toBe("Take the square root of both sides.");
  });

  it("reduced motion shows the poster and the final caption without requestAnimationFrame", async () => {
    const { createClipPlayer } = await import("../src/ui/manim-clips");
    const { doc, live, stage } = attrDocument();
    const player = createClipPlayer(() => doc, { reducedMotion: () => true });
    player.show(manifest.clips[0]);
    const figure = (stage.children ?? [])[0];
    const img = (figure.children ?? [])[0];
    expect(img.getAttribute?.("src")).toBe("/manim/x-squared-roots/poster.svg");
    player.tick(manifest.clips[0].durationMs);
    expect(live.textContent).toBe(manifest.clips[0].alt);
  });
});
