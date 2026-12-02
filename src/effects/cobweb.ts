/**
 * The "cobweb" effect: slow dots wrapping around the canvas, joined by lines that fade with distance
 * (particles-bg 2.5.5 `Cobweb`, index.es.js:1065-1173). `num` is the number of dots (one burst, default
 * 100); `color` colors dots and lines (default: `#333` dots, `rgba(3, 3, 3, a)` lines).
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, CrossZone } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Life, Mass, Position, Radius, Velocity } from "../core/initializers";
import { Span } from "../core/math";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";
import { colorPrefix } from "./colors";

/** Dots closer than this many px are joined (index.es.js:1131). */
const R = 140;

/** particles-bg's "cobweb" effect. */
export const cobweb: Effect = {
  name: "cobweb",
  create(env: EffectEnv): EffectRun {
    const { random, width, height, options, ctx } = env;
    // createProton, index.es.js:1100-1123.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.rate = new Rate(random, options.num ? new Span(options.num) : new Span(100), new Span(0.05, 0.2));
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(1, 4));
    emitter.addInitialize(new Life(Infinity));
    emitter.addInitialize(new Position(new RectZone(0, 0, width, height)));
    emitter.addInitialize(new Velocity(new Span(0.3, 0.6), new Span(0, 360), "polar"));
    emitter.addBehaviour(new Alpha(new Span(0.2, 0.9)));
    // Proton's hexToRgb: the default "#333" gives a NaN blue channel, so the dots' fill is invalid in a
    // browser, which keeps the previous fillStyle (the original's look).
    emitter.addBehaviour(new Color(options.color || "#333"));
    const wrap = new RectZone(0, 0, width, height);
    emitter.addBehaviour(new CrossZone(wrap, "cross"));
    emitter.emit("once");
    // Assigned after emit("once") but before the first update (index.es.js:1120).
    emitter.damping = 0;
    system.addEmitter(emitter);

    const renderer = new CanvasRenderer(env.canvas, ctx);
    // createRenderer, index.es.js:1133-1153: after every update, each pair closer than R, i < j.
    // The original parses `color` for every line (index.es.js:1144); the options do not change here, so the
    // `"rgba(r,g,b, "` part is computed once and the stroke strings are the same.
    const linePrefix = colorPrefix(options.color);
    renderer.onProtonUpdateAfter = (): void => {
      const particles = emitter.particles;
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const pA = particles[i]!;
          const pB = particles[j]!;
          const dis = pA.p.distanceTo(pB.p);
          if (dis < R) {
            const alpha = (1 - dis / R) * 0.5;
            ctx.strokeStyle = linePrefix !== null ? linePrefix + alpha + ")" : "rgba(3, 3, 3, " + alpha + ")";
            ctx.beginPath();
            ctx.moveTo(pA.p.x, pA.p.y);
            ctx.lineTo(pB.p.x, pB.p.y);
            ctx.closePath();
            ctx.stroke();
          }
        }
      }
    };
    system.addRenderer(renderer);

    return {
      frame: (): void => system.update(),
      // onResize, index.es.js:1092-1097: the wrap zone follows the canvas; the spawn zone does not.
      resize(w: number, h: number): void {
        wrap.width = w;
        wrap.height = h;
        renderer.resize(w, h);
      },
      destroy: (): void => system.destroy(),
    };
  },
};
