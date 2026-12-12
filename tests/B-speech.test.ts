import { describe, expect, it } from "vitest";
import { NODE_KINDS, type NodeKind } from "../src/core/types";
import {
  CursorAnnouncer,
  REGISTER_RATE,
  SPEECH_MODE_STORAGE_KEY,
  SPEECH_TEMPLATES,
  SpeechPlayer,
  UtteranceQueue,
  CancellablePlayback,
  compileUtterance,
  readAnnouncementMode,
  routeAnnouncement,
  writeAnnouncementMode,
  type SpeechAdapter,
  type Utterance,
} from "../src/core/speech";

describe("speech templates", () => {
  it("covers all 16 node kinds in all three registers", () => {
    expect(NODE_KINDS).toHaveLength(16);
    for (const kind of NODE_KINDS) {
      expect(SPEECH_TEMPLATES[kind]).toBeDefined();
      for (const register of ["terse", "standard", "verbose"] as const) {
        expect(SPEECH_TEMPLATES[kind][register].length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps register wording distinct where the spec names it", () => {
    expect(SPEECH_TEMPLATES.Frac.terse).toBe("frac");
    expect(SPEECH_TEMPLATES.Frac.standard).toBe("numerator");
    expect(SPEECH_TEMPLATES.Frac.verbose).toBe("fraction begins, numerator");
    expect(SPEECH_TEMPLATES.Group.standard).toBe("open paren");
    expect(SPEECH_TEMPLATES.Root.standard).toBe("square root");
  });
});

describe("utterance compilation", () => {
  it("uses browser pitch ratios in [0,2], never Hz", () => {
    for (const register of ["terse", "standard", "verbose"] as const) {
      const u = compileUtterance("Frac", register);
      expect(u.pitch).toBeGreaterThanOrEqual(0);
      expect(u.pitch).toBeLessThanOrEqual(2);
      expect(u.rate).toBe(REGISTER_RATE[register]);
      expect(u.pitch).toBeLessThan(8); // a Hz value of 8 would fail the ratio contract
    }
  });

  it("raises pitch on container entry and lowers it on exit", () => {
    const base = compileUtterance("Frac", "standard", { event: "focus" });
    const entry = compileUtterance("Frac", "standard", { event: "enter" });
    const exit = compileUtterance("Frac", "standard", { event: "exit" });
    expect(entry.pitch).toBeGreaterThan(base.pitch);
    expect(exit.pitch).toBeLessThan(base.pitch);
  });

  it("keeps pitch clamped at the browser bounds", () => {
    const high = compileUtterance("Frac", "standard", { event: "enter", pitchRatio: 1.99 });
    const low = compileUtterance("Frac", "standard", { event: "exit", pitchRatio: 0.01 });
    expect(high.pitch).toBeLessThanOrEqual(2);
    expect(low.pitch).toBeGreaterThanOrEqual(0);
  });

  it("appends a 90 ms structural gap and substitutes values", () => {
    const u = compileUtterance("Term", "standard", { value: "x", event: "enter" });
    expect(u.text).toContain("x");
    expect(u.gapAfterMs).toBe(90);
  });
});

describe("utterance queue", () => {
  it("preserves FIFO ordering and can be drained", () => {
    const q = new UtteranceQueue();
    const mk = (text: string): Utterance => ({ text, rate: 1, pitch: 1, gapAfterMs: 0 });
    q.enqueue(mk("one"));
    q.enqueue(mk("two"));
    q.enqueue(mk("three"));
    expect(q.size).toBe(3);
    expect(q.dequeue()?.text).toBe("one");
    expect(q.dequeue()?.text).toBe("two");
    expect(q.drain().map((u) => u.text)).toEqual(["three"]);
    expect(q.size).toBe(0);
  });

  it("drops the oldest item when the queue is over its bound", () => {
    const q = new UtteranceQueue({ maxSize: 2 });
    const mk = (text: string): Utterance => ({ text, rate: 1, pitch: 1, gapAfterMs: 0 });
    q.enqueue(mk("one"));
    q.enqueue(mk("two"));
    q.enqueue(mk("three"));
    expect(q.size).toBe(2);
    expect(q.dequeue()?.text).toBe("two");
  });

  it("coalesces rapid moves to the latest node", () => {
    const q = new UtteranceQueue();
    const mk = (text: string): Utterance => ({ text, rate: 1, pitch: 1, gapAfterMs: 0 });
    q.enqueueMove(mk("a"));
    q.enqueueMove(mk("b"));
    expect(q.size).toBe(1);
    expect(q.dequeue()?.text).toBe("b");
  });
});

describe("cancellable playback", () => {
  it("plays in order and reports cancellation", async () => {
    const spoken: string[] = [];
    const adapter: SpeechAdapter = {
      speak: (u) => {
        spoken.push(u.text);
      },
      cancel: () => {},
    };
    const playback = new CancellablePlayback(adapter);
    expect(await playback.play({ text: "one", rate: 1, pitch: 1, gapAfterMs: 0 })).toBe(true);
    expect(await playback.play({ text: "two", rate: 1, pitch: 1, gapAfterMs: 0 })).toBe(true);
    expect(spoken).toEqual(["one", "two"]);
  });

  it("cancels an in-flight utterance and ignores its completion", async () => {
    let finish: (() => void) | undefined;
    let cancelled = 0;
    const adapter: SpeechAdapter = {
      speak: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      cancel: () => {
        cancelled += 1;
      },
    };
    const playback = new CancellablePlayback(adapter);
    const pending = playback.play({ text: "slow", rate: 1, pitch: 1, gapAfterMs: 0 });
    playback.cancel();
    finish?.();
    expect(await pending).toBe(false);
    expect(cancelled).toBe(1);
    expect(playback.isCancelled).toBe(true);
  });

  it("can play again after cancellation", async () => {
    const adapter: SpeechAdapter = {
      speak: () => {},
      cancel: () => {},
    };
    const playback = new CancellablePlayback(adapter);
    const first = playback.play({ text: "one", rate: 1, pitch: 1, gapAfterMs: 0 });
    playback.cancel();
    await first;
    expect(playback.isCancelled).toBe(false);
    expect(await playback.play({ text: "two", rate: 1, pitch: 1, gapAfterMs: 0 })).toBe(true);
  });
});

describe("announcement modes avoid duplicate voices", () => {
  it("gives exactly one owner per channel", () => {
    const instrument = routeAnnouncement("instrument", "numerator");
    expect(instrument.browserSpeechText).toBe("numerator");
    expect(instrument.liveRegionText).toBeNull();

    const screenReader = routeAnnouncement("screen-reader", "numerator");
    expect(screenReader.browserSpeechText).toBeNull();
    expect(screenReader.liveRegionText).toBe("numerator");

    const off = routeAnnouncement("off", "numerator");
    expect(off.browserSpeechText).toBeNull();
    expect(off.liveRegionText).toBeNull();
  });
});

describe("cursor position announcer", () => {
  it("announces every third move and the final node", () => {
    const announcer = new CursorAnnouncer(3);
    expect([1, 2, 3, 4, 5, 6].map(() => announcer.move())).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
    expect(announcer.finalize()).toBe(true);
  });

  it("rejects a non-positive interval", () => {
    expect(() => new CursorAnnouncer(0)).toThrow();
    const kinds: NodeKind[] = [...NODE_KINDS];
    expect(kinds).toHaveLength(16);
  });
});


describe("cancellation ordering boundaries", () => {
  const u = (text: string): Utterance => ({ text, rate: 1, pitch: 1, gapAfterMs: 0 });

  it("does not mark a newer play cancelled when an older play settles late", async () => {
    const pending: Array<() => void> = [];
    const adapter: SpeechAdapter = {
      speak: () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
      cancel: () => {},
    };
    const playback = new CancellablePlayback(adapter);
    const first = playback.play(u("one"));
    const second = playback.play(u("two"));
    pending[0]();
    expect(await first).toBe(false);
    pending[1]();
    expect(await second).toBe(true);
    expect(playback.isCancelled).toBe(false);
  });

  it("keeps a new play alive when an older cancelled play settles late", async () => {
    const pending: Array<() => void> = [];
    const adapter: SpeechAdapter = {
      speak: () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
      cancel: () => {},
    };
    const playback = new CancellablePlayback(adapter);
    const first = playback.play(u("one"));
    playback.cancel();
    const second = playback.play(u("two"));
    pending[0]();
    expect(await first).toBe(false);
    pending[1]();
    expect(await second).toBe(true);
    expect(playback.isCancelled).toBe(false);
  });
});

describe("speech player sequencing", () => {
  const u = (text: string, gapAfterMs = 0): Utterance => ({
    text,
    rate: 1,
    pitch: 1,
    gapAfterMs,
  });

  it("speaks queued utterances FIFO and waits each structural gap", async () => {
    const spoken: string[] = [];
    const gaps: number[] = [];
    const player = new SpeechPlayer(
      {
        speak: (utterance) => {
          spoken.push(utterance.text);
        },
        cancel: () => {},
      },
      { wait: async (ms) => { gaps.push(ms); } },
    );
    player.enqueue(u("one", 90));
    player.enqueue(u("two"));
    player.enqueue(u("three"));
    expect(player.isSpeaking).toBe(true);
    await player.flush();
    expect(spoken).toEqual(["one", "two", "three"]);
    expect(gaps).toEqual([90]);
    expect(player.isSpeaking).toBe(false);
    expect(player.currentUtterance).toBeNull();
  });

  it("exposes the current line for mirrors and the announcement modes", async () => {
    let release: (() => void) | undefined;
    const player = new SpeechPlayer({
      speak: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      cancel: () => {},
    });
    player.enqueue(u("numerator"));
    expect(player.currentUtterance?.text).toBe("numerator");
    release?.();
    await player.flush();
    expect(player.currentUtterance).toBeNull();
  });

  it("cancels in-flight and queued speech and ignores late completion", async () => {
    const spoken: string[] = [];
    let release: (() => void) | undefined;
    const player = new SpeechPlayer({
      speak: (utterance) => {
        spoken.push(utterance.text);
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      },
      cancel: () => {},
    });
    player.enqueue(u("one", 90));
    player.enqueue(u("two"));
    player.cancel();
    release?.();
    await player.flush();
    expect(spoken).toEqual(["one"]);
    expect(player.isSpeaking).toBe(false);
    expect(player.currentUtterance).toBeNull();
  });

  it("accepts new speech after cancellation", async () => {
    const spoken: string[] = [];
    const player = new SpeechPlayer({
      speak: (utterance) => {
        spoken.push(utterance.text);
      },
      cancel: () => {},
    });
    player.enqueue(u("one"));
    player.cancel();
    await player.flush();
    player.enqueue(u("two"));
    await player.flush();
    expect(spoken).toEqual(["one", "two"]);
  });
});

describe("announcement mode preference", () => {
  const storage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
  };

  it("defaults to one owning channel and persists an explicit mode", () => {
    const s = storage();
    expect(readAnnouncementMode(s)).toBe("instrument");
    expect(writeAnnouncementMode(s, "screen-reader")).toBe("screen-reader");
    expect(readAnnouncementMode(s)).toBe("screen-reader");
    expect(s.getItem(SPEECH_MODE_STORAGE_KEY)).toBe("screen-reader");
  });

  it("ignores unknown stored values and survives blocked storage", () => {
    expect(readAnnouncementMode({ getItem: () => "unknown", setItem: () => {} })).toBe(
      "instrument",
    );
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readAnnouncementMode(throwing)).toBe("instrument");
    expect(writeAnnouncementMode(throwing, "off")).toBe("off");
  });
});
