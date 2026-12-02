/**
 * The contract between `mount` and an effect. An effect is an opaque object (`color`, `cobweb`, `thick`,
 * ...) that `mount` runs with its lifecycle: it creates the effect once the canvas has a size, calls
 * `frame()` once per animation frame and `resize()` after it resized the canvas, and `destroy()` once.
 */
import type { MountOptions } from "./mount";

/** The particles-bg effect names (its `type` prop), which are also the effect export names. */
export type EffectName =
  | "color"
  | "ball"
  | "lines"
  | "thick"
  | "circle"
  | "cobweb"
  | "polygon"
  | "square"
  | "tadpole"
  | "fountain"
  | "custom";

/** What an effect receives when `mount` creates it. */
export interface EffectEnv {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** The CSS box (and canvas bitmap) size at creation, never 0. */
  readonly width: number;
  readonly height: number;
  /** The only randomness source an effect may use. */
  readonly random: () => number;
  /** The options `mount` was called with (`num`, `color`, ...). */
  readonly options: Readonly<MountOptions>;
  /** Adds an event listener that `mount` removes on `destroy()`. */
  listen<K extends keyof WindowEventMap>(
    target: Window | HTMLCanvasElement,
    type: K,
    listener: (event: WindowEventMap[K]) => void,
  ): void;
}

/** A running effect. */
export interface EffectRun {
  /** One step of the original: exactly one `proton.update()` (0.0167 s), drawing included. */
  frame(): void;
  /** Called after `mount` assigned the new canvas size (which cleared the bitmap). */
  resize(width: number, height: number): void;
  /** Releases what the effect holds; `mount` removes the `listen` listeners itself. */
  destroy(): void;
}

/** An effect for `mount(canvas, { effect })` and `<NebulaParticles effect={...} />`. */
export interface Effect {
  readonly name: EffectName;
  /** Builds the effect's state, consuming its setup draws, without drawing anything. */
  create(env: EffectEnv): EffectRun;
}
