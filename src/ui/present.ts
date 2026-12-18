import {
  SpeechPlayer,
  clampSpeechSpeed,
  createBrowserSpeechAdapter,
  routeAnnouncement,
  scaledRate,
} from "../core/speech";
import type { AnnouncementMode, Register } from "../core/speech";
import { detectHapticSupport, hapticForClass, triggerHaptic } from "../core/haptic";
import type { HapticClass, VibrationNavigator } from "../core/haptic";
import { SonificationPlayer } from "../core/sonify";
import type { Tone } from "../core/sonify";
import { createWebAudioPlayer } from "./audio";
import type { TonePlayerHandle } from "./audio";

/**
 * Presentation gateway for speech, sonification and haptics. Exactly one
 * channel speaks per announcement (see core routeAnnouncement), so a live
 * region and the instrument voice never echo each other.
 */

export type PresenterOptions = {
  mode: AnnouncementMode;
  register: Register;
  /** Speed multiplier applied to every spoken line; 1 keeps register defaults. */
  speechSpeed?: number;
  haptics: boolean;
  announcer: HTMLElement;
  status: HTMLElement;
  hapticChip: HTMLElement;
  navigatorLike?: { vibrate?: unknown } | null;
  speech?: SpeechPlayer;
  tonePlayer?: TonePlayerHandle;
};

export class Presenter {
  private speech: SpeechPlayer;
  private readonly tonePlayer: TonePlayerHandle;
  private readonly sonify: SonificationPlayer;
  private readonly navigatorLike: { vibrate?: unknown } | null;
  mode: AnnouncementMode;
  register: Register;
  speechSpeed: number;
  haptics: boolean;
  vibrationSupported: boolean;
  private announceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: PresenterOptions) {
    this.mode = options.mode;
    this.register = options.register;
    this.speechSpeed = clampSpeechSpeed(options.speechSpeed);
    this.haptics = options.haptics;
    this.navigatorLike =
      options.navigatorLike !== undefined
        ? options.navigatorLike
        : typeof navigator === "undefined"
          ? null
          : navigator;
    this.vibrationSupported = detectHapticSupport(this.navigatorLike).available;
    this.speech = options.speech ?? new SpeechPlayer(createBrowserSpeechAdapter());
    this.tonePlayer = options.tonePlayer ?? createWebAudioPlayer();
    this.sonify = new SonificationPlayer(this.tonePlayer);
    this.applyLiveMode();
  }

  /** Only the active channel owns cursor announcements. */
  announce(text: string, haptic: HapticClass | null = null): void {
    const route = routeAnnouncement(this.mode, text);
    if (route.browserSpeechText) {
      this.speech.cancel();
      this.speech.enqueue({
        text: route.browserSpeechText,
        pitch: 1,
        rate: scaledRate(this.register, this.speechSpeed),
        gapAfterMs: 0,
      });
    }
    if (route.liveRegionText) {
      if (this.announceTimer !== null) clearTimeout(this.announceTimer);
      this.options.announcer.textContent = "";
      this.announceTimer = setTimeout(() => {
        this.announceTimer = null;
        this.options.announcer.textContent = route.liveRegionText ?? "";
      }, 20);
    }
    if (haptic) this.haptic(haptic);
  }

  /**
   * Silences this presenter's browser voice and drops any queued live-region
   * write. The orb voice loop calls this when it takes over the speaking
   * channel so two independent speech engines never overlap.
   */
  cancelSpeech(): void {
    this.speech.cancel();
    if (this.announceTimer !== null) {
      clearTimeout(this.announceTimer);
      this.announceTimer = null;
    }
  }

  /** Visible fallback runs even when the platform cannot vibrate. */
  haptic(cls: HapticClass): void {
    const cue = hapticForClass(cls);
    const fired = triggerHaptic(
      cls,
      this.navigatorLike as VibrationNavigator | null,
      this.haptics,
    );
    const chip = this.options.hapticChip;
    chip.textContent = `${cue.fallback.glyph} ${cue.fallback.text}${
      fired ? "" : this.vibrationSupported ? " (haptics off)" : " (visual fallback)"
    }`;
    chip.dataset.active = "true";
    window.setTimeout(() => {
      delete chip.dataset.active;
    }, 320);
  }

  setMode(mode: AnnouncementMode): void {
    this.mode = mode;
    if (mode !== "instrument") this.cancelSpeech();
    this.applyLiveMode();
  }

  setRegister(register: Register): void {
    this.register = register;
  }

  /** Applies the author's speed multiplier to every subsequent spoken line. */
  setSpeechSpeed(speed: number): void {
    this.speechSpeed = clampSpeechSpeed(speed);
  }

  setHaptics(enabled: boolean): void {
    this.haptics = enabled;
  }

  status(text: string): void {
    this.options.status.textContent = text;
  }

  play(tones: Tone[]): Promise<number> {
    return this.sonify.playSeries(tones);
  }

  async stop(): Promise<void> {
    this.sonify.stop();
  }

  private applyLiveMode(): void {
    // Exactly one live region exists. The status line is visible text only, so
    // it cannot compete with the announcer or the instrument voice.
    this.options.announcer.setAttribute(
      "aria-live",
      this.mode === "screen-reader" ? "polite" : "off",
    );
    this.options.status.setAttribute("aria-live", "off");
  }

  destroy(): void {
    this.cancelSpeech();
    void this.sonify.stop();
    this.tonePlayer.close();
  }
}
