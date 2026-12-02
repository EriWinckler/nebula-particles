// @vitest-environment jsdom
// Golden streams of 0.1.1's default path (`mount(canvas)` + a seeded `random`), recorded before any
// mount.ts change: later milestones must leave these snapshots untouched (plan AC2).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "./mount";
import { EMPTY_FRAME, installRecorder, mulberry32 } from "./test-utils";

const FRAMES = 300;
/** Resize between frame RESIZE_AT - 1 and RESIZE_AT, as runOriginal does. */
const RESIZE_AT = 150;
const RESIZE_TO = { width: 640, height: 480 };

let box = { width: 0, height: 0 };
const resizeCallbacks: ResizeObserverCallback[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => box.width });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => box.height });
  resizeCallbacks.length = 0;
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: false, media: query })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor(cb: ResizeObserverCallback) {
        resizeCallbacks.push(cb);
      }
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientWidth");
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientHeight");
});

interface Golden {
  /** sha256 over the whole stream: context calls, canvas width/height, style.cssText. */
  stream: string;
  /** The literal entries of frames 1 and 2 (only for the runs that keep them). */
  frames?: string[][];
}

function record(seed: number, width: number, height: number, literal: boolean): Golden {
  box = { width, height };
  const recording = installRecorder({ literalFrames: literal ? [1, 2] : [] });
  try {
    const canvas = document.createElement("canvas");
    const handle = mount(canvas, { random: mulberry32(seed) });
    for (let k = 1; k <= FRAMES; k++) {
      if (k === RESIZE_AT) {
        box = { ...RESIZE_TO };
        for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
        expect(canvas.width).toBe(RESIZE_TO.width);
        expect(canvas.height).toBe(RESIZE_TO.height);
      }
      recording.beginFrame();
      vi.advanceTimersToNextFrame();
      recording.endFrame();
    }
    handle.destroy();
    expect(vi.getTimerCount()).toBe(0);

    const rec = recording.recorderFor(canvas);
    expect(rec.frameHashes).toHaveLength(FRAMES);
    expect(rec.frameHashes).not.toContain(EMPTY_FRAME);
    const golden: Golden = { stream: rec.streamHash() };
    if (literal) golden.frames = [rec.literal.get(1)!, rec.literal.get(2)!];
    return golden;
  } finally {
    recording.restore();
  }
}

describe("thick golden stream (0.1.1 default path)", () => {
  for (const [width, height] of [
    [800, 600],
    [390, 844],
  ] as const) {
    for (const seed of [1, 2, 3]) {
      // Frames 1-2 are kept literally for seed 1 only: all six runs literally would pass the 100 kB snapshot cap.
      const literal = seed === 1;
      it(`seed ${seed} at ${width}x${height}, resized to 640x480 at frame ${RESIZE_AT}`, () => {
        expect(record(seed, width, height, literal)).toMatchSnapshot();
      });
    }
  }

  it("is reproducible: the same seed gives the same stream, another seed another", () => {
    const a = record(1, 800, 600, false).stream;
    expect(record(1, 800, 600, false).stream).toBe(a);
    expect(record(2, 800, 600, false).stream).not.toBe(a);
  });
});
