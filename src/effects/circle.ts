/**
 * The "circle" effect: big translucent circles drifting and wrapping around the canvas, nudged every
 * half second (particles-bg 2.5.5 `Circle`, index.es.js:1175-1268). `num` is the number of circles (one
 * burst, default 20); `color` is one color or a list to pick from (default: a 7-color palette).
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, CrossZone, RandomDrift } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Mass, Position, Radius, Velocity } from "../core/initializers";
import { Span } from "../core/math";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";

/** The default palette (index.es.js:1183). */
const COLORS: readonly string[] = ["#74b9ff", "#e84393", "#6c5ce7", "#00b894", "#fdcb6e", "#006266", "#1B1464"];

/** particles-bg's "circle" effect. */
export const circle: Effect = {
  name: "circle",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, options } = env;
    // getColor, index.es.js:1240-1251: falsy -> the palette, an array as is, anything else wrapped.
    const colors = options.color ? (Array.isArray(options.color) ? options.color : [options.color]) : COLORS;
    // createProton, index.es.js:1212-1237. The zones read the bitmap size, not the arguments
    // (index.es.js:1222, 1224); mount has just assigned it from the CSS box.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.rate = new Rate(random, options.num || 20);
    emitter.damping = 0.008;
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(30, 600));
    // Span(0.5) still costs a draw per particle (proton.js:2434). Velocity comes before Position here.
    emitter.addInitialize(new Velocity(new Span(0.5), new Span(0, 360), "polar"));
    emitter.addInitialize(new Position(new RectZone(0, 0, canvas.width, canvas.height)));
    const wrap = new RectZone(0, 0, canvas.width, canvas.height);
    emitter.addBehaviour(new CrossZone(wrap, "cross"));
    emitter.addBehaviour(new Alpha(new Span(0.35, 0.55)));
    emitter.addBehaviour(new Color(colors));
    emitter.addBehaviour(new RandomDrift(50, 50, 0.5));
    emitter.emit("once");
    system.addEmitter(emitter);
    const renderer = new CanvasRenderer(canvas, env.ctx);
    system.addRenderer(renderer);

    return {
      frame: (): void => system.update(),
      // onResize, index.es.js:1204-1209: the wrap zone follows the canvas; nothing else moves.
      resize(w: number, h: number): void {
        wrap.width = w;
        wrap.height = h;
        renderer.resize(w, h);
      },
      destroy: (): void => system.destroy(),
    };
  },
};
