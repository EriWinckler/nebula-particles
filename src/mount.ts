import type { Effect, EffectEnv, EffectRun } from "./effect";
import type { NebulaOptions } from "./engine";
import { thick } from "./effects/thick";
import type { CustomConfig } from "./effects/custom";

export interface MountOptions extends NebulaOptions {
  /** Do not animate when the user prefers reduced motion. Default true. */
  respectReducedMotion?: boolean;
  /** Random source in [0, 1). Default `Math.random`; pass a seeded one for reproducible runs. */
  random?: () => number;
  /** The effect to run (`color`, `cobweb`, ...). Default `thick`, the 0.1.x effect. */
  effect?: Effect;
  /**
   * particles-bg's `num`: particles per burst for color, ball, polygon and fountain; the total for thick,
   * lines, circle, cobweb and tadpole; square draws two bursts of `num`, so 2 x `num` rectangles. 0 or absent
   * keeps the effect's default. For thick, `count` wins. Ignored by custom (see `config.num`).
   */
  num?: number;
  /** particles-bg's `color`; what it colors depends on the effect (thick: canvas background and trail veil). */
  color?: string | string[];
  /** particles-bg's `config`, read only by the `custom` effect. */
  config?: CustomConfig;
}

export interface NebulaHandle {
  /** Stops the loop and removes every listener and observer. The handle is unusable afterwards. */
  destroy(): void;
  pause(): void;
  resume(): void;
}

const INERT: NebulaHandle = { destroy() {}, pause() {}, resume() {} };

/**
 * Runs the effect on `canvas`. The canvas pixel size follows its CSS box (no devicePixelRatio scaling,
 * as in the original), one frame is one fixed step per animation frame, and the loop pauses while the
 * document is hidden or the canvas is off screen.
 */
export function mount(canvas: HTMLCanvasElement, options: MountOptions = {}): NebulaHandle {
  // A shallow copy, as 0.1.1 took one: effects read the options after mount() returns (at their first
  // sized frame, or every frame), and a caller mutating its object afterwards must not reach them.
  options = { ...options };
  const { respectReducedMotion = true, random = Math.random, effect = thick } = options;

  if (
    respectReducedMotion &&
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return INERT;
  }
  // A decorative effect must never break its page: a browser or extension that refuses a 2D
  // context (returns null or throws) just gets no animation.
  let ctx: CanvasRenderingContext2D | null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    return INERT;
  }
  if (!ctx) return INERT;

  let run: EffectRun | null = null;
  let width = 0;
  let height = 0;
  let frameId = 0;
  let destroyed = false;
  let inFrame = false;
  /** The previous frame threw. A second throw in a row stops the loop for good. */
  let failed = false;
  let broken = false;
  let paused = false;
  let documentVisible = typeof document === "undefined" || !document.hidden;
  let onScreen = true;

  const listeners: Array<[EventTarget, string, EventListener]> = [];
  const env: EffectEnv = {
    canvas,
    ctx,
    width: 0,
    height: 0,
    random,
    options,
    listen(target, type, listener): void {
      target.addEventListener(type, listener as EventListener);
      listeners.push([target, type, listener as EventListener]);
    },
  };

  /** Sizes the canvas to its CSS box; returns false while that box is empty. */
  function measure(): boolean {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return false;
    if (run && w === width && h === height) return true;
    // Setting the size clears the bitmap, as the original does.
    canvas.width = width = w;
    canvas.height = height = h;
    if (run) run.resize(w, h);
    else run = effect.create({ ...env, width: w, height: h });
    return true;
  }

  function frame(): void {
    frameId = 0;
    // No size yet: wait for the next frame. A create() that throws stops the loop here (no retry).
    if (!run && !measure()) {
      schedule();
      return;
    }
    // The next frame is requested even when this one throws (a custom callback is user code), as the
    // original's RAFManager.tick requests it before running its callbacks; but an error that repeats on the
    // next frame is persistent, and the loop stops rather than rethrow it on every frame into the host's
    // error reporting. A destroy() called from inside the frame takes the run down only once the frame has
    // unwound, so no loop iterates a torn-down system.
    inFrame = true;
    let threw = true;
    try {
      run!.frame();
      threw = false;
    } finally {
      inFrame = false;
      if (threw && failed) broken = true;
      failed = threw;
      if (destroyed) destroyRun();
      else schedule();
    }
  }

  function destroyRun(): void {
    run?.destroy();
    run = null;
  }

  function schedule(): void {
    const shouldRun = !destroyed && !broken && !paused && documentVisible && onScreen;
    if (shouldRun && frameId === 0) frameId = requestAnimationFrame(frame);
    else if (!shouldRun && frameId !== 0) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
  }

  const onVisibility = (): void => {
    documentVisible = !document.hidden;
    schedule();
  };
  const onResize = (): void => {
    if (run) measure();
  };

  let resizeObserver: ResizeObserver | undefined;
  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(canvas);
  } else {
    window.addEventListener("resize", onResize);
  }

  let intersectionObserver: IntersectionObserver | undefined;
  if (typeof IntersectionObserver === "function") {
    intersectionObserver = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) {
        onScreen = last.isIntersecting;
        schedule();
      }
    });
    intersectionObserver.observe(canvas);
  }

  document.addEventListener("visibilitychange", onVisibility);
  schedule();

  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      schedule();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const [target, type, listener] of listeners) target.removeEventListener(type, listener);
      listeners.length = 0;
      if (!inFrame) destroyRun();
    },
    pause(): void {
      paused = true;
      schedule();
    },
    resume(): void {
      paused = false;
      schedule();
    },
  };
}
