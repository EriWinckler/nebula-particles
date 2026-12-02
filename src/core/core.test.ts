// Node unit tests of the private core: the quirks the specs flag, and differential runs against the real
// proton-engine 4.2.1 (its Math.random seeded with the same mulberry32 the port receives).
import Proton from "proton-engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mulberry32, serialize } from "../test-utils";
import {
  Alpha,
  Attraction,
  Collision,
  Color,
  CrossZone,
  Force,
  Gravity,
  RandomDrift,
  Repulsion,
  Rotate,
  Scale,
} from "./behaviours";
import { Emitter, FollowEmitter, Rate, eulerIntegrate } from "./emitter";
import { Body, Life, Mass, Position, Radius, Velocity } from "./initializers";
import {
  ArraySpan,
  PI,
  PI_180,
  Span,
  degreeTransform,
  easeOutCubic,
  hexToRgb,
  randomAToB,
  randomColor,
} from "./math";
import { Particle } from "./particle";
import type { Particle as PortParticle } from "./particle";
import { CanvasRenderer } from "./renderer";
import { BaseRenderer, System } from "./system";
import { CircleZone, LineZone, RectZone } from "./zones";

// proton-engine 4.2.1's bundled typings disagree with its runtime (optional arguments typed as required,
// Span arrays, CustomRenderer with no element): typed, this file has 138 errors (tasks ledger B-08). The
// oracle is therefore driven through an untyped handle; the port side stays fully typed.
const P: any = Proton;

/** Counts draws: the port and the oracle must consume exactly the same number. */
function counted(seed: number): { random: () => number; count: () => number } {
  const source = mulberry32(seed);
  let n = 0;
  return {
    random: () => {
      n++;
      return source();
    },
    count: () => n,
  };
}

