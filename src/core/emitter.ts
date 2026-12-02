/**
 * Private core: `Rate`, `Emitter` and `FollowEmitter` of Proton 4.2.1 (proton.js line cites). Every draw an
 * emitter makes goes through the `random` it was created with.
 */
import { Span, degreeTransform, setSpanValue } from "./math";
import type { Random, SpanSource } from "./math";
import { takeParticleId } from "./particle";
import type { Behaviour, Particle } from "./particle";
import type { System } from "./system";
import { Vector2D } from "./vector";

/** An initializer as `InitializeUtil.initialize` calls it (proton.js:3877-3890). */
export interface Initializer {
  initialize(particle: Particle, random: Random): void;
}

/** `Rate` (proton.js:2219-2268): how many particles per burst (`numPan`) and how often (`timePan`, seconds). */
export class Rate {
  readonly numPan: Span;
  readonly timePan: Span;
  startTime = 0;
  nextTime = 0;

  /** Both default to `Span(1)`; the constructor calls `init()`, which costs one draw (proton.js:2231-2240). */
  constructor(random: Random, numpan?: Span | SpanSource | null, timepan?: Span | SpanSource | null) {
    this.numPan = setSpanValue(numpan ?? 1);
    this.timePan = setSpanValue(timepan ?? 1);
    this.init(random);
  }

  /** proton.js:2244-2247: one draw (float). */
  init(random: Random): void {
    this.startTime = 0;
    this.nextTime = this.timePan.getValue(random);
  }

  /**
   * proton.js:2250-2265: when the accumulated time reaches `nextTime` it resets to 0 (the overshoot is
   * dropped), draws the next interval, then the count. `numPan.b === 1` gives 1 or 0; otherwise the integer
   * path, which excludes `b` (`Span(4, 9)` gives 4..8).
   */
  getValue(time: number, random: Random): number {
    this.startTime += time;
    if (this.startTime >= this.nextTime) {
      this.startTime = 0;
      this.nextTime = this.timePan.getValue(random);
      if (this.numPan.b === 1) return this.numPan.getValue(random, false) > 0.5 ? 1 : 0;
      return this.numPan.getValue(random, true);
    }
    return 0;
  }
}

let emitterIds = 0;

/** What the Euler step reads and writes: a particle, or an emitter (which Proton integrates too). */
export interface Integrable {
  readonly p: Vector2D;
  readonly v: Vector2D;
  readonly a: Vector2D;
  readonly old: { readonly p: Vector2D; readonly v: Vector2D };
  mass: number;
  sleep: boolean;
}

/**
 * `Emitter` (proton.js:3909-4284). Proton's extends `Particle`; this one carries only the particle fields an
 * emitter uses (`p`, `v`, `a`, `old`, `mass`, `age`, `life`, `dead`, `rotation`, `sleep`) and, like Proton's,
 * integrates itself every frame.
 */
export class Emitter implements Integrable {
  readonly id: string;
  readonly random: Random;
  readonly p: Vector2D = new Vector2D();
  readonly v: Vector2D = new Vector2D();
  readonly a: Vector2D = new Vector2D();
  readonly old: { readonly p: Vector2D; readonly v: Vector2D } = { p: new Vector2D(), v: new Vector2D() };
  mass = 1;
  age = 0;
  life: number = Infinity;
  dead = false;
  sleep = false;
  /** Degrees; `bindEmitter` rotates each new particle's velocity by it. */
  rotation = 0;
  /** The system it was added to (Proton's `parent`). */
  parent: System | null = null;
  readonly behaviours: Behaviour[] = [];
  readonly particles: Particle[] = [];
  readonly initializes: Array<Initializer | undefined> = [];
  /** `stoped` in Proton; only informational. */
  stopped: boolean | undefined = undefined;
  emitTime = 0;
  emitSpeed = 0;
  /** Seconds left to emit, `Infinity`, `-1` (stopped), `"once"` (one burst pending) or `"none"` (burst done). */
  totalTime: number | "once" | "none" = -1;
  /** Fraction of velocity lost per step (proton.js:3945). */
  damping = 0.006;
  /** Adds the emitter's p/v/a to each new particle (proton.js:3953). */
  bindEmitter = true;
  /** The default `Rate(1, 0.1)` costs one draw at construction (proton.js:3961). */
  rate: Rate;

