// Test-only helpers: the seeded random source and the recording 2D context the parity and golden tests
// compare streams with. Never imported by library code (only by *.test.* files and src/parity/).
import { createHash } from "node:crypto";

/** Seeded PRNG in [0, 1) (mulberry32), so runs are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Serializes one recorded value so that values a canvas treats differently stay distinct: `NaN` vs
 * `"NaN"`, `-0` vs `0`, `Infinity` vs `"Infinity"`, `undefined` vs `null`. Strings are JSON-quoted (no raw
 * newline can appear), numbers and the other primitives are bare. Canvases and images are tagged by
 * their size (and `src`), never by identity, so two runs that create them in a different order still
 * compare equal.
 */
export function serialize(value: unknown): string {
  switch (typeof value) {
    case "number":
      return Object.is(value, -0) ? "-0" : String(value);
    case "string":
      return JSON.stringify(value);
    case "undefined":
      return "undefined";
    case "boolean":
      return String(value);
    case "bigint":
      return `${value}n`;
    case "function":
      return "<function>";
    case "symbol":
      return `<${String(value)}>`;
  }
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(serialize).join(",")}]`;
  if (typeof HTMLCanvasElement !== "undefined" && value instanceof HTMLCanvasElement) {
    return `<canvas ${value.width}x${value.height}>`;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["src"] === "string") {
    return `<img ${JSON.stringify(record["src"])} ${serialize(record["width"])}x${serialize(record["height"])}>`;
  }
  if (ArrayBuffer.isView(value)) return `<${value.constructor.name} ${value.byteLength}>`;
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto === Object.prototype || proto === null) {
    const fields = Object.entries(record).map(([k, v]) => `${JSON.stringify(k)}:${serialize(v)}`);
    return `{${fields.join(",")}}`;
  }
  const ctor = (proto as { constructor?: { name?: string } }).constructor;
  return `<${ctor?.name ?? "object"}>`;
}

/** One method call as a stream entry: `name(arg,arg)`. `f()` and `f(undefined)` differ. */
export function formatCall(name: string, args: readonly unknown[]): string {
  return `${name}(${args.map(serialize).join(",")})`;
}

/** One property set as a stream entry: `prop=value`. */
export function formatSet(prop: string, value: unknown): string {
  return `${prop}=${serialize(value)}`;
}

/** A sha256 over a sequence of entries, fed incrementally (whole runs are never kept in memory). */
export interface StreamHash {
  add(entry: string): void;
  /** Hex digest of every entry added so far; adding may continue afterwards. */
  digest(): string;
}

const FLUSH_AT = 1 << 16;

/** Creates a {@link StreamHash}: entries are newline-terminated and buffered in 64 kB chunks. */
export function createStreamHash(): StreamHash {
  const hash = createHash("sha256");
  let buffer = "";
  return {
    add(entry: string): void {
      buffer += entry + "\n";
      if (buffer.length >= FLUSH_AT) {
        hash.update(buffer);
        buffer = "";
      }
    },
    digest(): string {
      if (buffer) {
        hash.update(buffer);
        buffer = "";
      }
      return hash.copy().digest("hex");
    },
  };
}

/** sha256 of a frame with no entries. */
export const EMPTY_FRAME: string = createStreamHash().digest();

/** Everything recorded for one canvas element. */
export interface CanvasRecorder {
  /** `canvas#<n>`, in the order the canvases first asked for a context. */
  readonly tag: string;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** One hash per completed frame (frame k at index k - 1): the context entries made during that frame. */
  readonly frameHashes: string[];
  /** The literal context entries of the frames listed in `literalFrames` (1-based frame numbers). */
  readonly literal: Map<number, string[]>;
  /**
   * Hash of the whole stream so far: context entries inside and outside frames, plus `canvas.width=`,
   * `canvas.height=` assignments and `style.cssText` changes.
   */
  streamHash(): string;
}

/** A recording session: patches `HTMLCanvasElement.prototype.getContext` until {@link Recording.restore}. */
export interface Recording {
  /** The recorder of `canvas`, created on first use (getContext calls this). */
  recorderFor(canvas: HTMLCanvasElement): CanvasRecorder;
  readonly recorders: readonly CanvasRecorder[];
  /** Starts frame `frame + 1`. Nested begin/end pairs belong to the outermost frame. */
  beginFrame(): void;
  endFrame(): void;
  /** Number of frames begun so far. */
  readonly frame: number;
  /** Puts the original `getContext` back. Idempotent. */
  restore(): void;
}

export interface RecordingOptions {
  /** 1-based frame numbers whose context entries are also kept literally (diagnostics only). */
  literalFrames?: readonly number[];
}