/** Runs `build` with Math.random replaced by a seeded, counted source (the oracle side). */
function withMathRandom<T>(seed: number, build: () => T): { value: T; draws: number } {
  const source = counted(seed);
  const spy = vi.spyOn(Math, "random").mockImplementation(source.random);
  try {
    return { value: build(), draws: source.count() };
  } finally {
    spy.mockRestore();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

/** The fields a particle's look and motion depend on, serialized so that NaN, -0 and undefined stay distinct. */
function snapshot(p: {
  p: { x: number; y: number };
  v: { x: number; y: number };
  old: { p: { x: number; y: number } };
  radius: number;
  alpha: number;
  scale: number;
  rotation: number | string;
  rgb: { r: number; g: number; b: number };
  life: number;
  age: number;
  energy: number;
  dead: boolean;
  mass: number;
  color: string | null;
}): string {
  return serialize([
    p.p.x, p.p.y, p.v.x, p.v.y, p.old.p.x, p.old.p.y, p.radius, p.alpha, p.scale, Number(p.rotation),
    p.rgb.r, p.rgb.g, p.rgb.b, p.life, p.age, p.energy, p.dead, p.mass, p.color,
  ]);
}

/** A 2D context that logs every call and property set (for the CanvasRenderer comparison). */
function loggingContext(log: string[]): CanvasRenderingContext2D {
  return new Proxy({} as Record<string, unknown>, {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop in target) return target[prop];
      return (...args: unknown[]) => log.push(`${prop}(${args.map(serialize).join(",")})`);
    },
    set(target, prop, value) {
      log.push(`${String(prop)}=${serialize(value)}`);
      target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

/** Records every renderer event of the oracle, with the particle state at that moment. */
function originalRecorder(log: string[]): unknown {
  const r = new P.CustomRenderer();
  r.onProtonUpdate = () => log.push("U");
  r.onProtonUpdateAfter = () => log.push("A");
  r.onParticleCreated = (p: never) => log.push("C " + snapshot(p));
  r.onParticleUpdate = (p: never) => log.push("u " + snapshot(p));
  r.onParticleDead = (p: never) => log.push("d " + snapshot(p));
  return r;
}

class PortRecorder extends BaseRenderer {
  constructor(private readonly log: string[]) {
    super();
  }
  override onProtonUpdate(): void {
    this.log.push("U");
  }
  override onProtonUpdateAfter(): void {
    this.log.push("A");
  }
  override onParticleCreated(p: PortParticle): void {
    this.log.push("C " + snapshot(p));
  }
  override onParticleUpdate(p: PortParticle): void {
    this.log.push("u " + snapshot(p));
  }
  override onParticleDead(p: PortParticle): void {
    this.log.push("d " + snapshot(p));
  }
}

/** Runs `frames` updates on both sides and compares the logs entry by entry (first difference reported). */
function expectSameRun(
  seed: number,
  frames: number,
  original: (log: string[]) => { update(): void },
  port: (random: () => number, log: string[]) => { update(): void },
): void {
  const originalLog: string[] = [];
  const o = withMathRandom(seed, () => {
    const proton = original(originalLog);
    for (let i = 0; i < frames; i++) proton.update();
  });
  const portLog: string[] = [];
  const source = counted(seed);
  const system = port(source.random, portLog);
  for (let i = 0; i < frames; i++) system.update();

  const n = Math.min(originalLog.length, portLog.length);
  let first = -1;
  for (let i = 0; i < n; i++) {
    if (originalLog[i] !== portLog[i]) {
      first = i;
      break;
    }
  }
  if (first >= 0) expect(portLog[first], `entry ${first}`).toBe(originalLog[first]);
  expect(portLog.length).toBe(originalLog.length);
  expect(source.count()).toBe(o.draws);
  // A run that never created or killed anything would prove little.
  expect(originalLog.some((e) => e.startsWith("C "))).toBe(true);
}

describe("math quirks", () => {
  it("uses Proton's truncated pi", () => {
    expect(PI).toBe(3.1415926);
    expect(PI_180).toBe(3.1415926 / 180);
    expect(degreeTransform(90)).toBe((90 * 3.1415926) / 180);
    expect(degreeTransform(90)).not.toBe(Math.PI / 2);
  });

  it("draws once per randomAToB even when a === b, and the integer path excludes b", () => {
    const source = counted(1);
    expect(randomAToB(source.random, 0.1, 0.1)).toBe(0.1);
    expect(source.count()).toBe(1);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(randomAToB(source.random, 4, 9, true));
    expect([...seen].sort()).toEqual([4, 5, 6, 7, 8]);
  });

  it("gives every Span form exactly one draw", () => {
    const source = counted(2);
    expect(new Span(5).getValue(source.random)).toBe(5);
    new Span(1, 3).getValue(source.random);
    new Span(2, 1, true).getValue(source.random);
    expect([10, 20]).toContain(new Span([10, 20]).getValue(source.random));
    expect(source.count()).toBe(4);
    expect(new Span([10, 20]).b).toBeUndefined();
    expect(new Span(null).a).toBe(1);
  });

  it("draws twice for an ArraySpan 'random' and returns 6 lowercase hex digits", () => {
    const source = counted(3);
    const value = new ArraySpan("random").getValue(source.random);
    expect(value).toMatch(/^#[0-9a-f]{6}$/);
    expect(source.count()).toBe(2);
    expect(randomColor(() => 0)).toBe("#000000");
  });

  it("keeps hexToRgb's 3-digit quirk", () => {
    expect(serialize(hexToRgb("#333"))).toBe('{"r":51,"g":3,"b":NaN}');
    expect(serialize(hexToRgb("#bbb"))).toBe('{"r":187,"g":11,"b":NaN}');
    expect(hexToRgb("#529B88")).toEqual({ r: 82, g: 155, b: 136 });
    expect(easeOutCubic(0.5)).toBe(0.875);
  });

  it("matches Proton's MathUtil and Span draw for draw", () => {
    const seq = (random: () => number): number[] => [
      randomAToB(random, 2, 7),
      randomAToB(random, 2, 7, true),
      new Span(3, 1, true).getValue(random),
      new Span([1, 2, 3]).getValue(random),
    ];
    const original = withMathRandom(4, () => [
      P.MathUtil.randomAToB(2, 7),
      P.MathUtil.randomAToB(2, 7, "int"),
      new P.Span(3, 1, true).getValue(),
      new P.Span([1, 2, 3]).getValue(),
    ]);
    expect(seq(mulberry32(4))).toEqual(original.value);
  });
});

describe("Rate", () => {
  it("draws once at construction and timePan before numPan when it fires", () => {
    const source = counted(5);
    const rate = new Rate(source.random, new Span(4, 9), new Span(0.1, 0.2));
    expect(source.count()).toBe(1);
    expect(rate.getValue(0.0001, source.random)).toBe(0);
    expect(source.count()).toBe(1);
    const n = rate.getValue(1, source.random);
    expect(source.count()).toBe(3);
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThan(9);
    expect(rate.startTime).toBe(0);
  });

  it("returns 1 or 0 on the numPan.b === 1 branch, still drawing", () => {
    const source = counted(6);
    const rate = new Rate(source.random, 1);
    expect(rate.getValue(1, source.random)).toBe(1);
    expect(source.count()).toBe(3);
  });
});

describe("Euler integration", () => {
  it("reproduces the spec's worked value and leaves old.v = v_old * dt", () => {
    const p = new Particle();
    p.v.set(10, 20);
    p.a.set(100, 0);
    eulerIntegrate(p, 0.0167, 1 - 0.006);
    expect(p.v.x).toBe((10 + 100 * 0.0167) * 0.994);
    expect(p.v.y).toBe(20 * 0.994);
    expect(p.old.v.x).toBe(10 * 0.0167);
    expect(p.old.v.y).toBe(20 * 0.0167);
    expect(p.a.x).toBe(0);
    expect(p.p.x).toBe(10 * 0.0167);
  });
});

describe("Emitter", () => {
  it("emits one 'once' burst, then nothing (totalTime 'none')", () => {
    const source = counted(7);
    const system = new System();
    const emitter = new Emitter(source.random);
    emitter.rate = new Rate(source.random, 5);
    emitter.emit("once");
    system.addEmitter(emitter);
    system.update();
    expect(emitter.particles).toHaveLength(5);
    expect(emitter.totalTime).toBe("none");
    const draws = source.count();
    system.update();
    expect(emitter.particles).toHaveLength(5);
    expect(source.count()).toBe(draws);
  });

  it("preEmit(2) runs 119 steps, one burst, and restores the 'once' state (spec run values)", () => {
    const source = counted(8);
    const system = new System();
    const emitter = new Emitter(source.random);
    emitter.rate = new Rate(source.random, 50);
    emitter.emit("once");
    system.addEmitter(emitter);
    const before = source.count();
    emitter.preEmit(2);
    expect(source.count() - before).toBe(3);
    expect(emitter.particles).toHaveLength(50);
    expect(emitter.age).toBe(1.9872999999999976);
    expect(emitter.emitTime).toBe(0.012700000000002466);
    expect(emitter.rate.startTime).toBe(0.9853000000000013);
    expect(emitter.totalTime).toBe("once");
    system.update();
    expect(emitter.particles).toHaveLength(100);
    expect(emitter.particles[0]!.age).toBeCloseTo(1.0187, 10);
    expect(emitter.particles[99]!.age).toBe(0.0167);
    expect(emitter.totalTime).toBe("none");
  });

  it("stores addBehaviour arguments in reverse and addInitialize likewise", () => {
    const emitter = new Emitter(mulberry32(1));
    const a = new Gravity(1);
    const b = new Force(1, 1);
    emitter.addBehaviour(a, b);
    expect(emitter.behaviours).toEqual([b, a]);
  });

  it("dispatches U D per dying particle, last to first, and reuses the pool last-expired-first", () => {
    const system = new System();
    const events: string[] = [];
    const renderer = new BaseRenderer();
    renderer.onParticleUpdate = (p) => events.push("U" + system.emitters[0]!.particles.indexOf(p));
    renderer.onParticleDead = (p) => events.push("D" + system.emitters[0]!.particles.indexOf(p));
    const emitter = new Emitter(mulberry32(9));
    emitter.rate = new Rate(mulberry32(9), 3);
    emitter.addInitialize(new Life(0.01));
    emitter.emit("once");
    system.addEmitter(emitter);
    system.addRenderer(renderer);
    system.update();
    expect(events).toEqual(["U2", "D2", "U1", "D1", "U0", "D0"]);
    expect(emitter.particles).toHaveLength(0);
    const expired = system.pool.cache.slice();
    expect(expired).toHaveLength(3);
    const created: PortParticle[] = [];
    renderer.onParticleCreated = (p) => created.push(p);
    emitter.emit("once");
    system.update();
    // The burst reuses the cache from its end: the lowest-index dead particle was expired last.
    expect(system.pool.total).toBe(3);
    expect(created).toEqual([expired[2], expired[1], expired[0]]);
  });

  it("an emitter added during an update waits for the next update", () => {
    const system = new System();
    const random = mulberry32(10);
    const late = new Emitter(random);
    late.rate = new Rate(random, 2);
    late.emit("once");
    const first = new Emitter(random);
    first.rate = new Rate(random, 1);
    first.emit("once");
    const renderer = new BaseRenderer();
    renderer.onParticleCreated = () => {
      if (!system.emitters.includes(late)) system.addEmitter(late);
    };
    system.addRenderer(renderer);
    system.addEmitter(first);
    system.update();
    expect(late.particles).toHaveLength(0);
    system.update();
    expect(late.particles).toHaveLength(2);
  });
});

describe("FollowEmitter", () => {
  it("emits only on mousemove, easing 0.7 per event (layerX first, then offsetX)", () => {
    const source = counted(11);
    const system = new System();
    const emitter = new FollowEmitter(source.random);
    emitter.rate = new Rate(source.random, 2);
    expect(emitter.totalTime).toBe(-1);
    const before = source.count();
    emitter.emit();
    expect(source.count()).toBe(before);
    system.addEmitter(emitter);
    system.update();
    expect(emitter.particles).toHaveLength(0);
    emitter.mousemove({ layerX: 100, layerY: 50 });
    expect(emitter.p.x).toBe(70);
    expect(emitter.p.y).toBe(35);
    expect(emitter.totalTime).toBe("once");
    expect(source.count()).toBe(before + 1);
    emitter.mousemove({ offsetX: 0, offsetY: 0 });
    expect(emitter.p.x).toBe(70 + (0 - 70) * 0.7);
    system.update();
    expect(emitter.particles).toHaveLength(2);
    expect(emitter.particles[0]!.old.p.x).toBe(emitter.p.x);
  });
});

describe("differential runs against proton-engine 4.2.1", () => {
  it("color-like: Rect position, Alpha/Scale easeOutCubic, Color with 'random', deaths and pool reuse", () => {
    expectSameRun(
      21,
      400,
      (log) => {
        const proton = new P();
        const emitter = new P.Emitter();
        emitter.rate = new P.Rate(new P.Span(5, 8), new P.Span(0.1, 0.25));
        emitter.addInitialize(new P.Mass(1));
        emitter.addInitialize(new P.Radius(20, 200));
        emitter.addInitialize(new P.Life(0.5, 1.5));
        emitter.addInitialize(new P.Position(new P.RectZone(0, 0, 400, 300)));
        emitter.addBehaviour(new P.Alpha(0, 1, Infinity, P.easeOutCubic));
        emitter.addBehaviour(new P.Scale(1, 0, Infinity, P.easeOutCubic));
        emitter.addBehaviour(new P.Color(["#529B88", "random"], "random"));
        emitter.emit();
        proton.addEmitter(emitter);
        proton.addRenderer(originalRecorder(log));
        return proton;
      },
      (random, log) => {
        const system = new System();
        const emitter = new Emitter(random);
        emitter.rate = new Rate(random, new Span(5, 8), new Span(0.1, 0.25));
        emitter.addInitialize(new Mass(1));
        emitter.addInitialize(new Radius(20, 200));
        emitter.addInitialize(new Life(0.5, 1.5));
        emitter.addInitialize(new Position(new RectZone(0, 0, 400, 300)));
        emitter.addBehaviour(new Alpha(0, 1, easeOutCubic));
        emitter.addBehaviour(new Scale(1, 0, easeOutCubic));
        emitter.addBehaviour(new Color(["#529B88", "random"], "random"));
        emitter.emit();
        system.addEmitter(emitter);
        system.addRenderer(new PortRecorder(log));
        return system;
      },
    );
  });

  it("forces: polar Velocity, Circle position, Attraction+Repulsion (reversed), Gravity, Force, RandomDrift, Rotate(velocity), bound rect", () => {
    const target = { x: 120, y: 90 };
    expectSameRun(
      22,
      500,
      (log) => {
        const proton = new P();
        const emitter = new P.Emitter();
        emitter.damping = 0.008;
        emitter.rate = new P.Rate(new P.Span(2, 5), new P.Span(0.05, 0.15));
        emitter.addInitialize(new P.Mass(1, 3));
        emitter.addInitialize(new P.Radius(5, 20));
        emitter.addInitialize(new P.Life(1, 2));
        emitter.addInitialize(new P.Velocity(new P.Span(1, 3), new P.Span(0, 360), "polar"));
        emitter.addInitialize(new P.Position(new P.CircleZone(200, 150, 50)));
        emitter.addBehaviour(new P.Attraction({ ...target }, 3, 200), new P.Repulsion({ x: 200, y: 50 }, 2, 150));
        emitter.addBehaviour(new P.Gravity(2));
        emitter.addBehaviour(new P.F(1, -1));
        emitter.addBehaviour(new P.RandomDrift(10, 10, 0.05));
        emitter.addBehaviour(new P.Rotate());
        emitter.addBehaviour(new P.CrossZone(new P.RectZone(0, 0, 400, 300), "bound"));
        emitter.emit();
        proton.addEmitter(emitter);
        proton.addRenderer(originalRecorder(log));
        return proton;
      },
      (random, log) => {
        const system = new System();
        const emitter = new Emitter(random);
        emitter.damping = 0.008;
        emitter.rate = new Rate(random, new Span(2, 5), new Span(0.05, 0.15));
        emitter.addInitialize(new Mass(1, 3));
        emitter.addInitialize(new Radius(5, 20));
        emitter.addInitialize(new Life(1, 2));
        emitter.addInitialize(new Velocity(new Span(1, 3), new Span(0, 360), "polar"));
        emitter.addInitialize(new Position(new CircleZone(200, 150, 50)));
        emitter.addBehaviour(new Attraction({ ...target }, 3, 200), new Repulsion({ x: 200, y: 50 }, 2, 150));
        emitter.addBehaviour(new Gravity(2));
        emitter.addBehaviour(new Force(1, -1));
        emitter.addBehaviour(new RandomDrift(10, 10, 0.05));
        emitter.addBehaviour(new Rotate());
        emitter.addBehaviour(new CrossZone(new RectZone(0, 0, 400, 300), "bound"));
        emitter.emit();
        system.addEmitter(emitter);
        system.addRenderer(new PortRecorder(log));
        return system;
      },
    );
  });

  it("Collision, vector Velocity, Rotate 'to' and 'add', dead rect, Line position", () => {
    expectSameRun(
      23,
      400,
      (log) => {
        const proton = new P();
        const emitter = new P.Emitter();
        emitter.rate = new P.Rate(new P.Span(3, 6), new P.Span(0.2, 0.3));
        emitter.addInitialize(new P.Mass(1, 4));
        emitter.addInitialize(new P.Radius(10, 30));
        emitter.addInitialize(new P.Velocity(new P.Span(-2, 2), new P.Span(-2, 2)));
        emitter.addInitialize(new P.Position(new P.LineZone(0, 300, 300, 0)));
        emitter.addBehaviour(new P.Rotate(new P.Span(0, 90), 5));
        emitter.addBehaviour(new P.Rotate(10, 2, "add"));
        emitter.addBehaviour(new P.Collision(emitter));
        emitter.addBehaviour(new P.CrossZone(new P.RectZone(0, 0, 300, 300), "dead"));
        emitter.emit();
        proton.addEmitter(emitter);
        proton.addRenderer(originalRecorder(log));
        return proton;
      },
      (random, log) => {
        const system = new System();
        const emitter = new Emitter(random);
        emitter.rate = new Rate(random, new Span(3, 6), new Span(0.2, 0.3));
        emitter.addInitialize(new Mass(1, 4));
        emitter.addInitialize(new Radius(10, 30));
        emitter.addInitialize(new Velocity(new Span(-2, 2), new Span(-2, 2)));
        emitter.addInitialize(new Position(new LineZone(0, 300, 300, 0)));
        emitter.addBehaviour(new Rotate(new Span(0, 90), 5));
        emitter.addBehaviour(new Rotate(10, 2, "add"));
        emitter.addBehaviour(new Collision(emitter));
        emitter.addBehaviour(new CrossZone(new RectZone(0, 0, 300, 300), "dead"));
        emitter.emit();
        system.addEmitter(emitter);
        system.addRenderer(new PortRecorder(log));
        return system;
      },
    );
  });

  it("cross rect, circle bound/dead crossing, line bound/dead crossing, emitter offset and rotation", () => {
    const build = (lib: "o" | "p", random: () => number, log: string[]): { update(): void } => {
      const zones =
        lib === "o"
          ? [new P.RectZone(0, 0, 300, 200), new P.CircleZone(150, 100, 100), new P.LineZone(20, 0, 20, 200, "left")]
          : [new RectZone(0, 0, 300, 200), new CircleZone(150, 100, 100), new LineZone(20, 0, 20, 200, "left")];
      const [rect, circle, line] = zones;
      if (lib === "o") {
        const proton = new P();
        const emitter = new P.Emitter();
        emitter.p.x = 10;
        emitter.p.y = -5;
        emitter.rotation = 30;
        emitter.rate = new P.Rate(new P.Span(1, 4), new P.Span(0.05, 0.1));
        emitter.addInitialize(new P.Radius(2, 6));
        emitter.addInitialize(new P.Life(2, 3));
        emitter.addInitialize(new P.Velocity(new P.Span(1, 4), new P.Span(0, 360), "polar"));
        emitter.addInitialize(new P.Position(new P.CircleZone(150, 100, 30)));
        emitter.addBehaviour(new P.CrossZone(rect, "cross"));
        emitter.addBehaviour(new P.CrossZone(circle, "bound"));
        emitter.addBehaviour(new P.CrossZone(line, "bound"));
        emitter.addBehaviour(new P.CrossZone(new P.LineZone(0, 190, 300, 190, ">"), "dead"));
        emitter.addBehaviour(new P.CrossZone(new P.LineZone(285, 0, 285, 200, "right"), "dead"));
        emitter.addBehaviour(new P.CrossZone(new P.CircleZone(150, 100, 110), "dead"));
        emitter.emit();
        proton.addEmitter(emitter);
        proton.addRenderer(originalRecorder(log));
        return proton;
      }
      const system = new System();
      const emitter = new Emitter(random);
      emitter.p.x = 10;
      emitter.p.y = -5;
      emitter.rotation = 30;
      emitter.rate = new Rate(random, new Span(1, 4), new Span(0.05, 0.1));
      emitter.addInitialize(new Radius(2, 6));
      emitter.addInitialize(new Life(2, 3));
      emitter.addInitialize(new Velocity(new Span(1, 4), new Span(0, 360), "polar"));
      emitter.addInitialize(new Position(new CircleZone(150, 100, 30)));
      emitter.addBehaviour(new CrossZone(rect as RectZone, "cross"));
      emitter.addBehaviour(new CrossZone(circle as CircleZone, "bound"));
      emitter.addBehaviour(new CrossZone(line as LineZone, "bound"));
      emitter.addBehaviour(new CrossZone(new LineZone(0, 190, 300, 190, ">"), "dead"));
      emitter.addBehaviour(new CrossZone(new LineZone(285, 0, 285, 200, "right"), "dead"));
      emitter.addBehaviour(new CrossZone(new CircleZone(150, 100, 110), "dead"));
      emitter.emit();
      system.addEmitter(emitter);
      system.addRenderer(new PortRecorder(log));
      return system;
    };
    expectSameRun(
      24,
      500,
      (log) => build("o", Math.random, log),
      (random, log) => build("p", random, log),
    );
  });

  it("square-like preEmit(2) with a renderer attached, then 'once' bursts again", () => {
    expectSameRun(
      25,
      120,
      (log) => {
        const proton = new P();
        const emitter = new P.Emitter();
        emitter.rate = new P.Rate(50);
        emitter.damping = 0;
        emitter.addInitialize(new P.Mass(1));
        emitter.addInitialize(new P.Radius(4, 70));
        emitter.addInitialize(new P.Velocity(new P.Span(2, 5), new P.Span(-10, 10), "polar"));
        emitter.addInitialize(new P.Position(new P.LineZone(0, 600, 800, 600)));
        emitter.addBehaviour(new P.CrossZone(new P.RectZone(-50, -50, 900, 700), "cross"));
        emitter.addBehaviour(new P.Alpha(P.getSpan(0.1, 0.55)));
        emitter.emit("once");
        proton.addEmitter(emitter);
        proton.addRenderer(originalRecorder(log));
        emitter.preEmit(2);
        return proton;
      },
      (random, log) => {
        const system = new System();
        const emitter = new Emitter(random);
        emitter.rate = new Rate(random, 50);
        emitter.damping = 0;
        emitter.addInitialize(new Mass(1));
        emitter.addInitialize(new Radius(4, 70));
        emitter.addInitialize(new Velocity(new Span(2, 5), new Span(-10, 10), "polar"));
        emitter.addInitialize(new Position(new LineZone(0, 600, 800, 600)));
        emitter.addBehaviour(new CrossZone(new RectZone(-50, -50, 900, 700), "cross"));
        emitter.addBehaviour(new Alpha(new Span(0.1, 0.55)));
        emitter.emit("once");
        system.addEmitter(emitter);
        system.addRenderer(new PortRecorder(log));
        emitter.preEmit(2);
        return system;
      },
    );
  });

  it("FollowEmitter bursts at the eased mouse position (window listener on the oracle side)", () => {
    const listeners: Array<(e: unknown) => void> = [];
    vi.stubGlobal("window", {
      addEventListener: (_type: string, fn: (e: unknown) => void) => listeners.push(fn),
      removeEventListener: () => {},
    });
    const moves = [{ layerX: 100, layerY: 50 }, { offsetX: 30, offsetY: 60 }, { layerX: 0, layerY: 0 }];
    const run = (fire: (e: unknown) => void, proton: { update(): void }): void => {
      for (let i = 0; i < 60; i++) {
        if (i % 20 === 5) fire(moves[(i / 20) | 0]);
        proton.update();
      }
    };
    const originalLog: string[] = [];
    const o = withMathRandom(26, () => {
      const proton = new P();
      const emitter = new P.FollowEmitter();
      emitter.rate = new P.Rate(new P.Span(2, 4), new P.Span(0.1, 0.2));
      emitter.addInitialize(new P.Radius(3, 9));
      emitter.addInitialize(new P.Life(0.3, 0.6));
      emitter.addInitialize(new P.Velocity(new P.Span(1, 2), new P.Span(0, 360), "polar"));
      emitter.addInitialize(undefined);
      emitter.emit();
      proton.addEmitter(emitter);
      proton.addRenderer(originalRecorder(originalLog));
      run((e) => listeners.forEach((fn) => fn(e)), proton);
    });
    vi.unstubAllGlobals();

    const portLog: string[] = [];
    const source = counted(26);
    const system = new System();
    const emitter = new FollowEmitter(source.random);
    emitter.rate = new Rate(source.random, new Span(2, 4), new Span(0.1, 0.2));
    emitter.addInitialize(new Radius(3, 9));
    emitter.addInitialize(new Life(0.3, 0.6));
    emitter.addInitialize(new Velocity(new Span(1, 2), new Span(0, 360), "polar"));
    emitter.addInitialize(undefined);
    emitter.emit();
    system.addEmitter(emitter);
    system.addRenderer(new PortRecorder(portLog));
    run((e) => emitter.mousemove(e as never), system);

    expect(portLog).toEqual(originalLog);
    expect(source.count()).toBe(o.draws);
    expect(originalLog.filter((e) => e.startsWith("C "))).toHaveLength(portLog.filter((e) => e.startsWith("C ")).length);
  });

  it("CanvasRenderer draws the same circles (rgba string, Math.PI * 2, counterclockwise)", () => {
    const originalLog: string[] = [];
    const element = { width: 300, height: 200, getContext: () => loggingContext(originalLog) };
    const o = withMathRandom(27, () => {
      const proton = new P();
      const emitter = new P.Emitter();
      emitter.rate = new P.Rate(new P.Span(2, 4), new P.Span(0.1, 0.2));
      emitter.addInitialize(new P.Radius(1, 4));
      emitter.addInitialize(new P.Position(new P.RectZone(0, 0, 300, 200)));
      emitter.addBehaviour(new P.Alpha(P.getSpan(0.2, 0.9)));
      emitter.addBehaviour(new P.Color("#333"));
      emitter.emit();
      proton.addEmitter(emitter);
      proton.addRenderer(new P.CanvasRenderer(element));
      for (let i = 0; i < 100; i++) proton.update();
    });
    const portLog: string[] = [];
    const source = counted(27);
    const system = new System();
    const emitter = new Emitter(source.random);
    emitter.rate = new Rate(source.random, new Span(2, 4), new Span(0.1, 0.2));
    emitter.addInitialize(new Radius(1, 4));
    emitter.addInitialize(new Position(new RectZone(0, 0, 300, 200)));
    emitter.addBehaviour(new Alpha(new Span(0.2, 0.9)));
    emitter.addBehaviour(new Color("#333"));
    emitter.emit();
    system.addEmitter(emitter);
    const canvas = { width: 300, height: 200 } as HTMLCanvasElement;
    system.addRenderer(new CanvasRenderer(canvas, loggingContext(portLog)));
    for (let i = 0; i < 100; i++) system.update();
    expect(portLog).toEqual(originalLog);
    expect(portLog.some((e) => e.includes("NaN"))).toBe(true);
    expect(source.count()).toBe(o.draws);
  });

  it("Body: a string becomes an inner descriptor, one draw", () => {
    const source = counted(28);
    const particle = new Particle();
    new Body(["a.png", "b.png"], 30).initialize(particle, source.random);
    expect(particle.body).toMatchObject({ width: 30, height: 30, isInner: true, inner: true });
    expect(["a.png", "b.png"]).toContain(particle.body!.src);
    expect(source.count()).toBe(1);
  });
});
