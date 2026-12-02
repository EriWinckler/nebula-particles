/**
 * Private core, part 1: the numeric helpers of Proton 4.2.1 that particles-bg 2.5.5 reaches (`MathUtil`,
 * `Span`, `ArraySpan`, `ColorUtil.hexToRgb`, two easings). Line numbers cite `proton-engine/build/proton.js`.
 * Every helper that draws takes the injected random source; each call consumes exactly the draws Proton's does.
 */

/** The only randomness source of the core: a function returning [0, 1). */
export type Random = () => number;

/** Proton's truncated pi (proton.js:7), not `Math.PI`: every derived constant inherits the truncation. */
export const PI = 3.1415926;
/** `MathUtil.PIx2` (proton.js:12). */
export const PIx2: number = PI * 2;
/** `MathUtil.PI_2` (proton.js:13). */
export const PI_2: number = PI / 2;
/** `MathUtil.PI_180` (proton.js:14). */
export const PI_180: number = PI / 180;
/** `MathUtil.N180_PI` (proton.js:15). */
export const N180_PI: number = 180 / PI;

/**
 * `MathUtil.randomAToB` (proton.js:21-25): `a + r * (b - a)`, or with `isInt` truthy
 * `floor(r * (b - a)) + a`, which excludes `b`. Always one draw, even when `a === b`.
 */
export function randomAToB(random: Random, a: number, b: number, isInt: unknown = false): number {
  if (!isInt) return a + random() * (b - a);
  return Math.floor(random() * (b - a)) + a;
}

/** `MathUtil.randomFloating` (proton.js:26-28): uniform in `[center - f, center + f)`. One draw. */
export function randomFloating(random: Random, center: number, f: number, isInt?: unknown): number {
  return randomAToB(random, center - f, center + f, isInt);
}

/** `MathUtil.randomColor` (proton.js:29-31): `#rrggbb`, lowercase. One draw. */
export function randomColor(random: Random): string {
  return "#" + ("00000" + ((random() * 0x1000000) << 0).toString(16)).slice(-6);
}

/** `MathUtil.degreeTransform` (proton.js:39-41): evaluated as `(a * PI) / 180`, not `a * PI_180`. */
export function degreeTransform(a: number): number {
  return (a * PI) / 180;
}

/** `Util.getRandFromArray` (proton.js:557-560): one draw, even for a one-element array. */
export function getRandFromArray<T>(random: Random, arr: readonly T[]): T {
  return arr[Math.floor(arr.length * random())]!;
}

/** An easing as Proton calls it (proton.js:1491-1578). */
export type Easing = (value: number) => number;

/** `ease.easeLinear` (proton.js:1492-1494), the default of particles and behaviours. */
export function easeLinear(value: number): number {
  return value;
}

/** `ease.easeOutCubic` (proton.js:1509-1511), the only other easing particles-bg passes (index.es.js:458-459). */
export function easeOutCubic(value: number): number {
  return Math.pow(value - 1, 3) + 1;
}

/** A number, or the two ends of a range (one is picked per draw). */
export type SpanSource = number | readonly number[];

/**
 * `Span` (proton.js:152-230): a constant, a range `[a, b)` or `a +- b` (center form), or an array to pick
 * from. Every `getValue` consumes exactly one draw, whatever the form (a constant `Span(5)` still draws).
 */
export class Span {
  /** The array form's items (`isArray` in Proton, where they are stored in `a`). */
  readonly items: readonly number[] | null;
  /** First value; `NaN` for the array form (Proton stores the array there, which no caller compares as a number). */
  readonly a: number;
  /** Second value; `undefined` for the array form, as in Proton (Rate tests `numPan.b === 1`, proton.js:2257). */
  readonly b: number | undefined;
  readonly center: boolean;

  /** `new Span(a, b, center)` (proton.js:153-165): `a` defaults to 1, `b` to `a`, `center` to false (`null` too). */
  constructor(a?: SpanSource | null, b?: number | null, center?: boolean | null) {
    if (Array.isArray(a)) {
      this.items = a as readonly number[];
      this.a = NaN;
      this.b = undefined;
      this.center = false;
    } else {
      this.items = null;
      this.a = (a as number | null | undefined) ?? 1;
      this.b = b ?? this.a;
      this.center = center ?? false;
    }
  }

  /** `Span.getValue` (proton.js:169-181). */
  getValue(random: Random, isInt: unknown = false): number {
    if (this.items) return getRandFromArray(random, this.items);
    if (!this.center) return randomAToB(random, this.a, this.b!, isInt);
    return randomFloating(random, this.a, this.b!, isInt);
  }
}

/** `Span.setSpanValue` (proton.js:199-210): a Span is used as is, anything else is wrapped. */
export function setSpanValue(a?: Span | SpanSource | null, b?: number | null, c?: boolean | null): Span {
  return a instanceof Span ? a : new Span(a, b, c);
}

/**
 * `ArraySpan` (proton.js:2154-2194): picks one item (one draw); the strings `"random"`/`"Random"` then
 * become `randomColor()` (a second draw).
 */
export class ArraySpan<T = string> {
  readonly items: readonly T[];

  /** `Util.toArray` (proton.js:554-556): a non-array value becomes a one-item array. */
  constructor(items: T | readonly T[]) {
    this.items = Array.isArray(items) ? (items as readonly T[]) : [items as T];
  }

  /** `ArraySpan.getValue` (proton.js:2167-2171). */
  getValue(random: Random): T | string {
    const value = getRandFromArray(random, this.items);
    return value === "random" || value === "Random" ? randomColor(random) : value;
  }
}

/** `ArraySpan.createArraySpan` (proton.js:2186-2191): a falsy value gives `null`. */
export function createArraySpan<T>(items: T | readonly T[] | ArraySpan<T> | null | undefined): ArraySpan<T> | null {
  if (!items) return null;
  return items instanceof ArraySpan ? items : new ArraySpan<T>(items as T | readonly T[]);
}

/** An RGB triple; channels may be `NaN` (see {@link hexToRgb}). */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/**
 * `ColorUtil.hexToRgb` (proton.js:1978-1985): drops a leading `#`, keeps 6 characters and parses pairs.
 * Shorthand is not expanded: `"#333"` gives `{ r: 51, g: 3, b: NaN }` (the original's visible quirk).
 */
export function hexToRgb(h: string): Rgb {
  const hex16 = h.charAt(0) === "#" ? h.substring(1, 7) : h;
  return {
    r: parseInt(hex16.substring(0, 2), 16),
    g: parseInt(hex16.substring(2, 4), 16),
    b: parseInt(hex16.substring(4, 6), 16),
  };
}

/** `ColorUtil.rgbToHex` (proton.js:1998-2000), which despite its name returns `rgb(r, g, b)`. */
export function rgbToHex(rgb: Rgb): string {
  return "rgb(" + rgb.r + ", " + rgb.g + ", " + rgb.b + ")";
}
