import { describe, expect, it } from "vitest";
import { createState, draw, drawnRadius, particleCount, resize, step } from "./engine";
import type { NebulaOptions } from "./engine";

const DT = 0.0167;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** No forces, no damping, no drift: a particle just moves in a straight line. */
const INERT: NebulaOptions = {
  count: 1,
  attraction: { force: 0 },
  repulsion: { force: 0 },
  drift: { x: 0, y: 0 },
  damping: 0,
};

describe("particleCount", () => {
  it("is 150 at 1280x900 and above, scaled by area below, never under 30", () => {
    expect(particleCount(1280, 900)).toBe(150);
    expect(particleCount(3840, 2160)).toBe(150);
    expect(particleCount(390, 844)).toBe(Math.round((150 * 390 * 844) / (1280 * 900)));
    expect(particleCount(390, 844)).toBe(43);
    expect(particleCount(100, 100)).toBe(30);
  });

  it("is the default count of createState, and `count` overrides it", () => {
    expect(createState(390, 844, {}, mulberry32(1)).particles).toHaveLength(43);
    expect(createState(390, 844, { count: 7 }, mulberry32(1)).particles).toHaveLength(7);
  });
});

describe("createState", () => {
  it("spawns every particle within 100 px of the canvas center, at 10-50 px/s, with begin in [1, 120]", () => {
    const state = createState(1000, 600, { count: 400 }, mulberry32(7));
    for (const p of state.particles) {
      expect(Math.hypot(p.x - 500, p.y - 300)).toBeLessThanOrEqual(100);
      const speed = Math.hypot(p.vx, p.vy);
      expect(speed).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(speed).toBeLessThanOrEqual(50 + 1e-9);
      expect(p.begin).toBeGreaterThanOrEqual(1);
      expect(p.begin).toBeLessThanOrEqual(120);
    }
    expect(state.attractionTarget).toEqual({ x: 500, y: 300 });
    expect(state.repulsionTarget).toEqual({ x: 500, y: 200 });
  });
});

