// @vitest-environment jsdom
// The default path (`mount(canvas)` + a seeded `random`) must draw exactly what the published 0.1.1 draws (plan AC2).
// Both run here, in the same environment: an absolute snapshot is platform-dependent, because V8's Math.sin/cos can
// differ in the last bit between CPU architectures (green on macOS arm64, red on Linux x64 CI).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount as mount011 } from "nebula-particles-0.1.1";
import { mount } from "./mount";
import { EMPTY_FRAME, firstDivergence, installRecorder, mulberry32 } from "./test-utils";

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

interface Run {
  /** sha256 over the whole stream: context calls, canvas width/height, style.cssText. */
  stream: string;
  frameHashes: string[];
}

type Mount = (canvas: HTMLCanvasElement, options: { random: () => number }) => { destroy(): void };

function record(mountFn: Mount, seed: number, width: number, height: number): Run {
  box = { width, height };
  const recording = installRecorder();
  try {
    const canvas = document.createElement("canvas");
    const handle = mountFn(canvas, { random: mulberry32(seed) });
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
    return { stream: rec.streamHash(), frameHashes: [...rec.frameHashes] };
  } finally {
    recording.restore();
    resizeCallbacks.length = 0;
  }
}

describe("thick default path draws what the published 0.1.1 draws", () => {
  for (const [width, height] of [
    [800, 600],
    [390, 844],
  ] as const) {
    for (const seed of [1, 2, 3]) {
      it(`seed ${seed} at ${width}x${height}, resized to 640x480 at frame ${RESIZE_AT}`, () => {
        const published = record(mount011, seed, width, height);
        const current = record(mount, seed, width, height);
        expect(firstDivergence(current.frameHashes, published.frameHashes)).toBe(-1);
        expect(current.stream).toBe(published.stream);
      });
    }
  }

  it("is reproducible: the same seed gives the same stream, another seed another", () => {
    const a = record(mount, 1, 800, 600).stream;
    expect(record(mount, 1, 800, 600).stream).toBe(a);
    expect(record(mount, 2, 800, 600).stream).not.toBe(a);
  });

  it("detects a difference: 0.1.1 with another option draws another stream", () => {
    const published = record(mount011, 1, 800, 600);
    box = { width: 800, height: 600 };
    const current = record((canvas, options) => mount(canvas, { ...options, radius: 9 }), 1, 800, 600);
    expect(firstDivergence(current.frameHashes, published.frameHashes)).toBe(0);
  });
});