const METHODS: readonly string[] = [
  "arc", "arcTo", "beginPath", "bezierCurveTo", "clearRect", "clip", "closePath", "createConicGradient",
  "createImageData", "createLinearGradient", "createPattern", "createRadialGradient", "drawFocusIfNeeded",
  "drawImage", "ellipse", "fill", "fillRect", "fillText", "getContextAttributes", "getImageData",
  "getLineDash", "getTransform", "isContextLost", "isPointInPath", "isPointInStroke", "lineTo", "measureText",
  "moveTo", "putImageData", "quadraticCurveTo", "rect", "reset", "resetTransform", "restore", "rotate",
  "roundRect", "save", "scale", "setLineDash", "setTransform", "stroke", "strokeRect", "strokeText",
  "transform", "translate",
];

/** The state a 2D context starts with (and returns to when its canvas width/height is assigned). */
const DEFAULT_STATE: Readonly<Record<string, unknown>> = {
  direction: "inherit",
  fillStyle: "#000000",
  filter: "none",
  font: "10px sans-serif",
  fontKerning: "auto",
  globalAlpha: 1,
  globalCompositeOperation: "source-over",
  imageSmoothingEnabled: true,
  imageSmoothingQuality: "low",
  letterSpacing: "0px",
  lineCap: "butt",
  lineDashOffset: 0,
  lineJoin: "miter",
  lineWidth: 1,
  miterLimit: 10,
  shadowBlur: 0,
  shadowColor: "rgba(0, 0, 0, 0)",
  shadowOffsetX: 0,
  shadowOffsetY: 0,
  strokeStyle: "#000000",
  textAlign: "start",
  textBaseline: "alphabetic",
  wordSpacing: "0px",
};

function imageData(width: unknown, height: unknown): ImageData {
  const w = Math.max(0, Math.floor(Math.abs(Number(width)) || 0));
  const h = Math.max(0, Math.floor(Math.abs(Number(height)) || 0));
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4), colorSpace: "srgb" } as ImageData;
}

/**
 * Starts recording: every canvas that asks for a "2d" context gets its own recording context, so
 * Proton's per-particle buffer canvases (proton.js:500) never merge into the main stream.
 */
