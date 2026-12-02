// Test-only: runs the real particles-bg 2.5.5 (React 19, jsdom, fake timers) and records its canvas
// stream with the recorder from ../test-utils. This is the parity oracle (plan D15).
import { render } from "@testing-library/react";
import type { ComponentType } from "react";
import ParticlesBg from "particles-bg";
import Proton from "proton-engine";
import RAFManager from "raf-manager";
import { vi } from "vitest";
import { installRecorder, mulberry32 } from "../test-utils";

const Original = ParticlesBg as unknown as ComponentType<Record<string, unknown>>; // particles-bg 2.4-era typings are narrower than the runtime

/** One parity run: the same arguments drive the original and (from M2) the port. */
export interface ParityRunOptions {
  /** mulberry32 seed; the run's only randomness source. */
  seed: number;
  /** Number of `proton.update()` calls (frames) to record. */
  frames: number;
  /** CSS box of the canvas. */
  width: number;
  height: number;
  /** Resize between frame `resizeAt - 1` and frame `resizeAt` (1-based, >= 2). */
  resizeAt?: number;
  resizeTo?: { width: number; height: number };
  /**
   * Called once before each frame k >= 2 (after a resize due at k), with the run's canvas, to dispatch input
   * events between frames. Neither side has its listeners before frame 1.
   */
  beforeFrame?: (frame: number, canvas: HTMLCanvasElement) => void;
}

interface OriginalRecording {
  hashes: string[];
  literal: Map<number, string[]>;
}

function recordOriginal(
  props: Record<string, unknown>,
  options: ParityRunOptions,
  literalFrames: readonly number[],
): OriginalRecording {
  const { seed, frames, resizeAt, resizeTo } = options;
  if (resizeAt !== undefined && (resizeAt < 2 || !resizeTo)) {
    throw new Error("runOriginal: resizeAt must be >= 2 and come with resizeTo");
  }
  let width = options.width;
  let height = options.height;

  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  const proto = HTMLCanvasElement.prototype;
  const update = Proton.prototype.update;
  let randomSpy: { mockRestore(): void } | undefined;
  let recording: ReturnType<typeof installRecorder> | undefined;
  try {
    randomSpy = vi.spyOn(Math, "random").mockImplementation(mulberry32(seed));
    // jsdom has no layout: give every canvas the CSS box of this run.
    Object.defineProperty(proto, "clientWidth", { configurable: true, get: () => width });
    Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => height });
    const rec = installRecorder({ literalFrames });
    recording = rec;
    // Frame k = the context calls made during the k-th Proton.prototype.update (plan M0 step 2).
    Proton.prototype.update = function (this: InstanceType<typeof Proton>): void {
      rec.beginFrame();
      try {
        update.call(this);
      } finally {
        rec.endFrame();
      }
    };

    const { container, unmount } = render(<Original {...props} />);
    try {
      // Canvas waits 100 ms (index.es.js:131-135), then onCanvasInited adds the loop to RAFManager,
      // whose start() ticks synchronously: exactly one update has run.
      vi.advanceTimersByTime(100);
      if (rec.frame !== 1) throw new Error(`runOriginal: expected 1 update after init, got ${rec.frame}`);
      const canvas = container.querySelector("canvas");
      if (!canvas) throw new Error("runOriginal: no canvas rendered");

      let ticks = 0;
      let resized = false;
      let hooked = 1;
      while (rec.frame < frames) {
        if (!resized && resizeAt !== undefined && resizeTo && rec.frame === resizeAt - 1) {
          resized = true;
          width = resizeTo.width;
          height = resizeTo.height;
          window.dispatchEvent(new Event("resize"));
        }
        if (options.beforeFrame && rec.frame + 1 > hooked) {
          hooked = rec.frame + 1;
          options.beforeFrame(hooked, canvas);
        }
        vi.advanceTimersToNextFrame();
        if (++ticks > 2 * frames + 10) {
          throw new Error(`runOriginal: ${rec.frame} of ${frames} updates after ${ticks} animation frames`);
        }
      }
      if (rec.frame !== frames) throw new Error(`runOriginal: recorded ${rec.frame} updates, wanted ${frames}`);

      const main = rec.recorderFor(canvas);
      return { hashes: main.frameHashes.slice(), literal: main.literal };
    } finally {
      // Isolation: Tadpole never removes its anonymous RAFManager callback (index.es.js:1407) and
      // RAFManager.stop() keeps `animations`, so a later run would record nothing without this.
      unmount(); RAFManager.stop(); RAFManager.animations.length = 0;
    }
  } finally {
    Proton.prototype.update = update;
    recording?.restore();
    Reflect.deleteProperty(proto, "clientWidth");
    Reflect.deleteProperty(proto, "clientHeight");
    randomSpy?.mockRestore();
    vi.useRealTimers();
  }
}

/** Renders the real `<ParticlesBg {...props} />` and returns one hash per recorded frame. */
export function runOriginal(props: Record<string, unknown>, options: ParityRunOptions): string[] {
  return recordOriginal(props, options, []).hashes;
}

/** Re-runs the original and returns frame `frame`'s literal entries (to print a divergence). */
export function originalFrameLog(props: Record<string, unknown>, options: ParityRunOptions, frame: number): string[] {
  return recordOriginal(props, options, [frame]).literal.get(frame) ?? [];
}
