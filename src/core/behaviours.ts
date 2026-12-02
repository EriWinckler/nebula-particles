/**
 * Private core: the behaviours of Proton 4.2.1 that particles-bg uses (proton.js:2539-3783). One instance
 * is shared by every particle of an emitter; all of particles-bg's have an infinite life, so a behaviour
 * never expires and Proton's `life` argument is not ported.
 */
import { createArraySpan, easeLinear, hexToRgb, randomAToB, setSpanValue } from "./math";
import type { ArraySpan, Easing, Random, Span, SpanSource } from "./math";
import type { Emitter } from "./emitter";
import type { Behaviour, Particle } from "./particle";
import { Vector2D } from "./vector";
import type { Point } from "./vector";
import type { Zone } from "./zones";

/** `Proton.MEASURE` (proton.js:1453): forces and drift are authored in 1:100 units. */
const MEASURE = 100;

/**
 * `Behaviour` (proton.js:2539-2690): `calculate` sets the shared `energy` from the particle about to be
 * changed, `1 - easing(age / life)` floored at 0, right before it is read.
 */
export abstract class BaseBehaviour implements Behaviour {
  readonly easing: Easing;
  /** Seconds, summed over every particle call (the behaviour's own clock, proton.js:2656). */
  age = 0;
  energy = 1;

  constructor(easing?: Easing) {
    this.easing = easing ?? easeLinear;
  }

  /** proton.js:2655-2666, with `life` always `Infinity`. */
  calculate(particle: Particle, time: number): void {
    this.age += time;
    const scale = this.easing(particle.age / particle.life);
    this.energy = Math.max(1 - scale, 0);
  }

  initialize(_particle: Particle, _random: Random): void {}
  abstract applyBehaviour(particle: Particle, time: number, index: number, random: Random): void;
}

/** `Force` (proton.js:2692-2760): adds `(fx, fy) * 100` to the acceleration every frame. Alias `Proton.F`. */
export class Force extends BaseBehaviour {
  readonly force: Vector2D;

  constructor(fx?: number, fy?: number) {
    super();
    this.force = new Vector2D(fx, fy).multiplyScalar(MEASURE);
  }

  applyBehaviour(particle: Particle, time: number): void {
    this.calculate(particle, time);
    particle.a.add(this.force);
  }
}

/** `Gravity` (proton.js:2957-3001): `Force(0, g)`. Alias `Proton.G`. */
export class Gravity extends Force {
  constructor(g?: number) {
    super(0, g);
  }
}

/**
 * `Attraction` (proton.js:2762-2868): within `radius` (but not on top of the target), pull toward
 * `targetPosition`, held by reference. An omitted `force` is `NaN` (`initValue(undefined * 100, 100)`).
 */
export class Attraction extends BaseBehaviour {
  readonly targetPosition: Point;
  readonly radius: number;
  force: number;
  readonly radiusSq: number;
  readonly attractionForce: Vector2D = new Vector2D();
  lengthSq = 0;

  constructor(targetPosition?: Point, force?: number, radius?: number) {
    super();
    this.targetPosition = targetPosition ?? new Vector2D();
    this.radius = radius ?? 1000;
    // normalizeValue then initValue (proton.js:2796): undefined * 100 is NaN, which initValue keeps.
    this.force = Number(force) * MEASURE;
    this.radiusSq = this.radius * this.radius;
  }

  /** proton.js:2851-2865: normalize, falloff and force are three separate multiplies. */
  applyBehaviour(particle: Particle, time: number): void {
    this.calculate(particle, time);
    this.attractionForce.copy(this.targetPosition);
    this.attractionForce.sub(particle.p);
    this.lengthSq = this.attractionForce.lengthSq();
    if (this.lengthSq > 0.00004 && this.lengthSq < this.radiusSq) {
      this.attractionForce.normalize();
      this.attractionForce.multiplyScalar(1 - this.lengthSq / this.radiusSq);
      this.attractionForce.multiplyScalar(this.force);
      particle.a.add(this.attractionForce);
    }
  }
}

/** `Repulsion` (proton.js:3726-3783): `Attraction` with the force negated. */
export class Repulsion extends Attraction {
  constructor(targetPosition?: Point, force?: number, radius?: number) {
    super(targetPosition, force, radius);
    this.force *= -1;
  }
}

/**
 * `RandomDrift` (proton.js:2870-2955): every `delay` seconds of the particle's own timer, an impulse in
 * `[-x, x]` then `[-y, y]` (two draws, x first). The timer resets to 0, not by `delay`.
 */
export class RandomDrift extends BaseBehaviour {
  /** Spelled `panFoce` in Proton. */
  readonly panForce: Vector2D;
  readonly delay: number;

