/**
 * The "custom" effect: particles-bg's configurable emitter (particles-bg 2.5.5 `Color$1`, index.es.js:486-686),
 * driven by `options.config` only (`num` and `color` are ignored, as `<ParticlesBg type="custom">` never passes
 * them, index.es.js:1797-1799). Every key keeps the original's accessors: `||` defaults (so `0` cannot be
 * configured), an array becomes a range, and the callbacks replace the default drawing.
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, CrossZone, Force, Gravity, RandomDrift, Rotate, Scale } from "../core/behaviours";
import { Emitter, FollowEmitter, Rate } from "../core/emitter";
import { Body, Life, Mass, Position, Radius, Velocity } from "../core/initializers";
import type { BodySource, SpanArg } from "../core/initializers";
import { Span } from "../core/math";
import type { Particle } from "../core/particle";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";

/**
 * A number, or `[a, b]` for a value drawn in `[a, b)` per particle (`[a]` means `a`). A list as the first
 * item, `[[2, 9, 4]]`, picks one of its values instead.
 */
export type CustomRange = number | readonly [number | readonly number[], number?];

/** A start and an end value: one number for both, or `[start, end]` (`[start]` keeps it constant). */
export type CustomPair = number | readonly [number | readonly number[], (number | readonly number[])?];

/** A hex color (6 digits, as Proton parses it) or `"random"`; a list picks one of its colors. */
export type CustomColor = string | readonly string[];

/** A particle as the custom callbacks receive it, with Proton's field names. */
export interface CustomParticle {
  /** `"Particle_<n>"`; particle objects are pooled and reused after they die. */
  readonly id: string;
  /** Position, velocity (px/s) and acceleration. */
  readonly p: { x: number; y: number };
  readonly v: { x: number; y: number };
  readonly a: { x: number; y: number };
  /** After a step: the previous position, and the previous velocity times the step (0.0167 s). */
  readonly old: { readonly p: { x: number; y: number }; readonly v: { x: number; y: number } };
  /** Seconds; `Infinity` never dies of age. */
  life: number;
  age: number;
  /** 1 at birth down to 0 at the end of its life. */
  energy: number;
  dead: boolean;
  mass: number;
  radius: number;
  alpha: number;
  scale: number;
  /** Degrees. */
  rotation: number;
  /** The start color picked at creation (`null` with an image body). */
  color: string | null;
  /** The current color channels (`NaN` for a color Proton cannot parse). */
  readonly rgb: { r: number; g: number; b: number };
  /** An image (drawn) or an image descriptor `{ width, height, src }` still loading. */
  body: { width: number; height: number; src: string } | null;
  /** Scratch values of the behaviours (`alphaA`, `scaleB`, `colorA`, ...) and your own; emptied on reuse. */
  readonly data: {
    oldRadius?: number;
    alphaA?: number;
    alphaB?: number;
    scaleA?: number;
    scaleB?: number;
    colorA?: { r: number; g: number; b: number };
    colorB?: { r: number; g: number; b: number };
    rotationA?: number;
    rotationB?: number;
    time?: number;
    [key: string]: unknown;
  };
}

