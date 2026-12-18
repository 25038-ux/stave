import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ORB_ISLAND_MARKER,
  ORB_ISLAND_SIZE,
  clampLevel,
  orbIsland,
  orbSignal,
  toOrbIslandState,
} from "../src/ui/orb-island";

describe("pass 550: orb-island mounts the official orb-ui orb", () => {
  it("maps idle/listening/thinking/speaking and collapses anything else to idle", () => {
    for (const s of ["idle", "listening", "thinking", "speaking"] as const) {
      expect(toOrbIslandState(s)).toBe(s);
    }
    expect(toOrbIslandState(undefined)).toBe("idle");
    expect(toOrbIslandState(null)).toBe("idle");
    expect(toOrbIslandState("")).toBe("idle");
    expect(toOrbIslandState("error")).toBe("idle");
    expect(toOrbIslandState(42)).toBe("idle");
  });

  it("clamps levels to 0..1 and treats NaN/undefined as 0", () => {
    expect(clampLevel(0.42)).toBeCloseTo(0.42);
    expect(clampLevel(-3)).toBe(0);
    expect(clampLevel(9)).toBe(1);
    expect(clampLevel(Number.NaN)).toBe(0);
    expect(clampLevel(undefined)).toBe(0);
    expect(clampLevel("0.5" as unknown)).toBe(0);
    expect(clampLevel(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("builds the controlled orb-ui signal with both volumes clamped", () => {
    const mapped = orbSignal("speaking", 1.7);
    expect(mapped.state).toBe("speaking");
    expect(mapped.signal).toEqual({ state: "speaking", inputVolume: 1, outputVolume: 1 });
    const quiet = orbSignal("listening", -0.2);
    expect(quiet.signal.inputVolume).toBe(0);
    expect(quiet.signal.outputVolume).toBe(0);
    const unknown = orbSignal("nonsense", Number.NaN);
    expect(unknown.state).toBe("idle");
    expect(unknown.signal.state).toBe("idle");
  });

  it("renders the orb-ui control with data-state, size floor and accessible label", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "thinking", level: 0.5 }));
    expect(html).toContain("orb-island");
    // controlled state is observable next to the orb-ui control
    expect(html).toContain('data-state="thinking"');
    // one interactive control: the orb-ui root carries role=button/tabIndex=0
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Speak a command or equation"');
    // and it is the only control in the island
    expect(html.match(/role="button"/g)?.length).toBe(1);
    // 220px default, never below the 120px root-contract floor
    expect(html).toMatch(/220px/);
    const small = renderToStaticMarkup(orbIsland({ state: "idle", size: 40 }));
    expect(small).toMatch(/120px/);
    expect(ORB_ISLAND_SIZE).toBe(220);
    expect(ORB_ISLAND_MARKER).toBe("orb-island");
  });

  it("an unknown state still renders the resting orb", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "connecting", level: undefined }));
    expect(html).toContain('data-state="idle"');
    expect(html).toContain('aria-label="Speak a command or equation"');
  });
});
