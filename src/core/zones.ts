/**
 * Private core: the zones of Proton 4.2.1 that particles-bg uses (`RectZone`, `CircleZone`, `LineZone`,
 * proton.js:2319-2337 and 5461-5733): `getPosition` for spawning and `crossing` for `CrossZone`.
 */
import { PI, PI_2, PIx2 } from "./math";
import type { Random } from "./math";
import type { Particle } from "./particle";
import { Vector2D } from "./vector";

/** What a `CrossZone` does at the zone's edge. */
export type CrossType = "dead" | "bound" | "cross";

/** `Zone` (proton.js:2319-2337). */
export abstract class Zone {
  /** The last position drawn by `getPosition`. */
  readonly vector: Vector2D = new Vector2D(0, 0);
  crossType: CrossType | string = "dead";

  abstract getPosition(random: Random): Vector2D;
  abstract crossing(particle: Particle): void;
}

/** `RectZone` (proton.js:5672-5733). Its fields are public so effects can follow a resize. */
export class RectZone extends Zone {
  x: number;
  y: number;
  width: number;
  height: number;

  constructor(x: number, y: number, width: number, height: number) {
    super();
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }

  /** proton.js:5689-5694: two draws, x then y. */
  getPosition(random: Random): Vector2D {
    this.vector.x = this.x + random() * this.width;
    this.vector.y = this.y + random() * this.height;
    return this.vector;
  }

  /**
   * proton.js:5696-5730. "dead": past an edge by the radius; "bound": clamp and reflect that axis;
   * "cross": wrap to the opposite edge, only while still moving outward.
   */
  crossing(particle: Particle): void {
    const p = particle.p;
    const v = particle.v;
    const r = particle.radius;
    if (this.crossType === "dead") {
      if (p.x + r < this.x) particle.dead = true;
      else if (p.x - r > this.x + this.width) particle.dead = true;
      if (p.y + r < this.y) particle.dead = true;
      else if (p.y - r > this.y + this.height) particle.dead = true;
    } else if (this.crossType === "bound") {
      if (p.x - r < this.x) {
        p.x = this.x + r;
        v.x *= -1;
      } else if (p.x + r > this.x + this.width) {
        p.x = this.x + this.width - r;
        v.x *= -1;
      }
      if (p.y - r < this.y) {
        p.y = this.y + r;
        v.y *= -1;
      } else if (p.y + r > this.y + this.height) {
        p.y = this.y + this.height - r;
        v.y *= -1;
      }
    } else if (this.crossType === "cross") {
      if (p.x + r < this.x && v.x <= 0) p.x = this.x + this.width + r;
      else if (p.x - r > this.x + this.width && v.x >= 0) p.x = this.x - r;
      if (p.y + r < this.y && v.y <= 0) p.y = this.y + this.height + r;
      else if (p.y - r > this.y + this.height && v.y >= 0) p.y = this.y - r;
    }
  }
}

/** `CircleZone` (proton.js:5600-5670). */
export class CircleZone extends Zone {
  x: number;
  y: number;
  radius: number;
  readonly center: { x: number; y: number };

  constructor(x: number, y: number, radius: number) {
    super();
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.center = { x, y };
  }

  /** proton.js:5619-5627: two draws, the angle (truncated `PIx2`) then the radius (uniform in radius, not area). */
  getPosition(random: Random): Vector2D {
    const angle = PIx2 * random();
    const randomRadius = random() * this.radius;
    this.vector.x = this.x + randomRadius * Math.cos(angle);
    this.vector.y = this.y + randomRadius * Math.sin(angle);
    return this.vector;
  }

  /** proton.js:5636-5649 ("cross" is unsupported there: it only logs, so it does nothing here). */
  crossing(particle: Particle): void {
    const d = particle.p.distanceTo(this.center);
    if (this.crossType === "dead") {
      if (d - particle.radius > this.radius) particle.dead = true;
    } else if (this.crossType === "bound") {
      if (d + particle.radius >= this.radius) this.getSymmetric(particle);
    }
  }

  /** proton.js:5652-5662. */
  getSymmetric(particle: Particle): void {
    const tha2 = particle.v.getGradient()!;
    const tha1 = -PI_2 + Math.atan2(particle.p.y - this.center.y, particle.p.x - this.center.x);
    const tha = 2 * (tha1 - tha2);
    const oldx = particle.v.x;
    const oldy = particle.v.y;
    particle.v.x = oldx * Math.cos(tha) - oldy * Math.sin(tha);
    particle.v.y = oldx * Math.sin(tha) + oldy * Math.cos(tha);
  }
}

