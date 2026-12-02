// Test-only: mounts the port with the same seed, sizes and resize point as runOriginal, and records its
// canvas stream with the recorder from ../test-utils. Frame k = the k-th EffectRun.frame() (plan M0 step 2),
// so create() and mount's own canvas size writes stay out of the per-frame hashes.
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { mount } from "../mount";
import type { MountOptions } from "../mount";
import { installRecorder, mulberry32 } from "../test-utils";
import type { Recording } from "../test-utils";
import type { ParityRunOptions } from "./original";

interface PortRecording {
  hashes: string[];
  literal: Map<number, string[]>;
}

/** What a run starts: the canvas it draws on, whether it marks its own frames, and how to stop it. */
interface Started {
  canvas: HTMLCanvasElement;
  /** True when every `EffectRun.frame()` is marked; otherwise each animation frame is one frame. */
  framed: boolean;
  stop(): void;
}

/** Mounts `effect` with frames marked around each `EffectRun.frame()` (plan M0 step 2). */
function mountEffect(effect: Effect, options: MountOptions): (rec: Recording, random: () => number) => Started {
  return (rec, random) => {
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
    const handle = mount(canvas, { ...options, effect: framed, random });
    return { canvas, framed: true, stop: () => handle.destroy() };
  };
}

/**
 * Renders a component whose effect is chosen inside it. Each animation frame is one frame; the first also
 * runs `create()`, which draws nothing (the M0 frame rule), so the hashes equal the per-`frame()` ones.
 */
function renderElement(element: (random: () => number) => ReactElement): (rec: Recording, random: () => number) => Started {
  return (_rec, random) => {
    const { container, unmount } = render(element(random));
    const canvas = container.querySelector("canvas");
    if (!canvas) throw new Error("runPortElement: no canvas rendered");
    return { canvas, framed: false, stop: unmount };
  };
}

function recordPort(
  start: (rec: Recording, random: () => number) => Started,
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
    const { canvas, framed, stop } = start(rec, mulberry32(seed));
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
        if (framed) vi.advanceTimersToNextFrame();
        else {
          rec.beginFrame();
          try {
            vi.advanceTimersToNextFrame();
          } finally {
            rec.endFrame();
          }
        }
        if (++ticks > frames + 10) throw new Error(`runPort: ${rec.frame} of ${frames} frames after ${ticks} ticks`);
      }
      const main = rec.recorderFor(canvas);
      return { hashes: main.frameHashes.slice(), literal: main.literal };
    } finally {
      stop();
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
  return recordPort(mountEffect(effect, options), run, []).hashes;
}

/** Renders `element(random)` (e.g. `<ParticlesBg type="random" random={random} />`) and hashes each frame. */
export function runPortElement(element: (random: () => number) => ReactElement, run: ParityRunOptions): string[] {
  return recordPort(renderElement(element), run, []).hashes;
}

/** Re-renders `element` and returns frame `frame`'s literal entries. */
export function portElementFrameLog(
  element: (random: () => number) => ReactElement,
  run: ParityRunOptions,
  frame: number,
): string[] {
  return recordPort(renderElement(element), run, [frame]).literal.get(frame) ?? [];
}

/** Re-runs the port and returns frame `frame`'s literal entries (to print a divergence). */
export function portFrameLog(effect: Effect, options: MountOptions, run: ParityRunOptions, frame: number): string[] {
  return recordPort(mountEffect(effect, options), run, [frame]).literal.get(frame) ?? [];
}