  /**
   * proton.js:3925-3966. Proton's Particle constructor takes a `Particle_<n>` id first, so the shared
   * counter advances here too; then the default `Rate(1, 0.1)` costs one draw.
   */
  constructor(random: Random) {
    takeParticleId();
    this.random = random;
    this.rate = new Rate(random, 1, 0.1);
    this.id = "Emitter_" + emitterIds++;
  }

  /**
   * `emit` (proton.js:3978-3990): `emit()` emits forever, `emit("once")` one burst at the next update. One
   * draw (`rate.init`). particles-bg never passes Proton's `life` argument, so it is not ported.
   */
  emit(totalTime?: number | "once"): void {
    this.stopped = false;
    this.emitTime = 0;
    this.totalTime = totalTime ?? Infinity;
    this.rate.init(this.random);
  }

  /** proton.js:3999-4003. */
  stop(): void {
    this.totalTime = -1;
    this.emitTime = 0;
    this.stopped = true;
  }

  /**
   * `preEmit` (proton.js:4006-4025): runs whole `update`s of 0.0167 s while `time > 0.0167` (renderer hooks
   * included, `PROTON_UPDATE`/`_AFTER` excluded), then restores the emission state. Needs a parent.
   */
  preEmit(time: number): void {
    const oldStopped = this.stopped;
    const oldEmitTime = this.emitTime;
    const oldTotalTime = this.totalTime;
    this.stopped = false;
    this.emitTime = 0;
    this.totalTime = time;
    this.rate.init(this.random);
    const step = 0.0167;
    while (time > step) {
      time -= step;
      this.update(step);
    }
    this.stopped = oldStopped;
    this.emitTime = oldEmitTime + Math.max(time, 0);
    this.totalTime = oldTotalTime;
  }

  /** `addInitialize` (proton.js:4066-4075): arguments are pushed in reverse. `undefined` is a no-op entry. */
  addInitialize(...rest: Array<Initializer | undefined>): void {
    let i = rest.length;
    while (i--) this.initializes.push(rest[i]);
  }

  /** `addBehaviour` (proton.js:4111-4122): arguments are pushed in reverse (`(a, b)` stores `[b, a]`). */
  addBehaviour(...rest: Behaviour[]): void {
    let i = rest.length;
    while (i--) this.behaviours.push(rest[i]!);
  }

  /** `update` (proton.js:4159-4165): age and life check, then emission, then integration. */
  update(time: number): void {
    this.age += time;
    if (this.age >= this.life || this.dead) this.destroy();
    this.emitting(time);
    this.integrate(time);
  }

