import { describe, expect, it } from "vitest";
import { createWebAudioPlayer } from "../src/ui/audio";
import { SonificationPlayer, compileSeries } from "../src/core/sonify";
import mainSource from "../src/main.ts?raw";

/**
 * Review 36: stopping a sweep.
 *
 * Measured baseline (built `dist/`, headless Chromium, before the fix):
 * - start the sweep from `#scrub` (Space), stop it with Space again and the
 *   status line read "Sweep finished: 0 of 61 tones started." instead of
 *   "Playback stopped.": the cancelled sweep's own `.then`/`.finally` ran a
 *   microtask later and overwrote the stop message (and cleared the playing
 *   flag belonging to no sweep at all).
 * - dragging `#scrub` during a sweep left the sweep sounding, so the pitches no
 *   longer matched the marker the slider had moved to.
 * - pressing "Piecewise example" during a sweep kept the quadratic's tones
 *   playing while the panel said "sound withheld".
 *
 * The adapter had a matching audible defect: `stop()` scheduled a 20 ms fade
 * and then disconnected the gain node in the same tick, so the fade never
 * reached the speakers and the cut clicked.
 */

type FakeParam = {
  value: number;
  events: string[];
  setValueAtTime: (value: number, time: number) => void;
  exponentialRampToValueAtTime: (value: number, time: number) => void;
  cancelScheduledValues: (time: number) => void;
};

function fakeParam(initial = 1): FakeParam {
  return {
    value: initial,
    events: [],
    setValueAtTime(value, time) {
      this.value = value;
      this.events.push(`set:${value}`);
    },
    exponentialRampToValueAtTime(value, time) {
      this.value = value;
      this.events.push(`ramp:${value}:${time}`);
    },
    cancelScheduledValues() {
      this.events.push("cancel");
    },
  };
}

function fakeContext() {
  const oscillators: Array<{
    frequency: FakeParam;
    stops: number[];
    onended: (() => void) | null;
    disconnected: boolean;
  }> = [];
  const gains: Array<{ gain: FakeParam; disconnected: boolean }> = [];
  const ctx = {
    currentTime: 0,
    state: "running",
    destination: {},
    createOscillator() {
      const osc = {
        type: "sine",
        frequency: fakeParam(440),
        stops: [] as number[],
        onended: null as (() => void) | null,
        disconnected: false,
        connect() {},
        disconnect() {
          osc.disconnected = true;
        },
        start() {},
        stop(time: number) {
          osc.stops.push(time);
          // Real Web Audio fires onended asynchronously once the stop time is
          // reached; settle() is guarded, so this cannot defeat the fade.
          queueMicrotask(() => osc.onended?.());
        },
      };
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      const gain = {
        gain: fakeParam(1),
        connected: [] as unknown[],
        disconnected: false,
        connect() {},
        disconnect() {
          gain.disconnected = true;
        },
      };
      gains.push(gain);
      return gain;
    },
  };
  return { ctx, oscillators, gains };
}

const tone = { index: 0, startMs: 0, frequencyHz: 440, pan: 0, gain: 1 };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("review-36: the stop fade is heard, not clipped", () => {
  it("keeps the gain graph connected while the fade plays out", async () => {
    const { ctx, oscillators, gains } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const pending = player.play(tone);

    player.stop();

    // The fade is scheduled at the stop instant and the voice settles at once,
    // so the sweep driver cannot hang ...
    expect(gains[0].gain.events).toContain("ramp:0.0001:0.02");
    expect(oscillators[0].stops).toEqual([0.12, 0.02]);
    await expect(pending).resolves.toBeUndefined();
    // ... but the nodes stay in the graph: disconnecting now would cut the
    // voice at its current amplitude, which is the click the fade prevents.
    expect(gains[0].disconnected).toBe(false);
    expect(oscillators[0].disconnected).toBe(false);

    await sleep(50);
    expect(gains[0].disconnected).toBe(true);
    expect(oscillators[0].disconnected).toBe(true);
    player.close();
  });

  it("a stop does not silence the tone started straight after it", async () => {
    const { ctx, oscillators, gains } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const first = player.play(tone);
    player.stop();

    const second = player.play({ ...tone, frequencyHz: 880 });
    expect(oscillators).toHaveLength(2);
    expect(oscillators[1].frequency.value).toBe(880);
    // The cancelled voice keeps its own fade, and the new voice started in the
    // same tick is untouched: no stop ramp of its own, still connected.
    expect(gains[0].gain.events).toContain("ramp:0.0001:0.02");
    expect(gains[1].gain.events).not.toContain("ramp:0.0001:0.02");
    expect(oscillators[1].disconnected).toBe(false);

    await sleep(50);
    // The deferred teardown belongs to the cancelled voice only.
    expect(oscillators[0].disconnected).toBe(true);
    player.stop();
    await second;
    await first;
    player.close();
  });

  it("stop after stop is idempotent and still resolves every tone", async () => {
    const { ctx } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const a = player.play(tone);
    player.stop();
    player.stop();
    await expect(a).resolves.toBeUndefined();
    await expect(player.play(tone)).resolves.toBeUndefined();
    player.close();
  });

  it("a refreshed sweep replaces the cancelled one instead of overlapping", async () => {
    const { ctx, oscillators } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const sonify = new SonificationPlayer(player);
    const tones = compileSeries([
      { x: 0, y: 0, delta: 1 },
      { x: 1, y: 1, delta: 1 },
      { x: 2, y: 4, delta: 1 },
    ]);

    void sonify.playSeries(tones);
    sonify.stop();
    const started = await sonify.playSeries(tones);
    expect(started).toBe(3);
    expect(oscillators.length).toBe(4);
    sonify.stop();
    player.close();
  });
});

