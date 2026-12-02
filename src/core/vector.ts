/**
 * Private core: `Vector2D` and `Polar2D` of Proton 4.2.1, only the operations particles-bg reaches. Each
 * method keeps Proton's in-place float order, so results match it bit for bit (proton.js line cites).
 */
import { PI_2 } from "./math";

/** Anything with `x`/`y` (Proton copies from plain objects too, e.g. Attraction targets). */
export interface Point {
  x: number;
  y: number;
}

/** `Vector2D` (proton.js:1580-1764). */
export class Vector2D implements Point {
  x: number;
  y: number;

  /** `x || 0`, `y || 0` (proton.js:1584-1585): `undefined` and `NaN` become 0. */
  constructor(x?: number, y?: number) {
    this.x = x || 0;
    this.y = y || 0;
  }

  set(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }

  copy(v: Point): this {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  add(v: Point): this {
    this.x += v.x;
    this.y += v.y;
    return this;
  }

  addXY(a: number, b: number): this {
    this.x += a;
    this.y += b;
    return this;
  }

  sub(v: Point): this {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }

  /** proton.js:1669-1679: dividing by 0 sets (0, 0). */
  divideScalar(s: number): this {
    if (s !== 0) {
      this.x /= s;
      this.y /= s;
    } else {
      this.set(0, 0);
    }
    return this;
  }

  multiplyScalar(s: number): this {
    this.x *= s;
    this.y *= s;
    return this;
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y;
  }

  length(): number {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }

  normalize(): this {
    return this.divideScalar(this.length());
  }

  /** proton.js:1714-1736. */
  distanceTo(v: Point): number {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** proton.js:1720-1728. */
  rotate(tha: number): this {
    const x = this.x;
    const y = this.y;
    this.x = x * Math.cos(tha) + y * Math.sin(tha);
    this.y = -x * Math.sin(tha) + y * Math.cos(tha);
    return this;
  }

  /** proton.js:1608-1611: `undefined` for (0, 0); `PI_2` is the truncated one. */
  getGradient(): number | undefined {
    if (this.x !== 0) return Math.atan2(this.y, this.x);
    if (this.y > 0) return PI_2;
    if (this.y < 0) return -PI_2;
    return undefined;
  }

  clear(): this {
    this.x = 0.0;
    this.y = 0.0;
    return this;
  }

  clone(): Vector2D {
    return new Vector2D(this.x, this.y);
  }
}

/** `Polar2D` (proton.js:2006-2080): the velocity initializer's polar form. */
export class Polar2D {
  r: number;
  tha: number;

  /** `r = Math.abs(r) || 0`, `tha = tha || 0` (proton.js:2010-2011). */
  constructor(r: number, tha: number) {
    this.r = Math.abs(r) || 0;
    this.tha = tha || 0;
  }

  /** proton.js:2047-2049. */
  getX(): number {
    return this.r * Math.sin(this.tha);
  }

  /** proton.js:2052-2054. */
  getY(): number {
    return -this.r * Math.cos(this.tha);
  }
}
