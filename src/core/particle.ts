/**
 * Private core: `Particle`, the behaviour contract and the particle `Pool` of Proton 4.2.1 (proton.js line
 * cites). Field names are Proton's, because custom-effect callbacks receive this object.
 */
import { N180_PI, easeLinear } from "./math";
import type { Easing, Random, Rgb } from "./math";
import { Vector2D } from "./vector";
import type { Emitter } from "./emitter";

/**
 * A behaviour as `Particle.applyBehaviours` calls it (proton.js:1892-1899). Proton's `Behaviour` classes
 * and particles-bg's plain-object behaviours (index.es.js:354, 1586, 1687) both fit.
 */
export interface Behaviour {
  /** Runs once per particle at setup, in `emitter.behaviours` order (proton.js:1907-1912). */
  initialize(particle: Particle, random: Random): void;
  /** Runs every frame, before the particle's life check and integration (proton.js:1877-1889). */
  applyBehaviour(particle: Particle, time: number, index: number, random: Random): void;
}

/** What `Body` puts on a particle (proton.js:2515-2529): a lazily loaded image descriptor or an image. */
export interface ParticleBody {
  width: number;
  height: number;
  src: string;
  isInner?: boolean;
  inner?: boolean;
}

/** Per-particle scratch values written by initializers, behaviours and renderers. Emptied by `reset`. */
export interface ParticleData {
  oldRadius?: number;
  alphaA?: number;
  alphaB?: number;
  scaleA?: number;
  scaleB?: number;
  colorA?: Rgb;
  colorB?: Rgb;
  rotationA?: number;
  rotationB?: number;
  time?: number;
  buffer?: HTMLCanvasElement;
  /** Square's rectangle width and height, set by its renderer (index.es.js:1017-1022). */
  w?: number;
  h?: number;
  /** Tadpole's tail samples, newest first as flat `x, y` pairs, and its update counter (index.es.js:1340-1360). */
  points?: number[];
  index?: number;
  /** Polygon's corner count, set by its renderer, and its spawn counter (index.es.js:1482-1484, 1587-1597). */
  count?: number;
  emitterCount?: number;
  [key: string]: unknown;
}

let particleIds = 0;

/** Takes the next `"Particle_<n>"` id of the counter every system shares (Proton's `Puid.id`, proton.js:712-721). */
export function takeParticleId(): string {
  return "Particle_" + particleIds++;
}

/** `Particle` (proton.js:1769-1959). */
export class Particle {
  /** `"Particle_<n>"` from a counter shared by every system (Proton's module-level `Puid.id`, proton.js:712-721). */
  id: string;
  name: string;
  readonly p: Vector2D = new Vector2D();
  readonly v: Vector2D = new Vector2D();
  readonly a: Vector2D = new Vector2D();
  /** `old.p` is the pre-step position; `old.v` is left as `v_old * dt` by the integrator (proton.js:1173). */
  readonly old: { readonly p: Vector2D; readonly v: Vector2D; readonly a: Vector2D } = {
    p: new Vector2D(),
    v: new Vector2D(),
    a: new Vector2D(),
  };
  readonly rgb: Rgb = { r: 255, g: 255, b: 255 };
  readonly data: ParticleData = {};
  readonly behaviours: Behaviour[] = [];
  life: number = Infinity;
  age = 0;
  energy = 1;
  dead = false;
  sleep = false;
  body: ParticleBody | null = null;
  parent: Emitter | null = null;
  mass = 1;
  radius = 10;
  alpha = 1;
  scale = 1;
  /** Degrees. */
  rotation = 0;
  color: string | null = null;
  easing: Easing = easeLinear;

  constructor() {
    this.name = "Particle";
    this.id = takeParticleId();
    this.reset();
  }

  /** `getDirection` (proton.js:1838-1840): degrees, `atan2(v.x, -v.y)` with the truncated pi. */
  getDirection(): number {
    return Math.atan2(this.v.x, -this.v.y) * N180_PI;
  }

  /** `reset` (proton.js:1843-1874): keeps `id`, the vector objects, `data` and `behaviours` identities. */
  reset(): this {
    this.life = Infinity;
    this.age = 0;
    this.dead = false;
    this.sleep = false;
    this.body = null;
    this.parent = null;
    this.energy = 1;
    this.mass = 1;
    this.radius = 10;
    this.alpha = 1;
    this.scale = 1;
    this.rotation = 0;
    this.color = null;
    this.p.set(0, 0);
    this.v.set(0, 0);
    this.a.set(0, 0);
    this.old.p.set(0, 0);
    this.old.v.set(0, 0);
    this.old.a.set(0, 0);
    this.easing = easeLinear;
    this.rgb.r = 255;
    this.rgb.g = 255;
    this.rgb.b = 255;
    for (const key in this.data) delete this.data[key];
    this.behaviours.length = 0;
    return this;
  }

  /**
   * `update` (proton.js:1877-1889): age, then every behaviour, then the life check, so a particle gets its
   * behaviours applied in its death frame too.
   */
  update(time: number, index: number, random: Random): void {
    if (!this.sleep) {
      this.age += time;
      const length = this.behaviours.length;
      for (let i = 0; i < length; i++) this.behaviours[i]?.applyBehaviour(this, time, index, random);
    }
    if (this.age < this.life) {
      const scale = this.easing(this.age / this.life);
      this.energy = Math.max(1 - scale, 0);
    } else {
      this.destroy();
    }
  }

  /**
   * `addBehaviours` (proton.js:1906-1927): push, then `initialize`, in array order. Proton also appends the
   * particle to the behaviour's `parents` and never removes it; that list is only read when a behaviour's
   * finite life ends, which no particles-bg behaviour has (all are `Infinity`), so the leak is dropped.
   */
  addBehaviours(behaviours: readonly Behaviour[], random: Random): void {
    const length = behaviours.length;
    for (let i = 0; i < length; i++) {
      const behaviour = behaviours[i]!;
      this.behaviours.push(behaviour);
      behaviour.initialize(this, random);
    }
  }

  /** `destroy` (proton.js:1951-1956). */
  destroy(): void {
    this.behaviours.length = 0;
    this.energy = 0;
    this.dead = true;
    this.parent = null;
  }
}

/**
 * `Pool` (proton.js:768-917), particles only (particles-bg never returns an emitter to it): one per system,
 * shared by all its emitters, reused last-expired-first.
 */
export class Pool {
  readonly cache: Particle[] = [];
  /** Particles ever created by this pool. */
  total = 0;

  get(): Particle {
    const p = this.cache.pop();
    if (p) return p;
    this.total++;
    return new Particle();
  }

  expire(particle: Particle): void {
    this.cache.push(particle);
  }

  destroy(): void {
    this.cache.length = 0;
  }
}
