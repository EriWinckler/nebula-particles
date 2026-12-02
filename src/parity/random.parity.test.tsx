// @vitest-environment jsdom
// <ParticlesBg type="random"> against the real particles-bg 2.5.5 (plan M6): the same pick for seeds 1..50,
// and the same stream, frame by frame, for three seeds whose pick is not thick (thick is per-frame exact
// only, D6).
import { cleanup, render } from "@testing-library/react";
import ParticlesBgOriginal from "particles-bg";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Effect, EffectName } from "../effect";
import { ball, circle, cobweb, color, fountain, lines, polygon, square, tadpole, thick } from "../index";
import { ParticlesBg } from "../react";
import { EMPTY_FRAME, firstDivergence, mulberry32 } from "../test-utils";
import { originalFrameLog, runOriginal } from "./original";
import type { ParityRunOptions } from "./original";
import { portElementFrameLog, runPortElement } from "./port";

/** The original class, instantiated without rendering; its typings omit `getBgParticles` (see B-08). */
const OriginalClass = ParticlesBgOriginal as unknown as new (props: Record<string, unknown>) => {
  getBgParticles(): { type: { name: string } };
};

/** The effect the original's `render` picks under seed `seed` (one `Math.random()`, index.es.js:99). */
function originalPick(seed: number): string {
  const spy = vi.spyOn(Math, "random").mockImplementation(mulberry32(seed));
  try {
    const instance = new OriginalClass({ type: "random" });
    const name = instance.getBgParticles().type.name.toLowerCase();
    expect(spy).toHaveBeenCalledTimes(1);
    return name;
  } finally {
    spy.mockRestore();
  }
}

const POOL: readonly Effect[] = [color, ball, lines, thick, circle, cobweb, polygon, square, tadpole, fountain];

/** The effect the port's `<ParticlesBg type="random">` mounts under seed `seed`, and how many draws it took. */
function portPick(seed: number): { name: EffectName; draws: number } {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
  const created: EffectName[] = [];
  for (const effect of POOL) {
    vi.spyOn(effect, "create").mockImplementation(() => {
      created.push(effect.name);
      return { frame() {}, resize() {}, destroy() {} };
    });
  }
  const source = mulberry32(seed);
  let draws = 0;
  const random = (): number => {
    draws++;
    return source();
  };
  try {
    const { rerender, unmount } = render(<ParticlesBg type="random" random={random} />);
    vi.advanceTimersToNextFrame();
    rerender(<ParticlesBg type="random" random={random} />);
    vi.advanceTimersToNextFrame();
    unmount();
    expect(created).toHaveLength(1);
    return { name: created[0]!, draws };
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientWidth");
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientHeight");
  }
}

/** Three seeds whose pick is not thick, measured: square also covers a pre-emitting create(). */
const STREAM_SEEDS: ReadonlyArray<readonly [number, EffectName]> = [
  [1, "circle"],
  [2, "square"],
  [3, "polygon"],
];

afterEach(() => {
  cleanup();
});

describe("ParticlesBg type=random", () => {
  it("picks the original's effect for seeds 1..50, with one draw per mount (none on a re-render)", () => {
    const picks: Record<string, number> = {};
    for (let seed = 1; seed <= 50; seed++) {
      const port = portPick(seed);
      expect(port.name, `seed ${seed}`).toBe(originalPick(seed));
      expect(port.draws, `seed ${seed}`).toBe(1);
      picks[port.name] = (picks[port.name] ?? 0) + 1;
    }
    // Measured: 9 of the 10 effects (cobweb's 2.6% weight is missed), thick 8 times.
    expect(Object.keys(picks).length).toBe(9);
  });

  for (const [seed, pick] of STREAM_SEEDS) {
    it(`draws the original's stream for seed ${seed}, which picks ${pick} (600 frames, 800x600)`, () => {
      const run: ParityRunOptions = { seed, frames: 600, width: 800, height: 600 };
      const element = (random: () => number) => <ParticlesBg type="random" random={random} />;
      expect(originalPick(seed)).toBe(pick);
      const original = runOriginal({ type: "random" }, run);
      const port = runPortElement(element, run);
      const at = firstDivergence(original, port);
      if (at >= 0) {
        const frame = at + 1;
        expect(portElementFrameLog(element, run, frame)).toEqual(originalFrameLog({ type: "random" }, run, frame));
      }
      expect(port).toHaveLength(600);
      expect(port.filter((h) => h !== EMPTY_FRAME).length).toBeGreaterThan(300);
    });
  }
});
