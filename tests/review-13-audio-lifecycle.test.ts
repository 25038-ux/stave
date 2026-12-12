import { describe, expect, it } from "vitest";
import { createWebAudioPlayer } from "../src/ui/audio";
import { SonificationPlayer, compileSeries } from "../src/core/sonify";

/**
 * Regression tests for the Web Audio adapter lifecycle (review-13).
 *
 * Baseline defect: `stop()` closed the AudioContext and latched a `closed`
 * flag, so pressing Stop (or Escape) once muted the app until reload, and the
 * sounding oscillator kept ringing for its remaining tail after "Playback
 * stopped." These tests pin the fixed contract: stop is non-terminal and
 * silences live voices; close is terminal.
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
      this.events.push(`set:${value}:${time}`);
    },
    exponentialRampToValueAtTime(value, time) {
      this.value = value;
      this.events.push(`ramp:${value}:${time}`);
    },
    cancelScheduledValues(time) {
      this.events.push(`cancel:${time}`);
    },
  };
}

function fakeContext() {
  const created = {
    oscillators: [] as Array<{
      type: string;
      frequency: FakeParam;
      starts: number[];
      stops: number[];
      onended: (() => void) | null;
      connected: unknown[];
      disconnected: boolean;
    }>,
    gains: [] as Array<{ gain: FakeParam; connected: unknown[]; disconnected: boolean }>,
  };
  const ctx = {
    currentTime: 0,
    state: "running" as string,
    destination: { name: "destination" },
    resumeCalls: 0,
    closeCalls: 0,
    resume() {
      ctx.resumeCalls += 1;
      return Promise.resolve();
    },
    close() {
      ctx.closeCalls += 1;
      ctx.state = "closed";
      return Promise.resolve();
    },
    createOscillator() {
      const frequency = fakeParam(440);
      const osc = {
        type: "sine",
        frequency,
        starts: [] as number[],
        stops: [] as number[],
        onended: null as (() => void) | null,
        connected: [] as unknown[],
        disconnected: false,
        connect(target: unknown) {
          osc.connected.push(target);
        },
        disconnect() {
          osc.disconnected = true;
        },
        start(time: number) {
          osc.starts.push(time);
        },
        stop(time: number) {
          osc.stops.push(time);
          // Real Web Audio fires onended asynchronously after stop().
          queueMicrotask(() => osc.onended?.());
        },
      };
      created.oscillators.push(osc);
      return osc;
    },
    createGain() {
      const gain = {
        gain: fakeParam(1),
        connected: [] as unknown[],
        disconnected: false,
        connect(target: unknown) {
          gain.connected.push(target);
        },
        disconnect() {
          gain.disconnected = true;
        },
      };
      created.gains.push(gain);
      return gain;
    },
  };
  return { ctx, created };
}

const tone = { index: 0, startMs: 0, frequencyHz: 440, pan: 0, gain: 1 };

describe("review-13 web audio lifecycle", () => {
  it("stop silences the live oscillator instead of letting its tail ring", async () => {
    const { ctx, created } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const pending = player.play(tone);

    expect(created.oscillators).toHaveLength(1);
    expect(created.oscillators[0].stops).toEqual([0.12]);

    player.stop();
    const osc = created.oscillators[0];
    // A second stop() call is scheduled at the fade point, i.e. immediately.
    expect(osc.stops).toEqual([0.12, 0.02]);
    // Review-36: the graph stays connected so the 20 ms fade is audible; the
    // disconnect is deferred until the fade has played out (see that file).
    expect(osc.disconnected).toBe(false);
    // The stop promise settles so the sweep driver cannot hang.
    await expect(pending).resolves.toBeUndefined();
  });

  it("keeps the context usable so play after stop still makes sound", async () => {
    const { ctx, created } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });

    const first = player.play(tone);
    player.stop();
    await first;
    expect(ctx.closeCalls).toBe(0);

    const second = player.play({ ...tone, frequencyHz: 880 });
    expect(created.oscillators).toHaveLength(2);
    expect(created.oscillators[1].frequency.value).toBe(880);
    expect(ctx.closeCalls).toBe(0);
    expect(player.supported).toBe(true);
    player.stop();
    await second;
  });

  it("stop settles every in-flight tone, not just the most recent", async () => {
    const { ctx } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const a = player.play(tone);
    const b = player.play({ ...tone, frequencyHz: 660 });
    const c = player.play({ ...tone, frequencyHz: 990 });

    player.stop();
    await expect(Promise.all([a, b, c])).resolves.toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("close is terminal: it closes the context and later plays stay silent", async () => {
    const { ctx, created } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const first = player.play(tone);
    player.close();
    await first;

    expect(ctx.closeCalls).toBe(1);
    expect(player.supported).toBe(false);
    await expect(player.play(tone)).resolves.toBeUndefined();
    expect(created.oscillators).toHaveLength(1);
  });

  it("stop mid-sweep then replay still schedules the remaining sweep", async () => {
    const { ctx, created } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    const sonify = new SonificationPlayer(player);
    const tones = compileSeries([
      { x: 0, y: 0, delta: 1 },
      { x: 1, y: 1, delta: 1 },
      { x: 2, y: 4, delta: 1 },
    ]);

    void sonify.playSeries(tones);
    sonify.stop();
    expect(ctx.closeCalls).toBe(0);

    const started = await sonify.playSeries(tones);
    expect(started).toBe(3);
    expect(created.oscillators.length).toBeGreaterThanOrEqual(2);
    // The replacement sweep used the same live context.
    expect(ctx.closeCalls).toBe(0);
    sonify.stop();
  });

  it("never connects above the 0.25 peak gain ceiling regardless of tone gain", () => {
    const { ctx, created } = fakeContext();
    const player = createWebAudioPlayer({ context: ctx as never });
    void player.play({ ...tone, gain: 40 });
    const ramps = created.gains[0].gain.events.filter((e) => e.startsWith("ramp:"));
    expect(ramps[0]).toBe("ramp:0.25:0.012");
    player.close();
  });
});
