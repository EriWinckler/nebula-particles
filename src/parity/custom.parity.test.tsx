// @vitest-environment jsdom
// "custom" against the real particles-bg 2.5.5, 600 frames per case: the defaults at three seeds, every config
// key, follow mode with mouse moves between frames, image bodies, and the four callbacks (plan M5).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { custom } from "../effects/custom";
import type { CustomConfig, CustomParticle } from "../effects/custom";
import { originalFrameLog } from "./original";
import type { ParityRunOptions } from "./original";
import { expectParity } from "./parity";

/** Image sizes by `src`, so a load gives the same image whichever side (or run) makes it. */
const IMAGE_SIZES: Readonly<Record<string, readonly [number, number]>> = {
  "a.png": [32, 24],
  "b.png": [16, 16],
  "c.png": [40, 20],
  undefined: [8, 8],
};

/**
 * jsdom never loads images. This stand-in fires `onload({ target })` synchronously from its `src` setter, with
 * the size of that `src`; Proton assigns `onload` before `src` (proton.js:483-489), as the port does. Proton's
 * module-level `imgsCache` (proton.js:441) is not exported and cannot be cleared, so loads are made
 * cache-independent instead: a cache hit and a fresh load give the same image (same class, `src` and size).
 */
class StubImage {
  width = 0;
  height = 0;
  onload: ((event: { target: StubImage }) => void) | null = null;
  #src = "";

  get src(): string {
    return this.#src;
  }

  set src(value: string) {
    this.#src = String(value);
    const [w, h] = IMAGE_SIZES[this.#src] ?? [12, 12];
    this.width = w;
    this.height = h;
    this.onload?.({ target: this });
  }
}

function stubImage(src: string): StubImage {
  const image = new StubImage();
  image.src = src;
  return image;
}

let savedImage: PropertyDescriptor | undefined;
beforeEach(() => {
  // Assigned directly (not vi.stubGlobal): runPort ends with vi.unstubAllGlobals(), and a divergence re-run of
  // the original must still see the stub.
  savedImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
  Object.defineProperty(globalThis, "Image", { configurable: true, writable: true, value: StubImage });
});
afterEach(() => {
  if (savedImage) Object.defineProperty(globalThis, "Image", savedImage);
  else Reflect.deleteProperty(globalThis, "Image");
});

/**
 * Window `mousemove` events before every 7th frame, two of them before every 35th. Half define `layerX`/`layerY`
 * (one in two of those at `layerX: 0`); the others leave jsdom's `layerX` undefined, so Proton falls back to
 * `offsetX`, which jsdom sets to `clientX` (proton.js:4431-4441).
 */
function mouseMoves(frame: number): void {
  if (frame % 7 !== 0) return;
  const n = frame / 7;
  const count = n % 5 === 0 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const x = (n * 97 + i * 13) % 800;
    const y = (n * 61 + i * 29) % 600;
    const event = new MouseEvent("mousemove", { clientX: x, clientY: y });
    if (n % 2 === 0) {
      Object.defineProperties(event, {
        layerX: { value: n % 4 === 0 ? 0 : (x * 3) % 800 },
        layerY: { value: (y * 7) % 600 },
      });
    }
    window.dispatchEvent(event);
  }
}

/** A canvas `mousedown` before every 50th frame (bubbling, so React's root listener sees it on the original). */
function mouseDowns(frame: number, canvas: HTMLCanvasElement): void {
  if (frame % 50 !== 0) return;
  canvas.dispatchEvent(
    new MouseEvent("mousedown", {
      bubbles: true,
      clientX: frame,
      clientY: frame / 2,
      button: (frame / 50) % 3,
      shiftKey: frame % 100 === 0,
    }),
  );
}

/** Particle fields a callback can see, as one string (never `id`: its counter is module-global on both sides). */
function fields(p: CustomParticle): string {
  return [
    p.p.x, p.p.y, p.v.x, p.v.y, p.a.x, p.a.y, p.old.p.x, p.old.p.y, p.old.v.x, p.old.v.y,
    p.mass, p.radius, p.life, p.age, p.energy, p.dead, p.alpha, p.scale, p.rotation, p.color,
    p.rgb.r, p.rgb.g, p.rgb.b, p.body === null ? "no body" : "body",
    p.data.oldRadius, p.data.alphaA, p.data.alphaB, p.data.scaleA, p.data.scaleB, p.data.rotationA, p.data.rotationB,
    p.data.colorA?.r, p.data.colorB?.b, p.data["hits"],
  ].join(",");
}

