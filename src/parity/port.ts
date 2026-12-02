// Test-only: mounts the port with the same seed, sizes and resize point as runOriginal, and records its
// canvas stream with the recorder from ../test-utils. Frame k = the k-th EffectRun.frame() (plan M0 step 2),
// so create() and mount's own canvas size writes stay out of the per-frame hashes.
import { vi } from "vitest";
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { mount } from "../mount";
import type { MountOptions } from "../mount";
import { installRecorder, mulberry32 } from "../test-utils";
import type { ParityRunOptions } from "./original";

interface PortRecording {
  hashes: string[];
  literal: Map<number, string[]>;
}

function recordPort(
  effect: Effect,
  options: MountOptions,
  run: ParityRunOptions,
  literalFrames: readonly number[],
): PortRecording {
  const { seed, frames, resizeAt, resizeTo } = run;
  if (resizeAt !== undefined && (resizeAt < 2 || !resizeTo)) {
    throw new Error("runPort: resizeAt must be >= 2 and come with resizeTo");
  }
  let box = { width: run.width, height: run.height };
  const resizeCallbacks: ResizeObserverCallback[] = [];
  const proto = HTMLCanvasElement.prototype;

  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  let recording: ReturnType<typeof installRecorder> | undefined;
  try {
    Object.defineProperty(proto, "clientWidth", { configurable: true, get: () => box.width });
    Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => box.height });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: ResizeObserverCallback) {
          resizeCallbacks.push(cb);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    const rec = installRecorder({ literalFrames });
    recording = rec;
    const framed: Effect = {
      name: effect.name,
      create(env: EffectEnv): EffectRun {
        const inner = effect.create(env);
        return {
          frame(): void {
            rec.beginFrame();
            try {
              inner.frame();
            } finally {
              rec.endFrame();
            }
          },
          resize: (width, height) => inner.resize(width, height),
          destroy: () => inner.destroy(),
        };
      },
    };

    const canvas = document.createElement("canvas");
    const handle = mount(canvas, { ...options, effect: framed, random: mulberry32(seed) });
    try {
      let ticks = 0;
      let resized = false;
      let hooked = 1;
      while (rec.frame < frames) {
        if (!resized && resizeAt !== undefined && resizeTo && rec.frame === resizeAt - 1) {
          resized = true;
          box = { ...resizeTo };
          for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
        }
        if (run.beforeFrame && rec.frame + 1 > hooked) {
          hooked = rec.frame + 1;
          run.beforeFrame(hooked, canvas);
        }
        vi.advanceTimersToNextFrame();
        if (++ticks > frames + 10) throw new Error(`runPort: ${rec.frame} of ${frames} frames after ${ticks} ticks`);
      }
      const main = rec.recorderFor(canvas);
      return { hashes: main.frameHashes.slice(), literal: main.literal };
    } finally {
      handle.destroy();
    }
  } finally {
    recording?.restore();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(proto, "clientWidth");
    Reflect.deleteProperty(proto, "clientHeight");
    vi.useRealTimers();
  }
}

/** Mounts `effect` with `options` and returns one hash per frame, comparable with `runOriginal`'s. */
export function runPort(effect: Effect, options: MountOptions, run: ParityRunOptions): string[] {
  return recordPort(effect, options, run, []).hashes;
}

/** Re-runs the port and returns frame `frame`'s literal entries (to print a divergence). */
export function portFrameLog(effect: Effect, options: MountOptions, run: ParityRunOptions, frame: number): string[] {
  return recordPort(effect, options, run, [frame]).literal.get(frame) ?? [];
}