/** particles-bg's `config` for the "custom" effect. Every key is optional; `0` and `false` mean "default". */
export interface CustomConfig {
  /** Particles per burst. Default `[5, 8]` (5, 6 or 7). */
  num?: CustomRange;
  /** Seconds between bursts (despite the name). Default `[0.1, 0.2]`. Ignored in follow mode. */
  rps?: CustomRange;
  /** Divides the forces. Default 1. */
  mass?: CustomRange;
  /** Default `[10, 30]` px. */
  radius?: CustomRange;
  /** Seconds. Default `[2, 3]`; `Infinity` never dies of age. */
  life?: CustomRange;
  /** Draws an image instead of a circle (and drops `color`). */
  body?: string | HTMLImageElement;
  /** `"all"`/`"screen"` (anywhere), a rectangle, or the center (default). */
  position?: "all" | "screen" | "center" | { x: number; y: number; width: number; height: number };
  /** Speed, in units of 100 px per second. Default `[2, 3]`. */
  v?: CustomRange;
  /** Direction in degrees, 0 up, clockwise. Default `[-15, 15]`. */
  tha?: CustomRange;
  /** Default `[0, 1]` (fade in). */
  alpha?: CustomPair;
  /** Default `[1, 0.2]`. */
  scale?: CustomPair;
  /** One color, or `[start, end]`. Default: a 7-color palette, constant per particle. */
  color?: CustomColor | readonly [CustomColor, CustomColor?];
  /** What happens at the canvas edge. Default `"dead"`. */
  cross?: "dead" | "bound" | "cross";
  /** Random drift strength. */
  random?: number;
  /** Gravity (negative pulls up). */
  g?: number;
  /** A constant force: one number for both axes, or `[fx, fy]`. */
  f?: number | readonly [number, number?];
  /** `true`/`"rotate"`: face the direction of motion; a number: degrees added per step; `[a, b]`: the amount per step goes from `a` at birth to `b` at death. Images only. */
  rotate?: true | "rotate" | number | readonly [number | readonly number[], number?];
  /** `"follow"`: a burst at the mouse after it moves, at most one per frame. */
  emitter?: "follow";
  /** Replaces the per-frame clear. `width`/`height` are the canvas size at creation. */
  onUpdate?: (context: CanvasRenderingContext2D, width: number, height: number) => void;
  /** Replaces the default setup (image loading). Called once per particle before its first step. */
  onParticleCreated?: (context: CanvasRenderingContext2D, particle: CustomParticle) => void;
  /** Replaces the default drawing. Called once per particle per frame, newest first. */
  onParticleUpdate?: (context: CanvasRenderingContext2D, particle: CustomParticle) => void;
  /** A `mousedown` on the canvas (the native event; particles-bg passed React's synthetic one). */
  onMouseDown?: (event: MouseEvent) => void;
}

/** The default palette (index.es.js:494). */
const COLORS: readonly string[] = ["#529B88", "#CDD180", "#FFFA32", "#FB6255", "#FB4A53", "#FF4E50", "#F9D423"];

/**
 * `getProp` (index.es.js:521-529): `config[key] || fallback`, and any array becomes `new Span(val[0], val[1])`,
 * whatever the key (so an array `body`, `position` or `random` is a range object, as in the original). A
 * missing (`undefined`/`null`) end takes Span's default (`Util.initValue`, proton.js:161-162, 522-525).
 */
function getProp(value: unknown, fallback?: unknown): unknown {
  const val = value || fallback;
  if (!Array.isArray(val)) return val;
  const a: unknown = val[0];
  const b: unknown = val[1];
  const first = a === undefined || a === null ? undefined : typeof a === "number" || Array.isArray(a) ? a : NaN;
  return new Span(first, typeof b === "number" ? b : undefined);
}

/** `getArrProp` (index.es.js:531-542): falsy gives `null`, an array is kept, a scalar becomes `[v, v]`. */
function getArrProp<T>(value: T | readonly T[] | undefined): readonly T[] | null {
  if (!value) return null;
  return isArray(value) ? value : [value, value];
}

/** `Array.isArray` that also narrows readonly arrays. */
function isArray<T>(value: T | readonly T[]): value is readonly T[] {
  return Array.isArray(value);
}

/**
 * A span argument as Proton's constructors take it (`Span.setSpanValue`, proton.js:199-210): a range object,
 * a number or a list to pick from; `undefined`/`null` keep the constructor's default. Any other shape is `NaN`.
 */
function spanArg(value: unknown): SpanArg {
  if (value === undefined || value === null || value instanceof Span || typeof value === "number") return value;
  return Array.isArray(value) ? value : NaN;
}