/** All four callbacks, each recording into the canvas stream (onMouseDown through the next onUpdate). */
function callbacks(log: string[]): Record<string, unknown> {
  let pending = "";
  return {
    rotate: [3, -2],
    onUpdate(ctx: CanvasRenderingContext2D, width: number, height: number): void {
      ctx.fillStyle = "rgba(0,0,0,0.1)";
      ctx.fillRect(0, 0, width, height);
      if (pending) ctx.fillStyle = "down:" + pending;
      pending = "";
    },
    onParticleCreated(ctx: CanvasRenderingContext2D, particle: CustomParticle): void {
      particle.data["hits"] = 0;
      ctx.fillStyle = "created:" + fields(particle);
    },
    onParticleUpdate(ctx: CanvasRenderingContext2D, particle: CustomParticle): void {
      particle.data["hits"] = Number(particle.data["hits"]) + 1;
      ctx.beginPath();
      ctx.moveTo(particle.old.p.x, particle.old.p.y);
      ctx.lineTo(particle.p.x, particle.p.y);
      ctx.strokeStyle = "update:" + fields(particle);
      ctx.lineWidth = particle.radius;
      ctx.stroke();
    },
    onMouseDown(event: MouseEvent): void {
      pending = [event.type, event.clientX, event.clientY, event.button, event.shiftKey].join(",");
      log.push(pending);
    },
  };
}

interface CustomCase {
  name: string;
  /** Builds one side's config; `log` collects what its callbacks see outside the canvas stream. */
  config: (log: string[]) => Record<string, unknown>;
  /** particles-bg props besides `type`/`config` (and the same mount options). */
  props?: { num?: number; color?: string };
  run?: Partial<ParityRunOptions>;
  /** Proof the feature ran: an entry of the original's frame `frame` contains `includes`. */
  shows?: { frame: number; includes: string };
}

const BOX: ParityRunOptions = { seed: 1, frames: 600, width: 800, height: 600 };

/**
 * The configs are passed untyped on both sides: some cases are JS-only shapes the original accepts (an array
 * `random`, `g` or `body`, an image-like body), which `CustomConfig` does not advertise.
 */
function asConfig(config: Record<string, unknown>): CustomConfig {
  return config as CustomConfig;
}