  constructor(driftX: number, driftY: number, delay: number) {
    super();
    this.panForce = new Vector2D(driftX, driftY).multiplyScalar(MEASURE);
    this.delay = delay;
  }

  override initialize(particle: Particle): void {
    particle.data.time = 0;
  }

  applyBehaviour(particle: Particle, time: number, _index: number, random: Random): void {
    this.calculate(particle, time);
    particle.data.time! += time;
    if (particle.data.time! >= this.delay) {
      const x = randomAToB(random, -this.panForce.x, this.panForce.x);
      const y = randomAToB(random, -this.panForce.y, this.panForce.y);
      particle.a.addXY(x, y);
      particle.data.time = 0;
    }
  }
}

/**
 * `Collision` (proton.js:3003-3124): pushes apart overlapping particles of `emitter`, comparing this
 * particle with every particle at a higher index (already integrated this frame). Positions only; no
 * `calculate`. particles-bg always passes the emitter and no callback.
 */
export class Collision extends BaseBehaviour {
  readonly emitter: Emitter;
  readonly mass: boolean;
  readonly delta: Vector2D = new Vector2D();
  /** Scratch for Proton's `delta.clone()` (proton.js:3113): same values, no allocation per overlap. */
  readonly push: Vector2D = new Vector2D();

  constructor(emitter: Emitter, mass?: boolean) {
    super();
    this.emitter = emitter;
    this.mass = mass ?? true;
  }

  applyBehaviour(particle: Particle, _time: number, index: number): void {
    // Proton copies `particles.slice(index)` (proton.js:3085); nothing here adds or removes particles, so
    // reading the list in place from `index` visits the same particles in the same order, with no copy.
    const pool = this.emitter.particles;
    const length = pool.length;
    for (let i = index; i < length; i++) {
      const other = pool[i]!;
      if (other === particle) continue;
      this.delta.copy(other.p);
      this.delta.sub(particle.p);
      const lengthSq = this.delta.lengthSq();
      const distance = particle.radius + other.radius;
      if (lengthSq <= distance * distance) {
        let overlap = distance - Math.sqrt(lengthSq);
        overlap += 0.5;
        const totalMass = particle.mass + other.mass;
        const averageMass1 = this.mass ? other.mass / totalMass : 0.5;
        const averageMass2 = this.mass ? particle.mass / totalMass : 0.5;
        particle.p.add(this.push.copy(this.delta).normalize().multiplyScalar(overlap * -averageMass1));
        other.p.add(this.delta.normalize().multiplyScalar(overlap * averageMass2));
      }
    }
  }
}

/** `CrossZone` (proton.js:3126-3197): applies the zone's `crossing` with the given cross type. */
export class CrossZone extends BaseBehaviour {
  readonly zone: Zone;

  /** Sets `zone.crossType` (default "dead"), as Proton's `reset` does (proton.js:3170-3172). */
  constructor(zone: Zone, crossType?: string) {
    super();
    this.zone = zone;
    this.zone.crossType = crossType ?? "dead";
  }

  applyBehaviour(particle: Particle, time: number): void {
    this.calculate(particle, time);
    this.zone.crossing(particle);
  }
}

/** A span argument as the constructors accept it. */
type SpanArg = Span | SpanSource | null | undefined;

/**
 * `Alpha` (proton.js:3199-3292): from `a` to `b` over the particle's life (constant `a` when `b` is
 * omitted). Setup: one draw for `a`, plus one for `b` when given.
 */
export class Alpha extends BaseBehaviour {
  readonly same: boolean;
  readonly a: Span;
  readonly b: Span | null;

  constructor(a?: SpanArg, b?: SpanArg, easing?: Easing) {
    super(easing);
    this.same = b === null || b === undefined;
    this.a = setSpanValue(a ?? 1);
    this.b = this.same ? null : setSpanValue(b);
  }

  override initialize(particle: Particle, random: Random): void {
    particle.data.alphaA = this.a.getValue(random);
    particle.data.alphaB = this.same ? particle.data.alphaA : this.b!.getValue(random);
  }

  applyBehaviour(particle: Particle, time: number): void {
    this.calculate(particle, time);
    particle.alpha = particle.data.alphaB! + (particle.data.alphaA! - particle.data.alphaB!) * this.energy;
    if (particle.alpha < 0.001) particle.alpha = 0;
  }
}

/** `Scale` (proton.js:3294-3387): scales `radius` from its initial value (`data.oldRadius`). */
export class Scale extends BaseBehaviour {
  readonly same: boolean;
  readonly a: Span;
  readonly b: Span | null;