/** The shipped main module is read as text, as integration.test.ts does. */
const mainText: string = mainSource;

function body(name: string, nextMarker: string): string {
  const start = mainText.indexOf(`function ${name}`);
  expect(start, `${name} exists`).toBeGreaterThan(-1);
  return mainText.slice(start, mainText.indexOf(nextMarker, start));
}

describe("review-36: a stopped sweep cannot rewrite the stop", () => {
  it("stopAudio cancels through the generation counter", () => {
    const stop = body("stopAudio", "function vertexCue");
    expect(stop).toContain("cancelSweep()");
    expect(stop).not.toContain("sweepPlaying = false");
    const cancel = body("cancelSweep", "function stopAudio");
    expect(cancel).toContain("sweepGeneration += 1");
    expect(cancel).toContain("sweepPlaying = false");
    expect(cancel).toContain("presenter.stop()");
  });

  it("both sweeps ignore their own late callbacks after a newer generation", () => {
    for (const [name, next] of [
      ["playSweep", "function playZeroLineSweep"],
      ["playZeroLineSweep", "function speakGraphSummary"],
    ]) {
      const source = body(name, next);
      expect(source, `${name} stamps its generation`).toContain(
        "const generation = (sweepGeneration += 1)",
      );
      const guards = source.match(/if \(generation !== sweepGeneration\) return;/g) ?? [];
      expect(guards.length, `${name} guards then/catch/finally`).toBe(3);
      expect(source).not.toMatch(/finally\(\(\) => \{\s*sweepPlaying = false;\s*\}\)/);
    }
  });

  it("scrubbing, piecewise mode and a new document cancel a live sweep", () => {
    const scrub = mainText.slice(
      mainText.indexOf('scrub.addEventListener("input"'),
      mainText.indexOf('scrub.addEventListener("change"'),
    );
    expect(scrub).toContain("if (sweepPlaying)");
    expect(scrub).toContain("cancelSweep()");

    const toggle = body("togglePiecewise", "function playSweep");
    expect(toggle).toContain("cancelSweep()");

    const newDoc = body("startNewDocument", "function handleShortcut");
    expect(newDoc).toContain("cancelSweep()");
  });

  it("Escape cancels the sweep instead of only silencing it", () => {
    const escapeCase = mainText.slice(
      mainText.indexOf('case "escape":'),
      mainText.indexOf('case "tab":'),
    );
    // Measured before the fix: starting the sweep then pressing Escape left the
    // status reading "Sweep finished: 2 of 61 tones started." - the cancelled
    // sweep's `.then` ran a microtask later because nobody bumped the counter.
    expect(escapeCase).toContain("cancelSweep()");
    expect(escapeCase).not.toContain("presenter.stop()");
    expect(escapeCase).not.toMatch(/^\s*sweepPlaying = false;/m);
    // The user still hears that the sound stopped, as the help row promises.
    expect(escapeCase).toContain('status.textContent = "Playback stopped."');
    expect(escapeCase).toContain('announce("Playback stopped.")');
  });
});