describe("step", () => {
  it("integrates as Proton does: v += a*dt, p += v_old*dt, then v *= 1 - damping", () => {
    const state = createState(1000, 1000, { ...INERT, damping: 0.008 }, mulberry32(1));
    const p = state.particles[0]!;
    Object.assign(p, { x: 500, y: 500, vx: 100, vy: -40 });
    step(state, mulberry32(2));
    expect(p.x).toBeCloseTo(500 + 100 * DT, 10);
    expect(p.y).toBeCloseTo(500 - 40 * DT, 10);
    expect(p.vx).toBeCloseTo(100 * 0.992, 10);
    expect(p.vy).toBeCloseTo(-40 * 0.992, 10);
  });

  it("attracts with force 300 * (1 - d^2/r^2) toward the target, and ignores particles outside the radius", () => {
    const state = createState(1000, 1000, { ...INERT, attraction: { force: 3, radius: 200 } }, mulberry32(1));
    const p = state.particles[0]!;
    state.attractionTarget = { x: 600, y: 500 };
    Object.assign(p, { x: 500, y: 500, vx: 0, vy: 0 });
    step(state, mulberry32(2));
    // d = 100, r = 200: 300 * (1 - 0.25) = 225 px/s^2 along +x, for one dt.
    expect(p.vx).toBeCloseTo(225 * DT, 10);
    expect(p.vy).toBeCloseTo(0, 10);

    state.attractionTarget = { x: 800, y: 500 }; // 300 away, outside the 200 radius
    Object.assign(p, { x: 500, y: 500, vx: 0, vy: 0 });
    step(state, mulberry32(2));
    expect(p.vx).toBe(0);
  });

  it("repels with the same law, away from the target", () => {
    const state = createState(1000, 1000, { ...INERT, repulsion: { force: 3, radius: 300 } }, mulberry32(1));
    const p = state.particles[0]!;
    state.repulsionTarget = { x: 500, y: 600 };
    Object.assign(p, { x: 500, y: 500, vx: 0, vy: 0 });
    step(state, mulberry32(2));
    // d = 100, r = 300: 300 * (1 - 1/9) = 266.67 px/s^2 along -y.
    expect(p.vy).toBeCloseTo(-(300 * (1 - 1 / 9)) * DT, 10);
    expect(p.vx).toBeCloseTo(0, 10);
  });

  it("applies the drift impulse once every 9 frames (0.0167 accumulates past 0.15 on the 9th)", () => {
    const state = createState(
      100000,
      100000,
      { ...INERT, drift: { x: 20, y: 15, delay: 0.15 } },
      mulberry32(1),
    );
    const p = state.particles[0]!;
    Object.assign(p, { x: 50000, y: 50000, vx: 0, vy: 0 });
    const rand = mulberry32(3);
    const kicked: number[] = [];
    for (let frame = 1; frame <= 27; frame++) {
      const before = p.vx;
      step(state, rand);
      if (p.vx !== before) kicked.push(frame);
    }
    expect(kicked).toEqual([9, 18, 27]);
  });

  it("bounds each drift impulse to +-2000 on x and +-1500 on y (before dt)", () => {
    const state = createState(100000, 100000, { ...INERT, drift: { x: 20, y: 15, delay: 0.01 } }, mulberry32(1));
    const p = state.particles[0]!;
    const rand = mulberry32(11);
    for (let i = 0; i < 500; i++) {
      Object.assign(p, { x: 50000, y: 50000, vx: 0, vy: 0 });
      step(state, rand);
      expect(Math.abs(p.vx)).toBeLessThanOrEqual(2000 * DT);
      expect(Math.abs(p.vy)).toBeLessThanOrEqual(1500 * DT);
    }
  });

  it("wraps on all four edges, using the radius as margin, only while moving outward", () => {
    const w = 400;
    const h = 300;
    const cases: Array<{ start: [number, number]; v: [number, number]; expected: [number, number] }> = [
      { start: [-9, 150], v: [-5, 0], expected: [w + 8, 150] }, // left -> right
      { start: [w + 9, 150], v: [5, 0], expected: [-8, 150] }, // right -> left
      { start: [200, -9], v: [0, -5], expected: [200, h + 8] }, // top -> bottom
      { start: [200, h + 9], v: [0, 5], expected: [200, -8] }, // bottom -> top
    ];
    for (const { start, v, expected } of cases) {
      const state = createState(w, h, INERT, mulberry32(1));
      const p = state.particles[0]!;
      Object.assign(p, { x: start[0], y: start[1], vx: v[0], vy: v[1] });
      step(state, mulberry32(2));
      expect(p.x).toBeCloseTo(expected[0] + v[0] * DT, 10);
      expect(p.y).toBeCloseTo(expected[1] + v[1] * DT, 10);
    }

    // Outside but moving back in: left alone.
    const state = createState(w, h, INERT, mulberry32(1));
    const p = state.particles[0]!;
    Object.assign(p, { x: -9, y: 150, vx: 5, vy: 0 });
    step(state, mulberry32(2));
    expect(p.x).toBeCloseTo(-9 + 5 * DT, 10);

    // Inside the margin: left alone.
    Object.assign(p, { x: -7, y: 150, vx: -5, vy: 0 });
    step(state, mulberry32(2));
    expect(p.x).toBeCloseTo(-7 - 5 * DT, 10);
  });

  it("follows resize: the wrap zone uses the new size", () => {
    const state = createState(400, 300, INERT, mulberry32(1));
    resize(state, 800, 600);
    const p = state.particles[0]!;
    Object.assign(p, { x: -9, y: 150, vx: -5, vy: 0 });
    step(state, mulberry32(2));
    expect(p.x).toBeCloseTo(800 + 8 - 5 * DT, 10);
  });

  it("adds exactly 1 to the shared hue per step", () => {
    const state = createState(400, 300, {}, mulberry32(1));
    const rand = mulberry32(2);
    expect(state.hue).toBe(0);
    for (let i = 1; i <= 5; i++) {
      step(state, rand);
      expect(state.hue).toBe(i);
    }
  });

  it("keeps the drawn radius within [4, 8] over time", () => {
    const state = createState(400, 300, { count: 60 }, mulberry32(5));
    const rand = mulberry32(6);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 700; i++) {
      step(state, rand);
      for (const p of state.particles) {
        const r = drawnRadius(state, p);
        min = Math.min(min, r);
        max = Math.max(max, r);
      }
    }
    expect(min).toBeGreaterThanOrEqual(4 - 1e-9);
    expect(max).toBeLessThanOrEqual(8 + 1e-9);
    expect(max - min).toBeGreaterThan(3); // it actually oscillates across (nearly) the whole range
  });

  it("is deterministic: the same seed gives an identical state after 300 steps", () => {
    const run = (seed: number): unknown => {
      const rand = mulberry32(seed);
      const state = createState(800, 500, {}, rand);
      for (let i = 0; i < 300; i++) step(state, rand);
      return state;
    };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });

  it("retargets after the steps at frame 0 and frame 200, and in between never", () => {
    const state = createState(800, 500, {}, mulberry32(1));
    const rand = mulberry32(9);
    const initial = {
      attraction: { ...state.attractionTarget },
      repulsion: { ...state.repulsionTarget },
    };
    const snapshot = (): string => JSON.stringify([state.attractionTarget, state.repulsionTarget]);

    step(state, rand); // frame 0
    expect(state.attractionTarget).not.toEqual(initial.attraction);
    expect(state.repulsionTarget).not.toEqual(initial.repulsion);
    const first = snapshot();

    for (let frame = 1; frame < 200; frame++) {
      step(state, rand);
      expect(snapshot()).toBe(first);
    }
    step(state, rand); // frame 200
    expect(snapshot()).not.toBe(first);
    const second = snapshot();
    for (let frame = 201; frame < 400; frame++) step(state, rand);
    expect(snapshot()).toBe(second);
    step(state, rand); // frame 400
    expect(snapshot()).not.toBe(second);

    for (const t of [state.attractionTarget, state.repulsionTarget]) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x).toBeLessThan(800);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThan(500);
    }
  });
});

describe("draw", () => {
  it("paints the black trail veil first, never a canvas color, then one hsla circle per particle", () => {
    const calls: Array<[string, unknown?]> = [];
    const ctx = {
      set fillStyle(value: string) {
        calls.push(["fillStyle", value]);
      },
      fillRect: (...a: number[]) => calls.push(["fillRect", a]),
      beginPath: () => calls.push(["beginPath"]),
      arc: (...a: unknown[]) => calls.push(["arc", a]),
      closePath: () => calls.push(["closePath"]),
      fill: () => calls.push(["fill"]),
    } as unknown as CanvasRenderingContext2D;

    const state = createState(400, 300, { count: 3 }, mulberry32(1));
    step(state, mulberry32(2));
    draw(ctx, state);

    expect(calls[0]).toEqual(["fillStyle", "rgba(0, 0, 0, 0.02)"]);
    expect(calls[1]).toEqual(["fillRect", [0, 0, 400, 300]]);
    expect(calls.filter(([name]) => name === "arc")).toHaveLength(3);
    const styles = calls.filter(([name]) => name === "fillStyle").slice(1).map(([, v]) => v as string);
    // Last particle first, as Proton updates (and the original draws) them.
    expect(styles).toEqual(
      [...state.particles]
        .reverse()
        .map((p) => `hsla(${(p.begin + 1) % 360},80%,50%,0.75)`),
    );
  });
});
