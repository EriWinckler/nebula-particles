"use client";

// createElement, not JSX: the automatic runtime's `react/jsx-runtime` import does not resolve under Node ESM or
// webpack 5 against React 16.14/17 (no `exports` map, so the extensionless subpath fails); scripts/check-size.mjs
// rejects it in the build.
import { createElement, useEffect, useRef } from "react";
import type { CSSProperties, ReactElement } from "react";
import { ball, circle, cobweb, color, custom, fountain, lines, mount, polygon, square, tadpole, thick } from "./index.js";
import type { CustomConfig, Effect, MountOptions } from "./index.js";

/** Props of `<NebulaParticles>`: the `mount` options (`effect`, `num`, `color`, `config`, ...) plus the canvas's. */
export interface NebulaParticlesProps extends MountOptions {
  className?: string;
  style?: CSSProperties;
}

/** Renders one `<canvas aria-hidden="true">` and runs the effect on it. Options are read once, at mount. */
export function NebulaParticles(props: NebulaParticlesProps): ReactElement {
  const { className, style, ...options } = props;
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const handle = mount(ref.current!, options);
    return () => handle.destroy();
    // Options are read once at mount, by design: the empty dependency list is intentional.
  }, []);

  return createElement("canvas", { ref, "aria-hidden": "true", className, style });
}

/** Props of `<ParticlesBg>`, particles-bg 2.5.5's component (index.es.js:1720-1823). */
export interface ParticlesBgProps {
  /**
   * The effect: `"color"`, `"ball"`, `"lines"`, `"thick"`, `"circle"`, `"cobweb"`, `"polygon"`, `"square"`,
   * `"tadpole"`, `"fountain"`, `"custom"` or `"random"`, in any case. Anything else (or none) is `"color"`.
   */
  type?: string;
  /** Particles per burst or in total, depending on the effect (see the README). Ignored by `"custom"`. */
  num?: number;
  /** What it colors depends on the effect. Ignored by `"custom"`. */
  color?: string | string[];
  /** `true`: an absolute full-size layer behind the content (`z-index: -1`); an object: styles merged in. */
  bg?: boolean | CSSProperties;
  /** The `"custom"` effect's configuration. */
  config?: CustomConfig;
  /** Random source in [0, 1), also used for the `"random"` pick. Default `Math.random`. */
  random?: () => number;
}

/**
 * `Rand` with ParticlesBg's weights (index.es.js:82-109, 1739-1752): cumulative `(a, b]` intervals over a
 * total of 1.54, scanned in order; a value matching none (only 0) picks the first, `color`.
 */
function pickRandom(value: number): Effect {
  const weights = [0.25, 0.2, 0.2, 0.16, 0.18, 0.04, 0.1, 0.08, 0.18, 0.15];
  const effects = [color, ball, lines, thick, circle, cobweb, polygon, square, tadpole, fountain];
  let total = 0;
  for (const weight of weights) total += weight;
  let a = 0;
  for (let i = 0; i < weights.length; i++) {
    const b = a + weights[i]! / total;
    if (value <= b && value > a) return effects[i]!;
    a = b;
  }
  return color;
}

const TYPES = ["color", "ball", "lines", "thick", "circle", "cobweb", "polygon", "square", "tadpole", "fountain", "custom", "random"];

/** The case the switch below lands on: `String(type).toLowerCase()`, anything unknown being `"color"`. */
function typeKey(type: unknown): string {
  const key = String(type).toLowerCase();
  return TYPES.includes(key) ? key : "color";
}

/** `getBgParticles` (index.es.js:1756-1810): the switch on `String(type).toLowerCase()`. */
function effectFor(key: string, random: () => number): Effect {
  switch (key) {
    case "ball":
      return ball;
    case "lines":
      return lines;
    case "thick":
      return thick;
    case "circle":
      return circle;
    case "cobweb":
      return cobweb;
    case "polygon":
      return polygon;
    case "square":
      return square;
    case "tadpole":
      return tadpole;
    case "fountain":
      return fountain;
    case "custom":
      return custom;
    case "random":
      return pickRandom(random());
    default:
      return color;
  }
}

/** Canvas's `getStyle` (index.es.js:228-245). */
function bgStyle(bg: ParticlesBgProps["bg"]): CSSProperties {
  const style: CSSProperties = { width: "100%", height: "100%" };
  if (bg === true) Object.assign(style, { position: "absolute", zIndex: -1, top: 0, left: 0 });
  else if (bg && typeof bg === "object") Object.assign(style, bg);
  return style;
}

/**
 * A drop-in for particles-bg's `<ParticlesBg type num color bg config />`, on this package's runtime (paused
 * when hidden or off screen, nothing under reduced motion). A `type` naming another effect starts it on a fresh
 * canvas, as particles-bg renders a different component; the other props are read when an effect starts.
 * `type="random"` draws one value from `random` then, and a re-render never picks again.
 */
export function ParticlesBg(props: ParticlesBgProps): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = typeKey(props.type);

  useEffect(() => {
    const { num, color: tint, config, random = Math.random } = props;
    const effect = effectFor(key, random);
    // Custom gets only `config` (index.es.js:1797-1799); Thick's own default is 150 (index.es.js:842).
    const options: MountOptions =
      effect === custom
        ? { effect, config, random }
        : { effect, num: effect === thick ? num || 150 : num, color: tint, random };
    const handle = mount(ref.current!, options);
    return () => handle.destroy();
    // Only a change of effect restarts it; other props are read when it starts, by design (see NebulaParticles).
  }, [key]);

  const style = bgStyle(props.bg);
  return createElement("canvas", { key, ref, "aria-hidden": "true", className: "particles-bg-canvas-self", style });
}