  constructor(a?: SpanArg, b?: SpanArg, easing?: Easing) {
    super(easing);
    this.same = b === null || b === undefined;
    this.a = setSpanValue(a ?? 1);
    this.b = this.same ? null : setSpanValue(b);
  }

  override initialize(particle: Particle, random: Random): void {
    particle.data.scaleA = this.a.getValue(random);
    particle.data.oldRadius = particle.radius;
    particle.data.scaleB = this.same ? particle.data.scaleA : this.b!.getValue(random);
  }

  applyBehaviour(particle: Particle, time: number): void {
    this.calculate(particle, time);
    particle.scale = particle.data.scaleB! + (particle.data.scaleA! - particle.data.scaleB!) * this.energy;
    if (particle.scale < 0.0001) particle.scale = 0;
    particle.radius = particle.data.oldRadius! * particle.scale;
  }
}

/**
 * `Rotate` (proton.js:3389-3496). With no `a` (Proton's default "Velocity"), rotation follows the velocity
 * direction every frame. Proton's setup then computes `"Velocity" + r * NaN`, the string "VelocityNaN",
 * twice (two draws); here those two draws give `NaN`, which the first update replaces in the same frame.
 * With `b`, style "to" adds the interpolated value every frame (it accumulates).
 */
export class Rotate extends BaseBehaviour {
  readonly same: boolean;
  /** `null` for the velocity mode. */
  readonly a: Span | null;
  readonly b: Span;
  readonly style: string;

  constructor(a?: SpanArg | "Velocity" | "V" | "v", b?: SpanArg, style?: string) {
    super();
    this.same = b === null || b === undefined;
    this.a = a === undefined || a === null || a === "Velocity" || a === "V" || a === "v" ? null : setSpanValue(a);
    this.b = setSpanValue(b ?? 0);
    this.style = style ?? "to";
  }

  override initialize(particle: Particle, random: Random): void {
    if (this.a) {
      particle.rotation = this.a.getValue(random);
      particle.data.rotationA = this.a.getValue(random);
    } else {
      random();
      random();
      particle.rotation = NaN;
      particle.data.rotationA = NaN;
    }
    if (!this.same) particle.data.rotationB = this.b.getValue(random);
  }

  applyBehaviour(particle: Particle, time: number): void {
    this.calculate(particle, time);
    if (!this.same) {
      if (this.style === "to" || this.style === "TO" || this.style === "_") {
        particle.rotation += particle.data.rotationB! + (particle.data.rotationA! - particle.data.rotationB!) * this.energy;
      } else {
        particle.rotation += particle.data.rotationB!;
      }
    } else if (!this.a) {
      particle.rotation = particle.getDirection();
    }
  }
}

/**
 * `Color` (proton.js:3498-3598): picks `color` from `a` (one draw, two for "random") and, with `b`, a
 * target from `b`; colors go through Proton's `hexToRgb` (so `"#333"` has a `NaN` channel). With `b` the
 * channels move linearly from `a` to `b` and are floored; without it they are copied (no `calculate`).
 */
export class Color extends BaseBehaviour {
  a: ArraySpan<string>;
  b: ArraySpan<string> | null;

  constructor(a: string | readonly string[] | ArraySpan<string>, b?: string | readonly string[] | ArraySpan<string> | null) {
    super();
    this.a = createArraySpan(a)!;
    this.b = createArraySpan(b);
  }

  /** proton.js:3540-3544 (Ball's mini emitter recolors before each burst, index.es.js:393). */
  reset(a: string | readonly string[] | ArraySpan<string>, b?: string | readonly string[] | ArraySpan<string> | null): void {
    this.a = createArraySpan(a)!;
    this.b = createArraySpan(b);
  }

  override initialize(particle: Particle, random: Random): void {
    particle.color = this.a.getValue(random);
    particle.data.colorA = hexToRgb(particle.color);
    if (this.b) particle.data.colorB = hexToRgb(this.b.getValue(random));
  }

  applyBehaviour(particle: Particle, time: number): void {
    const colorA = particle.data.colorA!;
    if (this.b) {
      this.calculate(particle, time);
      const colorB = particle.data.colorB!;
      particle.rgb.r = colorB.r + (colorA.r - colorB.r) * this.energy;
      particle.rgb.g = colorB.g + (colorA.g - colorB.g) * this.energy;
      particle.rgb.b = colorB.b + (colorA.b - colorB.b) * this.energy;
      particle.rgb.r = Math.floor(particle.rgb.r);
      particle.rgb.g = Math.floor(particle.rgb.g);
      particle.rgb.b = Math.floor(particle.rgb.b);
    } else {
      particle.rgb.r = colorA.r;
      particle.rgb.g = colorA.g;
      particle.rgb.b = colorA.b;
    }
  }
}