/**
 * `new Vector2D(v, ...)` then `* 100` on a raw config value (proton.js:1584-1585, 2713, 2917-2918): `v || 0`,
 * then number coercion, so a range object (an array in the config) gives a `NaN` force.
 */
function force(value: unknown): number {
  return Number(value || 0) * 100;
}

/** A rectangle field of an object `position`; a missing one makes every spawn `NaN` (proton.js:5689-5694). */
function field(position: object, key: string): number {
  const value: unknown = Reflect.get(position, key);
  return typeof value === "number" ? value : NaN;
}

function isImage(value: unknown): value is HTMLImageElement {
  return typeof Image !== "undefined" && value instanceof Image;
}

/**
 * What `Body` gets (proton.js:2501-2534): a string or an image as is. Anything else (an array, which
 * `getProp` made a range object) is only ever loaded by its `src`, `"undefined"` for a range.
 */
function bodySource(body: unknown): BodySource {
  if (typeof body === "string" || isImage(body)) return body;
  const src: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "src") : undefined;
  return { width: 20, height: 20, src: String(src) };
}

/**
 * A config callback as the original calls it (index.es.js:634-653, 663-669): a falsy value installs
 * nothing; a truthy non-function throws a `TypeError` each time it fires.
 */
function callback<A extends unknown[]>(value: unknown, name: string): ((...args: A) => void) | null {
  if (!value) return null;
  return (...args: A): void => {
    if (typeof value !== "function") throw new TypeError("config." + name + " is not a function");
    value(...args);
  };
}

/** A color end for `Color`: a hex string or a list; anything else is treated as missing (`""`). */
function colorArg(value: unknown): string | readonly string[] {
  return typeof value === "string" || Array.isArray(value) ? value : "";
}

