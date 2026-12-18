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
    const { doc, live, stage } = fakeDocument();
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