export function installRecorder(options: RecordingOptions = {}): Recording {
  const literalFrames = new Set(options.literalFrames ?? []);
  const proto = HTMLCanvasElement.prototype;
  const originalGetContext = Object.getOwnPropertyDescriptor(proto, "getContext");
  const widthDesc = Object.getOwnPropertyDescriptor(proto, "width");
  const heightDesc = Object.getOwnPropertyDescriptor(proto, "height");
  const byCanvas = new WeakMap<HTMLCanvasElement, CanvasRecorder>();
  const recorders: CanvasRecorder[] = [];
  let frame = 0;
  let depth = 0;
  const frameEnders: Array<() => void> = [];
  let restored = false;

  function create(canvas: HTMLCanvasElement): CanvasRecorder {
    const stream = createStreamHash();
    const frameHashes: string[] = Array.from({ length: depth > 0 ? frame - 1 : frame }, () => EMPTY_FRAME);
    const literal = new Map<number, string[]>();
    let frameHash: StreamHash | null = null;
    let frameEntries = 0;
    let lastCss: string | null = null;

    function noteStyle(): void {
      const css = canvas.style.cssText;
      if (css !== lastCss) {
        lastCss = css;
        stream.add(formatSet("style.cssText", css));
      }
    }

    function entry(text: string): void {
      stream.add(text);
      if (depth > 0) {
        frameHash ??= createStreamHash();
        frameHash.add(text);
        frameEntries++;
        if (literalFrames.has(frame)) {
          let list = literal.get(frame);
          if (!list) literal.set(frame, (list = []));
          list.push(text);
        }
      }
    }

    let state: Record<string, unknown> = { ...DEFAULT_STATE };
    let stack: Array<Record<string, unknown>> = [];
    let lineDash: unknown[] = [];
    const resetState = (): void => {
      state = { ...DEFAULT_STATE };
      stack = [];
      lineDash = [];
    };

    const gradient = (): CanvasGradient =>
      ({ addColorStop: (...args: unknown[]) => entry(formatCall("gradient.addColorStop", args)) }) as CanvasGradient;

    function result(name: string, args: unknown[]): unknown {
      switch (name) {
        case "save":
          stack.push({ ...state });
          return undefined;
        case "restore":
          state = stack.pop() ?? state;
          return undefined;
        case "reset":
          resetState();
          return undefined;
        case "setLineDash":
          lineDash = Array.isArray(args[0]) ? [...(args[0] as unknown[])] : lineDash;
          return undefined;
        case "getLineDash":
          return [...lineDash];
        case "createLinearGradient":
        case "createRadialGradient":
        case "createConicGradient":
          return gradient();
        case "createPattern":
          return { setTransform: (...a: unknown[]) => entry(formatCall("pattern.setTransform", a)) };
        case "createImageData":
          return typeof args[0] === "object" && args[0] !== null
            ? imageData((args[0] as ImageData).width, (args[0] as ImageData).height)
            : imageData(args[0], args[1]);
        case "getImageData":
          return imageData(args[2], args[3]);
        case "measureText":
          return { width: 0 };
        case "getTransform":
          return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        case "getContextAttributes":
          return { alpha: true, colorSpace: "srgb", desynchronized: false, willReadFrequently: false };
        case "isContextLost":
        case "isPointInPath":
        case "isPointInStroke":
          return false;
        default:
          return undefined;
      }
    }

    const methods = new Map<string, (...args: unknown[]) => unknown>();
    for (const name of METHODS) {
      methods.set(name, (...args: unknown[]) => {
        entry(formatCall(name, args));
        return result(name, args);
      });
    }

    const ctx = new Proxy(
      {},
      {
        get(_target, prop): unknown {
          if (prop === "canvas") return canvas;
          if (typeof prop !== "string") return undefined;
          const method = methods.get(prop);
          if (method) return method;
          if (Object.hasOwn(state, prop)) return state[prop];
          throw new Error(`recording context: unknown member "${prop}" read`);
        },
        set(_target, prop, value): boolean {
          if (typeof prop !== "string") return false;
          entry(formatSet(prop, value));
          state[prop] = value;
          return true;
        },
        has(_target, prop): boolean {
          return prop === "canvas" || (typeof prop === "string" && (methods.has(prop) || Object.hasOwn(state, prop)));
        },
      },
    ) as unknown as CanvasRenderingContext2D;

    // Canvas-level entries (whole stream only): a width/height assignment clears the bitmap and resets
    // the context state, as in a browser.
    for (const [prop, desc] of [["width", widthDesc], ["height", heightDesc]] as const) {
      Object.defineProperty(canvas, prop, {
        configurable: true,
        enumerable: true,
        get(this: HTMLCanvasElement): unknown {
          return desc?.get?.call(this);
        },
        set(this: HTMLCanvasElement, value: unknown): void {
          noteStyle();
          stream.add(formatSet(`canvas.${prop}`, value));
          desc?.set?.call(this, value);
          resetState();
        },
      });
    }
    const style = canvas.style;
    const cssDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(style) as object, "cssText");
    if (cssDesc?.set) {
      Object.defineProperty(style, "cssText", {
        configurable: true,
        get(this: CSSStyleDeclaration): unknown {
          return cssDesc.get?.call(this);
        },
        set(this: CSSStyleDeclaration, value: unknown): void {
          cssDesc.set?.call(this, value);
          noteStyle();
        },
      });
    }
    noteStyle();

    const recorder: CanvasRecorder = {
      tag: `canvas#${recorders.length}`,
      canvas,
      ctx,
      frameHashes,
      literal,
      streamHash(): string {
        noteStyle();
        return stream.digest();
      },
    };
    frameEnders.push(() => {
      frameHashes.push(frameEntries > 0 && frameHash ? frameHash.digest() : EMPTY_FRAME);
      frameHash = null;
      frameEntries = 0;
      noteStyle();
    });
    recorders.push(recorder);
    byCanvas.set(canvas, recorder);
    return recorder;
  }

  function recorderFor(canvas: HTMLCanvasElement): CanvasRecorder {
    return byCanvas.get(canvas) ?? create(canvas);
  }

  Object.defineProperty(proto, "getContext", {
    configurable: true,
    writable: true,
    value: function getContext(this: HTMLCanvasElement, kind: string): CanvasRenderingContext2D | null {
      return kind === "2d" ? recorderFor(this).ctx : null;
    },
  });

  return {
    recorderFor,
    recorders,
    beginFrame(): void {
      if (depth++ === 0) frame++;
    },
    endFrame(): void {
      if (depth === 0) throw new Error("recording: endFrame without beginFrame");
      if (--depth === 0) for (const end of frameEnders) end();
    },
    get frame(): number {
      return frame;
    },
    restore(): void {
      if (restored) return;
      restored = true;
      if (originalGetContext) Object.defineProperty(proto, "getContext", originalGetContext);
      else Reflect.deleteProperty(proto, "getContext");
    },
  };
}

/** Index of the first frame where two hash arrays differ (length counts), or -1 when equal. */
export function firstDivergence(a: readonly string[], b: readonly string[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}