/** particles-bg's "custom" effect, configured by `options.config`. */
export const custom: Effect = {
  name: "custom",
  create(env: EffectEnv): EffectRun {
    const { canvas, ctx, random } = env;
    const config: CustomConfig = env.options.config || {};
    // createProton, index.es.js:545-625: the 18 reads first (no draws), in the original's order.
    const num = getProp(config.num, [5, 8]);
    const rps = getProp(config.rps, [0.1, 0.2]);
    const mass = getProp(config.mass, 1);
    const radius = getProp(config.radius, [10, 30]);
    const life = getProp(config.life, [2, 3]);
    const body = getProp(config.body);
    const position = getProp(config.position);
    const v = getProp(config.v, [2, 3]);
    const tha = getProp(config.tha, [-15, 15]);
    const alpha = getArrProp<unknown>(config.alpha);
    const scale = getArrProp<unknown>(config.scale);
    const color = getArrProp<unknown>(config.color);
    const cross = getProp(config.cross, "dead");
    const drift = getProp(config.random);
    const rotate = getArrProp<unknown>(config.rotate);
    const g = getProp(config.g);
    const f = getArrProp<unknown>(config.f);
    const follow = getProp(config.emitter) === "follow";

    const system = new System();
    // Both constructors draw once for their default Rate (proton.js:3961); a FollowEmitter only listens.
    const emitter = follow ? new FollowEmitter(random) : new Emitter(random);
    emitter.rate = new Rate(random, spanArg(num), spanArg(rps));
    emitter.addInitialize(new Mass(spanArg(mass)));
    emitter.addInitialize(new Radius(spanArg(radius)));
    emitter.addInitialize(new Life(spanArg(life)));
    emitter.addInitialize(new Velocity(spanArg(v), spanArg(tha), "polar"));
    if (body) emitter.addInitialize(new Body(bodySource(body)));

    // index.es.js:580-590: the center case pushes `undefined`, a no-op initializer.
    let pos: Position | undefined;
    if (position === "all" || position === "screen") {
      pos = new Position(new RectZone(0, 0, canvas.width, canvas.height));
    } else if (typeof position === "object" && position !== null) {
      pos = new Position(
        new RectZone(field(position, "x"), field(position, "y"), field(position, "width"), field(position, "height")),
      );
    } else {
      emitter.p.x = canvas.width / 2;
      emitter.p.y = canvas.height / 2;
    }
    emitter.addInitialize(pos);

    // Behaviours, index.es.js:593-615: Alpha, Scale, [Color], [Rotate], CrossZone, [RandomDrift], [G], [F].
    emitter.addBehaviour(alpha ? new Alpha(spanArg(alpha[0]), spanArg(alpha[1])) : new Alpha(0, 1));
    emitter.addBehaviour(scale ? new Scale(spanArg(scale[0]), spanArg(scale[1])) : new Scale(1, 0.2));
    // An image body drops the Color behaviour (index.es.js:599).
    if (!body) emitter.addBehaviour(color ? new Color(colorArg(color[0]), colorArg(color[1]) || null) : new Color(COLORS));
    if (rotate) {
      emitter.addBehaviour(
        rotate[0] === true || rotate[0] === "rotate" ? new Rotate() : new Rotate(spanArg(rotate[0]), spanArg(rotate[1])),
      );
    }
    const bound = new RectZone(0, 0, canvas.width, canvas.height);
    emitter.addBehaviour(new CrossZone(bound, String(cross)));
    // Forces are set from the raw values: Proton's `x || 0` then `* 100` turns a range object into NaN.
    if (drift) {
      const randomDrift = new RandomDrift(0, 0, 0.05);
      randomDrift.panForce.set(force(drift), force(drift));
      emitter.addBehaviour(randomDrift);
    }
    if (g) {
      const gravity = new Gravity(0);
      gravity.force.set(0, force(g));
      emitter.addBehaviour(gravity);
    }
    if (f) {
      const constant = new Force(0, 0);
      constant.force.set(force(f[0]), force(f[1]));
      emitter.addBehaviour(constant);
    }

    emitter.emit();
    system.addEmitter(emitter);
    if (emitter instanceof FollowEmitter) {
      // Proton's FollowEmitter listens on window itself (proton.js:4392-4406); mount removes this on destroy.
      env.listen(window, "mousemove", (event) => emitter.mousemove(event));
    }

    // createRenderer, index.es.js:628-656: the callbacks replace the hooks; width/height stay the creation size.
    const renderer = new CanvasRenderer(canvas, ctx);
    const width = canvas.width;
    const height = canvas.height;
    const onUpdate = callback<[CanvasRenderingContext2D, number, number]>(getProp(config.onUpdate), "onUpdate");
    if (onUpdate) renderer.onProtonUpdate = (): void => onUpdate(ctx, width, height);
    const onCreated = callback<[CanvasRenderingContext2D, Particle]>(getProp(config.onParticleCreated), "onParticleCreated");
    if (onCreated) renderer.onParticleCreated = (particle: Particle): void => onCreated(ctx, particle);
    const onUpdated = callback<[CanvasRenderingContext2D, Particle]>(getProp(config.onParticleUpdate), "onParticleUpdate");
    if (onUpdated) renderer.onParticleUpdate = (particle: Particle): void => onUpdated(ctx, particle);
    system.addRenderer(renderer);

    // handleMouseDown, index.es.js:663-669: `onMouseDown` is read at event time, but from the config object
    // given at mount; particles-bg re-read `this.props.config`, so a later render's callback won (B-25).
    env.listen(canvas, "mousedown", (event) => {
      callback<[MouseEvent]>(getProp(config.onMouseDown), "onMouseDown")?.(event);
    });

    return {
      frame: (): void => system.update(),
      // onResize, index.es.js:514-518: only the cross zone follows; then the renderer sizes the canvas again.
      resize(w: number, h: number): void {
        bound.width = w;
        bound.height = h;
        renderer.resize(w, h);
      },
      destroy: (): void => system.destroy(),
    };
  },
};
