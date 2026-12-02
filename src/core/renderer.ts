/**
 * Private core: `CanvasRenderer` of Proton 4.2.1 (proton.js:4575-4718) and the image loading it uses
 * (`ImgUtil.getImgFromCache`, proton.js:465-479).
 */
import { degreeTransform, rgbToHex } from "./math";
import type { Particle, ParticleBody } from "./particle";
import { BaseRenderer } from "./system";

/** Loaded images by `src`, per renderer (Proton keeps one module-level cache, `imgsCache`, proton.js:441). */
export type ImageCache = Map<string, HTMLImageElement>;

function isImage(value: unknown): value is HTMLImageElement {
  return typeof Image !== "undefined" && value instanceof Image;
}

/** `CanvasRenderer` (proton.js:4575-4718): clears every frame and draws each particle as a circle or an image. */
export class CanvasRenderer extends BaseRenderer {
  readonly element: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
  /** Proton's `stroke` is always null for particles-bg (proton.js:4583); kept for `drawCircle`'s branch. */
  stroke: { color: string; thinkness: number } | null = null;
  /** Offscreen canvases for tinted image bodies, keyed `width_height` (proton.js:4701-4715). */
  readonly bufferCache: Record<string, HTMLCanvasElement> = {};
  readonly images: ImageCache = new Map();

  constructor(element: HTMLCanvasElement, context: CanvasRenderingContext2D) {
    super();
    this.element = element;
    this.context = context;
  }

  /** proton.js:4592-4595. */
  resize(width: number, height: number): void {
    this.element.width = width;
    this.element.height = height;
  }

  /** proton.js:4598-4600: reads the live canvas size. */
  override onProtonUpdate(): void {
    this.context.clearRect(0, 0, this.element.width, this.element.height);
  }

  /** proton.js:4603-4609: starts loading an image body, otherwise defaults the color string. */
  override onParticleCreated(particle: Particle): void {
    if (particle.body) {
      this.loadImage(particle.body, particle);
    } else {
      particle.color = particle.color || "#ff0000";
    }
  }

  /** proton.js:4612-4618: an image body draws only once loaded (until then nothing is drawn). */
  override onParticleUpdate(particle: Particle): void {
    if (particle.body) {
      if (isImage(particle.body)) this.drawImage(particle);
    } else {
      this.drawCircle(particle);
    }
  }

  /** proton.js:4621-4623. */
  override onParticleDead(particle: Particle): void {
    particle.body = null;
  }

  /**
   * `ImgUtil.getImgFromCache` (proton.js:465-479) with `addImg2Body` (proton.js:4629-4631): a cached image
   * is assigned at once; otherwise a new `Image` gets `onload` before `src`, and its load assigns
   * `e.target`.
   */
  loadImage(body: ParticleBody | HTMLImageElement, particle: Particle): void {
    const src = body.src;
    const cached = this.images.get(src);
    if (cached) {
      particle.body = cached;
      return;
    }
    const image = new Image();
    image.onload = (e: Event): void => {
      const target = e.target as HTMLImageElement;
      this.images.set(src, target);
      particle.body = target;
    };
    image.src = src;
  }

  /** proton.js:4637-4670. */
  drawImage(particle: Particle): void {
    const body = particle.body as HTMLImageElement;
    const w = (body.width * particle.scale) | 0;
    const h = (body.height * particle.scale) | 0;
    const x = particle.p.x - w / 2;
    const y = particle.p.y - h / 2;
    const ctx = this.context;
    if (particle.color) {
      const buffer = (particle.data.buffer ??= this.createBuffer(body));
      const buf = buffer.getContext("2d")!;
      buf.clearRect(0, 0, buffer.width, buffer.height);
      buf.globalAlpha = particle.alpha;
      buf.drawImage(body, 0, 0);
      buf.globalCompositeOperation = "source-atop";
      buf.fillStyle = rgbToHex(particle.rgb);
      buf.fillRect(0, 0, buffer.width, buffer.height);
      buf.globalCompositeOperation = "source-over";
      buf.globalAlpha = 1;
      ctx.drawImage(buffer, 0, 0, buffer.width, buffer.height, x, y, w, h);
    } else {
      ctx.save();
      ctx.globalAlpha = particle.alpha;
      ctx.translate(particle.p.x, particle.p.y);
      ctx.rotate(degreeTransform(particle.rotation));
      ctx.translate(-particle.p.x, -particle.p.y);
      ctx.drawImage(body, 0, 0, body.width, body.height, x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  /**
   * proton.js:4676-4695. `particle.rgb` is always set, so the fill is always `rgba(r,g,b,alpha)` (no
   * spaces), and the arc ends at `Math.PI * 2` (the real pi), counterclockwise.
   */
  drawCircle(particle: Particle): void {
    const ctx = this.context;
    ctx.fillStyle = "rgba(" + particle.rgb.r + "," + particle.rgb.g + "," + particle.rgb.b + "," + particle.alpha + ")";
    ctx.beginPath();
    ctx.arc(particle.p.x, particle.p.y, particle.radius, 0, Math.PI * 2, true);
    if (this.stroke) {
      ctx.strokeStyle = this.stroke.color;
      ctx.lineWidth = this.stroke.thinkness;
      ctx.stroke();
    }
    ctx.closePath();
    ctx.fill();
  }

  /** proton.js:4701-4715: one buffer canvas per image size. */
  createBuffer(image: HTMLImageElement): HTMLCanvasElement {
    const size = image.width + "_" + image.height;
    let canvas = this.bufferCache[size];
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      this.bufferCache[size] = canvas;
    }
    return canvas;
  }
}
