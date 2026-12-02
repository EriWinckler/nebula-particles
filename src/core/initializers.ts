/**
 * Private core: the initializers of Proton 4.2.1 that particles-bg uses (proton.js:2270-2537). Each runs
 * once per particle at setup, in `emitter.initializes` order, and consumes the draws noted.
 */
import type { Initializer } from "./emitter";
import { ArraySpan, PI_180, setSpanValue } from "./math";
import type { Random, Span, SpanSource } from "./math";
import type { Particle, ParticleBody } from "./particle";
import { Polar2D } from "./vector";
import type { Zone } from "./zones";

/** A span argument as the constructors accept it (`Span.setSpanValue`, proton.js:199-210). */
export type SpanArg = Span | SpanSource | null | undefined;

/** `Mass` (proton.js:2447-2467): one draw. */
export class Mass implements Initializer {
  readonly massPan: Span;

  constructor(a?: SpanArg, b?: number, c?: boolean) {
    this.massPan = setSpanValue(a, b, c);
  }

  initialize(particle: Particle, random: Random): void {
    particle.mass = this.massPan.getValue(random);
  }
}

/** `Radius` (proton.js:2469-2496): one draw; also records `data.oldRadius`. */
export class Radius implements Initializer {
  radius: Span;

  constructor(a?: SpanArg, b?: number, c?: boolean) {
    this.radius = setSpanValue(a, b, c);
  }

  /** proton.js:2485-2487 (Ball's mini emitter re-targets its radius before each burst, index.es.js:392). */
  reset(a?: SpanArg, b?: number, c?: boolean): void {
    this.radius = setSpanValue(a, b, c);
  }

  initialize(particle: Particle, random: Random): void {
    particle.radius = this.radius.getValue(random);
    particle.data.oldRadius = particle.radius;
  }
}

/** `Life` (proton.js:2297-2317): one draw, none when the span's first value is `Infinity`. */
export class Life implements Initializer {
  readonly lifePan: Span;

  constructor(a?: SpanArg, b?: number, c?: boolean) {
    this.lifePan = setSpanValue(a, b, c);
  }

  initialize(particle: Particle, random: Random): void {
    if (this.lifePan.a === Infinity) particle.life = Infinity;
    else particle.life = this.lifePan.getValue(random);
  }
}

/** `Position` (proton.js:2372-2400): the zone's draws (two for a rect or circle, one for a line). */
export class Position implements Initializer {
  zone: Zone;

  constructor(zone: Zone) {
    this.zone = zone;
  }

  initialize(particle: Particle, random: Random): void {
    this.zone.getPosition(random);
    particle.p.x = this.zone.vector.x;
    particle.p.y = this.zone.vector.y;
  }
}

/** `Proton.MEASURE` (proton.js:1453): velocities are authored in 1:100 units. */
const MEASURE = 100;

/**
 * `Velocity` (proton.js:2402-2445). Polar form: `r` then `tha` (two draws, in that order), `tha` in degrees
 * via the truncated `PI_180`; `getX = r sin(tha)`, `getY = -r cos(tha)`. Vector form: `vx` then `vy`.
 */
export class Velocity implements Initializer {
  rPan: Span;
  thaPan: Span;
  type: string;

  constructor(rpan?: SpanArg, thapan?: SpanArg, type?: string) {
    this.rPan = setSpanValue(rpan);
    this.thaPan = setSpanValue(thapan);
    this.type = type ?? "vector";
  }

  initialize(particle: Particle, random: Random): void {
    if (this.type === "p" || this.type === "P" || this.type === "polar") {
      const polar = new Polar2D(this.rPan.getValue(random) * MEASURE, this.thaPan.getValue(random) * PI_180);
      particle.v.x = polar.getX();
      particle.v.y = polar.getY();
    } else {
      particle.v.x = this.rPan.getValue(random) * MEASURE;
      particle.v.y = this.thaPan.getValue(random) * MEASURE;
    }
  }
}

/** What `Body` picks from: an image URL (string) or an image-like object. */
export type BodySource = string | ParticleBody | HTMLImageElement;

/**
 * `Body` (proton.js:2498-2537): one draw (an `ArraySpan` pick). A string becomes a descriptor
 * `{ width, height, src, isInner, inner }` that the renderer loads; an object is used as is.
 */
export class Body implements Initializer {
  readonly image: ArraySpan<BodySource>;
  readonly w: number;
  readonly h: number;

  constructor(image: BodySource | readonly BodySource[] | ArraySpan<BodySource>, w?: number, h?: number) {
    this.image = image instanceof ArraySpan ? image : new ArraySpan<BodySource>(image);
    this.w = w ?? 20;
    this.h = h ?? this.w;
  }

  initialize(particle: Particle, random: Random): void {
    const target = this.image.getValue(random);
    if (typeof target === "string") {
      particle.body = { width: this.w, height: this.h, src: target, isInner: true, inner: true };
    } else {
      particle.body = target;
    }
  }
}
