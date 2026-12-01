import { createState, draw, resize, step } from "./engine";
import type { NebulaOptions, NebulaState } from "./engine";

export interface MountOptions extends NebulaOptions {
  /** Do not animate when the user prefers reduced motion. Default true. */
  respectReducedMotion?: boolean;
  /** Random source in [0, 1). Default `Math.random`; pass a seeded one for reproducible runs. */
  random?: () => number;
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
  const { respectReducedMotion = true, random = Math.random, ...nebula } = options;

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

  let state: NebulaState | null = null;
  let frameId = 0;
  let destroyed = false;
  let paused = false;
  let documentVisible = typeof document === "undefined" || !document.hidden;
  let onScreen = true;

  /** Sizes the canvas to its CSS box; returns false while that box is empty. */
  function measure(): boolean {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return false;
    if (state) {
      if (width === state.width && height === state.height) return true;
      // Setting the size clears the bitmap, as the original does.
      canvas.width = width;
      canvas.height = height;
      resize(state, width, height);
    } else {
      canvas.width = width;
      canvas.height = height;
      state = createState(width, height, nebula, random);
    }
    return true;
  }

  function frame(): void {
    frameId = 0;
    if (state || measure()) {
      step(state!, random);
      draw(ctx!, state!);
    }
    schedule();
  }

  function schedule(): void {
    const shouldRun = !destroyed && !paused && documentVisible && onScreen;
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
    if (state) measure();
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