/** `LineZone` (proton.js:5461-5598). */
export class LineZone extends Zone {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly dx: number;
  readonly dy: number;
  readonly minx: number;
  readonly miny: number;
  readonly maxx: number;
  readonly maxy: number;
  readonly dot: number;
  readonly xxyy: number;
  readonly gradient: number;
  readonly length: number;
  readonly direction: string;

  /** proton.js:5464-5496: the end points are ordered so that `x2 >= x1`. */
  constructor(x1: number, y1: number, x2: number, y2: number, direction?: string) {
    super();
    if (x2 - x1 >= 0) {
      this.x1 = x1;
      this.y1 = y1;
      this.x2 = x2;
      this.y2 = y2;
    } else {
      this.x1 = x2;
      this.y1 = y2;
      this.x2 = x1;
      this.y2 = y1;
    }
    this.dx = this.x2 - this.x1;
    this.dy = this.y2 - this.y1;
    this.minx = Math.min(this.x1, this.x2);
    this.miny = Math.min(this.y1, this.y2);
    this.maxx = Math.max(this.x1, this.x2);
    this.maxy = Math.max(this.y1, this.y2);
    this.dot = this.x2 * this.y1 - this.x1 * this.y2;
    this.xxyy = this.dx * this.dx + this.dy * this.dy;
    this.gradient = Math.atan2(this.dy, this.dx);
    this.length = Math.sqrt(this.dx * this.dx + this.dy * this.dy);
    this.direction = direction ?? ">";
  }

  /** proton.js:5500-5507: one draw along the segment. */
  getPosition(random: Random): Vector2D {
    const r = random();
    this.vector.x = this.x1 + r * this.length * Math.cos(this.gradient);
    this.vector.y = this.y1 + r * this.length * Math.sin(this.gradient);
    return this.vector;
  }

  /** proton.js:5510-5517. */
  getDirection(x: number, y: number): boolean {
    const A = this.dy;
    const B = -this.dx;
    const C = this.dot;
    const D = B === 0 ? 1 : B;
    return (A * x + B * y + C) * D > 0;
  }

  /** proton.js:5520-5527. */
  getDistance(x: number, y: number): number {
    const D = this.dy * x + -this.dx * y + this.dot;
    return D / Math.sqrt(this.xxyy);
  }

  /** proton.js:5530-5542. */
  getSymmetric(v: Vector2D): Vector2D {
    const tha2 = v.getGradient()!;
    const tha1 = Math.atan2(this.dy, this.dx);
    const tha = 2 * (tha1 - tha2);
    const oldx = v.x;
    const oldy = v.y;
    v.x = oldx * Math.cos(tha) - oldy * Math.sin(tha);
    v.y = oldx * Math.sin(tha) + oldy * Math.cos(tha);
    return v;
  }

  /** proton.js:5550-5560 (threshold `PI / 4` with the truncated pi). */
  rangeOut(particle: Particle): boolean {
    const angle = Math.abs(Math.atan2(this.dy, this.dx));
    if (angle <= PI / 4) {
      if (particle.p.x <= this.maxx && particle.p.x >= this.minx) return true;
    } else if (particle.p.y <= this.maxy && particle.p.y >= this.miny) {
      return true;
    }
    return false;
  }

  /** proton.js:5568-5595 ("cross" is unsupported there: it only logs, so it does nothing here). */
  crossing(particle: Particle): void {
    if (this.crossType === "dead") {
      if (!this.rangeOut(particle)) return;
      const right = this.direction === ">" || this.direction === "R" || this.direction === "right" || this.direction === "down";
      if (this.getDirection(particle.p.x, particle.p.y) === right) particle.dead = true;
    } else if (this.crossType === "bound") {
      if (!this.rangeOut(particle)) return;
      if (this.getDistance(particle.p.x, particle.p.y) <= particle.radius) {
        if (this.dx === 0) particle.v.x *= -1;
        else if (this.dy === 0) particle.v.y *= -1;
        else this.getSymmetric(particle.v);
      }
    }
  }
}
