/**
 * The "thick" effect: the 0.1.x engine (src/engine.ts), which matches Proton per frame to ~7e-12 but not
 * draw for draw (it creates particles with 6 draws where Proton uses 10), plus particles-bg's `num` and
 * `color` props (index.es.js:815-820, 842, 879-883).
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { createState, draw, drawWithVeil, resize, step } from "../engine";
import { getColor } from "./colors";

/**
 * `mount`'s default effect. `num` sets the particle count when `count` is not given (falsy `num` keeps the
 * default). `color` sets the canvas background (`onCanvasDidMount`, index.es.js:815-820) and tints the
 * trail veil with particles-bg's 6-digit-only rule: `"#ff0000"` gives `rgba(255,0,0, 0.02)`, anything else
 * `rgba(undefined,undefined,undefined, 0.02)`, which a browser ignores, as it does for the original.
 */
export const thick: Effect = {
  name: "thick",
  create(env: EffectEnv): EffectRun {
    const { canvas, ctx, options, random } = env;
    const nebula = options.count === undefined && options.num ? { ...options, count: options.num } : options;
    const state = createState(env.width, env.height, nebula, random);
    const color = options.color;
    // getColor is only null for a falsy color.
    const veil = color ? getColor(color, state.config.trailAlpha)! : null;
    if (color) canvas.style.backgroundColor = String(color);
    return {
      frame(): void {
        step(state, random);
        if (veil === null) draw(ctx, state);
        else drawWithVeil(ctx, state, veil);
      },
      resize(width: number, height: number): void {
        resize(state, width, height);
      },
      destroy(): void {},
    };
  },
};
