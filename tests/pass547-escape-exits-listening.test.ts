import { describe, expect, it, vi } from "vitest";
import {
  escapeStopsVoiceLoop,
  escapeStopsVoiceTurn,
} from "../src/ui/escape-exits-listening";
import src from "../src/main.ts?raw";

/** A fake voice loop that starts listening and records the stop. */
function listeningLoop() {
  let state = "listening";
  const stop = vi.fn(() => {
    state = "idle";
  });
  return {
    loop: { state: () => state, stop },
    stop,
    state: () => state,
  };
}

function fakeTarget(inside: string[] = []) {
  return {
    closest(selector: string) {
      return inside.some((s) => selector.includes(s)) ? {} : null;
    },
  };
}

describe("pass 547 escape-exits-listening", () => {
  it("marks the Escape route that leaves the listening state in src/main.ts", () => {
    expect(src).toContain("escape-exits-listening");
    // The Escape route must route through the shared helper, so the marker and
    // the call live in the same handler body.
    const at = src.lastIndexOf("escape-exits-listening");
    const escapeRoute = src.slice(at - 200, at + 900);
    expect(escapeRoute).toContain("escape-exits-listening");
    expect(escapeRoute).toContain("escapeStopsVoiceLoop(");
  });

  it("Escape on the orb stage stops a listening loop and returns it to idle", () => {
    const h = listeningLoop();
    const prevent = vi.fn();
    const handled = escapeStopsVoiceLoop(
      { key: "Escape", target: fakeTarget(["#orb-stage"]), preventDefault: prevent },
      h.loop,
    );
    expect(handled).toBe(true);
    expect(h.stop).toHaveBeenCalledTimes(1);
    expect(h.state()).toBe("idle");
    expect(prevent).toHaveBeenCalled();
  });

  it("stops speaking/thinking turns too", () => {
    for (const s of ["speaking", "thinking"]) {
      expect(escapeStopsVoiceTurn("Escape", fakeTarget(["#orb-stage"]), s)).toBe(true);
    }
  });

  it("Escape aimed at the Tools panel, a dialog or the equation leaves the loop alone", () => {
    for (const owner of ["[data-tools-panel]", "dialog[open]", "#expression"]) {
      const h = listeningLoop();
      const handled = escapeStopsVoiceLoop(
        { key: "Escape", target: fakeTarget([owner]) },
        h.loop,
      );
      expect(handled).toBe(false);
      expect(h.stop).not.toHaveBeenCalled();
      expect(h.state()).toBe("listening");
    }
  });

  it("does nothing when the loop is already idle or the key is not Escape", () => {
    const h = listeningLoop();
    h.loop.stop();
    expect(
      escapeStopsVoiceLoop({ key: "Escape", target: fakeTarget(["#orb-stage"]) }, h.loop),
    ).toBe(false);
    const live = listeningLoop();
    expect(
      escapeStopsVoiceLoop({ key: " ", target: fakeTarget(["#orb-stage"]) }, live.loop),
    ).toBe(false);
    expect(live.stop).not.toHaveBeenCalled();
  });

  it("tolerates a null target and a null loop", () => {
    const h = listeningLoop();
    expect(escapeStopsVoiceLoop({ key: "Escape", target: null }, h.loop)).toBe(true);
    expect(h.state()).toBe("idle");
    expect(escapeStopsVoiceLoop(null, h.loop)).toBe(false);
    expect(escapeStopsVoiceLoop({ key: "Escape", target: null }, null)).toBe(false);
  });
});
