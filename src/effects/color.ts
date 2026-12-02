/**
 * The "color" effect: big soft circles that appear across the canvas, shrink and turn opaque while their
 * color drifts toward a random one (particles-bg 2.5.5 `Color`, index.es.js:416-485). particles-bg's
 * default type. `num` is the particles per burst (default 5-7); `color` is ignored, as in the original.
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, Scale } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Life, Mass, Position, Radius } from "../core/initializers";
import { Span, easeOutCubic } from "../core/math";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";

/** The palette (index.es.js:424). */
const COLORS: readonly string[] = ["#529B88", "#CDD180", "#FFFA32", "#FB6255", "#FB4A53", "#FF4E50", "#F9D423"];

/** particles-bg's "color" effect. */
export const color: Effect = {
  name: "color",
  create(env: EffectEnv): EffectRun {
    const { random, width, height, options } = env;
    // createProton, index.es.js:447-467.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.rate = new Rate(random, options.num ? new Span(options.num) : new Span(5, 8), new Span(0.1, 0.25));
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(20, 200));
    emitter.addInitialize(new Life(2, 4));
    // The spawn zone keeps the creation size forever (onResize is empty, index.es.js:444-445).
    emitter.addInitialize(new Position(new RectZone(0, 0, width, height)));
    emitter.addBehaviour(new Alpha(0, 1, easeOutCubic));
    emitter.addBehaviour(new Scale(1, 0, easeOutCubic));
    emitter.addBehaviour(new Color(COLORS, "random"));
    emitter.emit();
    system.addEmitter(emitter);
    system.addRenderer(new CanvasRenderer(env.canvas, env.ctx));
    return {
      frame: (): void => system.update(),
      resize(): void {},
      destroy: (): void => system.destroy(),
    };
  },
};