  /**
   * `integrate` (proton.js:4168-4194): the emitter itself first, then its particles last to first; each
   * one is updated, integrated and handed to the renderer (`PARTICLE_UPDATE`), then, if dead, to
   * `PARTICLE_DEAD`, the pool and out of the list.
   */
  integrate(time: number): void {
    const system = this.parent;
    if (!system) return;
    const damping = 1 - this.damping;
    eulerIntegrate(this, time, damping);
    const particles = this.particles;
    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i]!;
      particle.update(time, i, this.random);
      eulerIntegrate(particle, time, damping);
      system.dispatch("onParticleUpdate", particle);
      if (particle.dead) {
        system.dispatch("onParticleDead", particle);
        system.pool.expire(particle);
        particles.splice(i, 1);
      }
    }
  }

  /** `emitting` (proton.js:4203-4225). After a `"once"` burst `totalTime` is `"none"`, which never emits again (`emitTime < "none"` is false in Proton). */
  emitting(time: number): void {
    if (this.totalTime === "once") {
      const length = this.rate.getValue(99999, this.random);
      if (length > 0) this.emitSpeed = length;
      for (let i = 0; i < length; i++) this.createParticle();
      this.totalTime = "none";
    } else {
      this.emitTime += time;
      if (typeof this.totalTime === "number" && this.emitTime < this.totalTime) {
        const length = this.rate.getValue(time, this.random);
        if (length > 0) this.emitSpeed = length;
        for (let i = 0; i < length; i++) this.createParticle();
      }
    }
  }

  /** `createParticle` + `setupParticle` (proton.js:4236-4258); the renderer sees it fully set up. */
  createParticle(): Particle {
    const system = this.parent!;
    const particle = system.pool.get();
    particle.reset();
    for (const initializer of this.initializes) initializer?.initialize(particle, this.random);
    // InitializeUtil.bindEmitter (proton.js:3898-3906): position, velocity, acceleration, then the rotate,
    // done even at 0 degrees (it can flip the sign of a zero).
    if (this.bindEmitter) {
      particle.p.add(this.p);
      particle.v.add(this.v);
      particle.a.add(this.a);
      particle.v.rotate(degreeTransform(this.rotation));
    }
    particle.addBehaviours(this.behaviours, this.random);
    particle.parent = this;
    this.particles.push(particle);
    system.dispatch("onParticleCreated", particle);
    return particle;
  }

  /** `remove` (proton.js:4261-4264): particles are destroyed, not pooled, and get no `PARTICLE_DEAD`. */
  remove(): void {
    this.stop();
    let i = this.particles.length;
    while (i--) this.particles[i]!.destroy();
    this.particles.length = 0;
  }

  /** `destroy` (proton.js:4273-4279). */
  destroy(): void {
    this.dead = true;
    this.remove();
    this.initializes.length = 0;
    this.behaviours.length = 0;
    this.parent?.removeEmitter(this);
  }
}

/**
 * `Integration.eulerIntegrate` (proton.js:1166-1179), literally: `a *= 1/mass`, `a *= dt`, `v += a`,
 * `old.v *= dt`, `p += old.v` (so `p` moves with the pre-step velocity), then damping, then `a = 0`.
 */
export function eulerIntegrate(particle: Integrable, time: number, damping: number): void {
  if (particle.sleep) return;
  particle.old.p.copy(particle.p);
  particle.old.v.copy(particle.v);
  particle.a.multiplyScalar(1 / particle.mass);
  particle.v.add(particle.a.multiplyScalar(time));
  particle.p.add(particle.old.v.multiplyScalar(time));
  if (damping) particle.v.multiplyScalar(damping);
  particle.a.clear();
}

/** A mouse position as `FollowEmitter.mousemove` reads it (any `MouseEvent` fits). */
export interface PointerPosition {
  layerX?: number;
  layerY?: number;
  offsetX?: number;
  offsetY?: number;
}

/**
 * `FollowEmitter` (proton.js:4362-4456): follows the mouse and bursts once per move. Proton attaches its
 * own window `mousemove` listener; here the owner forwards events to {@link FollowEmitter.mousemove}, so
 * the listener can be removed with the effect. `emit()` only arms it: nothing is emitted by time.
 */
export class FollowEmitter extends Emitter {
  readonly ease: number;
  allowEmitting = false;

  constructor(random: Random, ease?: number) {
    super(random);
    this.ease = ease ?? 0.7;
  }

  /** proton.js:4415-4417. */
  override emit(): void {
    this.allowEmitting = true;
  }

  /** proton.js:4426-4428: leaves `totalTime` alone. */
  override stop(): void {
    this.allowEmitting = false;
  }

  /**
   * proton.js:4431-4441: eases `p` toward `layerX/Y` (or `offsetX/Y` when `layerX` is absent) by `ease`
   * per event, then re-arms a `"once"` burst (one draw).
   */
  mousemove(e: PointerPosition): void {
    if (e.layerX || e.layerX === 0) {
      this.p.x += (e.layerX - this.p.x) * this.ease;
      this.p.y += (e.layerY! - this.p.y) * this.ease;
    } else if (e.offsetX || e.offsetX === 0) {
      this.p.x += (e.offsetX - this.p.x) * this.ease;
      this.p.y += (e.offsetY! - this.p.y) * this.ease;
    }
    if (this.allowEmitting) super.emit("once");
  }
}