const cases: CustomCase[] = [
  { name: "defaults, 800x600, seed 1", config: () => ({}), shows: { frame: 300, includes: "arc" } },
  { name: "defaults, 390x844, seed 2", config: () => ({}), run: { seed: 2, width: 390, height: 844 } },
  { name: "defaults, 390x844, seed 3", config: () => ({}), run: { seed: 3, width: 390, height: 844 } },
  {
    name: "defaults, resized to 1000x700 at frame 300",
    config: () => ({}),
    run: { resizeAt: 300, resizeTo: { width: 1000, height: 700 } },
  },
  { name: "null config", config: () => ({ nothing: null }) },
  { name: "num and color props are ignored", config: () => ({}), props: { num: 40, color: "#ff0000" } },
  // num, rps (Rate: integer burst size, the b === 1 coin, an array-mode pick)
  { name: "num 3", config: () => ({ num: 3 }) },
  { name: "num 1", config: () => ({ num: 1 }) },
  { name: "num [0, 1]", config: () => ({ num: [0, 1] }) },
  { name: "num [[2, 9, 4]]", config: () => ({ num: [[2, 9, 4]] }) },
  { name: "num 0 (falls back to the default)", config: () => ({ num: 0, tha: 0, v: 0 }) },
  { name: "rps 0.05", config: () => ({ rps: 0.05 }) },
  { name: "rps [0.3, 0.5]", config: () => ({ rps: [0.3, 0.5] }) },
  // mass, radius, life
  { name: "mass [0.5, 2] with g 2", config: () => ({ mass: [0.5, 2], g: 2 }) },
  { name: "mass 4 with f [1, -1]", config: () => ({ mass: 4, f: [1, -1] }) },
  { name: "radius 5", config: () => ({ radius: 5 }) },
  { name: "radius [2, 40]", config: () => ({ radius: [2, 40] }) },
  { name: "life [1, 1.5]", config: () => ({ life: [1, 1.5] }) },
  { name: "life Infinity, cross bound", config: () => ({ life: Infinity, cross: "bound", num: 2, rps: 0.5 }) },
  // JS-only shapes: a missing first end is Proton's Span default 1 (Util.initValue, proton.js:161, 522-525).
  { name: "radius [] (Span(1))", config: () => ({ radius: [] }) },
  { name: "num [] (Span(1))", config: () => ({ num: [] }) },
  { name: "life [undefined, 3]", config: () => ({ life: [undefined, 3] }) },
  { name: "mass [null, 2]", config: () => ({ mass: [null, 2] }) },
  // body
  { name: 'body "a.png"', config: () => ({ body: "a.png" }), shows: { frame: 300, includes: "drawImage" } },
  {
    name: "body image element",
    config: () => ({ body: stubImage("c.png") }),
    shows: { frame: 300, includes: '<img "c.png" 40x20>' },
  },
  {
    name: 'body ["a.png", "b.png"] (a Span: src undefined)',
    config: () => ({ body: ["a.png", "b.png"] }),
    shows: { frame: 300, includes: '<img "undefined" 8x8>' },
  },
  { name: "body with alpha and scale", config: () => ({ body: "b.png", alpha: [1, 0.2], scale: [0.5, 3] }) },
  // position
  { name: 'position "all"', config: () => ({ position: "all" }) },
  { name: 'position "screen", resized', config: () => ({ position: "screen" }), run: { resizeAt: 200, resizeTo: { width: 500, height: 900 } } },
  { name: "position rect", config: () => ({ position: { x: 100, y: 50, width: 200, height: 100 } }) },
  { name: 'position "center"', config: () => ({ position: "center" }) },
  { name: "position with missing fields (NaN)", config: () => ({ position: { x: 10 } }) },
  // v, tha
  { name: "v 5", config: () => ({ v: 5 }) },
  { name: "v [-3, -1]", config: () => ({ v: [-3, -1] }) },
  { name: "tha 90", config: () => ({ tha: 90 }) },
  { name: "tha [170, 190]", config: () => ({ tha: [170, 190] }) },
  // alpha, scale
  { name: "alpha 0.5", config: () => ({ alpha: 0.5 }) },
  { name: "alpha [1, 0]", config: () => ({ alpha: [1, 0] }) },
  { name: "alpha [0.7]", config: () => ({ alpha: [0.7] }) },
  { name: "alpha [[0.2, 0.9], 1]", config: () => ({ alpha: [[0.2, 0.9], 1] }) },
  { name: "scale 0.5", config: () => ({ scale: 0.5 }) },
  { name: "scale [0.2, 2]", config: () => ({ scale: [0.2, 2] }) },
  { name: "scale [1.5]", config: () => ({ scale: [1.5] }) },
  // color
  { name: 'color "#ff8800"', config: () => ({ color: "#ff8800" }) },
  { name: 'color ["#ff0000", "#0000ff"]', config: () => ({ color: ["#ff0000", "#0000ff"] }) },
  { name: 'color ["#00ff00"]', config: () => ({ color: ["#00ff00"] }) },
  { name: "color [palette, random]", config: () => ({ color: [["#ff0000", "#00ff00", "#0000ff"], "random"] }) },
  { name: 'color "random"', config: () => ({ color: "random" }) },
  { name: 'color "#f00" (NaN channel)', config: () => ({ color: "#f00" }) },
  // cross
  { name: 'cross "bound"', config: () => ({ cross: "bound", v: [4, 6] }) },
  { name: 'cross "cross"', config: () => ({ cross: "cross", v: [4, 6], life: [4, 6] }) },
  { name: 'cross "none" (no boundary)', config: () => ({ cross: "none", v: [4, 6] }) },
  // random, g, f
  { name: "random 10", config: () => ({ random: 10 }) },
  { name: "random [5, 10] (NaN force)", config: () => ({ random: [5, 10] }) },
  { name: "g 1", config: () => ({ g: 1 }) },
  { name: "g -2", config: () => ({ g: -2 }) },
  { name: "g [1, 2] (NaN force)", config: () => ({ g: [1, 2] }) },
  { name: "f 1", config: () => ({ f: 1 }) },
  { name: "f [3]", config: () => ({ f: [3] }) },
  // rotate: only an untinted image body draws the angle (proton.js:4663)
  { name: "rotate true, body", config: () => ({ rotate: true, body: "a.png" }), shows: { frame: 300, includes: "rotate" } },
  { name: 'rotate "rotate", body', config: () => ({ rotate: "rotate", body: "a.png" }) },
  { name: "rotate 5, body", config: () => ({ rotate: 5, body: "a.png" }) },
  { name: "rotate [30], body", config: () => ({ rotate: [30], body: "a.png" }) },
  { name: "rotate [10, -10], body", config: () => ({ rotate: [10, -10], body: "a.png" }) },
  { name: "rotate without a body (not drawn)", config: () => ({ rotate: [10, -10] }) },
  // emitter: "follow"
  {
    name: "follow, center",
    config: () => ({ emitter: "follow" }),
    run: { beforeFrame: mouseMoves },
    shows: { frame: 300, includes: "arc" },
  },
  {
    name: 'follow, position "all"',
    config: () => ({ emitter: "follow", position: "all", rps: 5 }),
    run: { beforeFrame: mouseMoves },
    shows: { frame: 300, includes: "arc" },
  },
  { name: "follow, no mouse moves", config: () => ({ emitter: "follow" }) },
  // callbacks
  {
    name: "onUpdate, onParticleCreated, onParticleUpdate, onMouseDown",
    config: callbacks,
    run: { beforeFrame: mouseDowns },
    shows: { frame: 300, includes: "update:" },
  },
  {
    name: "onUpdate across a resize (width/height stay the creation size, nothing clears)",
    config: () => ({
      onUpdate(ctx: CanvasRenderingContext2D, width: number, height: number): void {
        ctx.fillStyle = "rgba(0,0,0,0.05)";
        ctx.fillRect(0, 0, width, height);
      },
    }),
    run: { resizeAt: 300, resizeTo: { width: 1000, height: 700 } },
    shows: { frame: 400, includes: "fillRect(0,0,800,600)" },
  },
  {
    name: "onParticleCreated with a body (the image never loads)",
    config: () => ({ body: "a.png", onParticleCreated(): void {} }),
  },
  {
    name: "onParticleCreated sets an image body on a colored particle (tinted drawImage)",
    config: () => ({
      onParticleCreated(_ctx: CanvasRenderingContext2D, particle: CustomParticle): void {
        const image = new Image();
        image.src = "b.png";
        particle.body = image;
      },
    }),
    shows: { frame: 300, includes: "<canvas 16x16>" },
  },
  {
    name: "the spec's combined config",
    config: () => ({
      position: "all",
      rotate: 5,
      random: 10,
      g: 1,
      f: [1, 2],
      color: "random",
      alpha: [1, 0],
      scale: 0.5,
      cross: "bound",
    }),
  },
];

describe("custom parity", () => {
  for (const c of cases) {
    it(c.name, () => {
      const run: ParityRunOptions = { ...BOX, ...c.run };
      const originalLog: string[] = [];
      const portLog: string[] = [];
      expectParity(
        { type: "custom", ...c.props, config: c.config(originalLog) },
        custom,
        { ...c.props, config: asConfig(c.config(portLog)) },
        run,
      );
      expect(portLog).toEqual(originalLog);
      if (c.config === callbacks) expect(originalLog.length).toBeGreaterThanOrEqual(10);
      if (c.shows) {
        const { frame, includes } = c.shows;
        const entries = originalFrameLog({ type: "custom", config: c.config([]) }, run, frame);
        expect(entries.some((entry) => entry.includes(includes))).toBe(true);
      }
    });
  }
});
