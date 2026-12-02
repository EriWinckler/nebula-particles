/**
 * The "fountain" effect: bursts of colored discs thrown out of a circle at the center, curling sideways,
 * growing and fading out (particles-bg 2.5.5 `Fountain`, index.es.js:1630-1719). `num` is the number of
 * discs per burst (default 4 to 7); `color` is not used.
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, Scale } from "../core/behaviours";
import type { Behaviour, Particle } from "../core/particle";
import { Emitter, Rate } from "../core/emitter";
import { Life, Mass, Position, Radius, Velocity } from "../core/initializers";
import { Span } from "../core/math";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { Vector2D } from "../core/vector";
import { CircleZone } from "../core/zones";

/** The palette (index.es.js:1638). */
const COLORS: readonly string[] = ["#529B88", "#CDD180", "#FFFA32", "#FB6255", "#FB4A53", "#FF4E50", "#F9D423"];

/**
 * `createCustomBehaviour` (index.es.js:1684-1701): an acceleration of `|v|` at the velocity's angle plus
 * 1.57 rad (`3.14 / 2`, not `Math.PI / 2`). For `v = (0, 0)` `getGradient` is `undefined` and the sum is
 * `NaN`, as in the original. The original gives every particle its own `f` vector in `initialize` and
 * overwrites both components before each use, so one scratch vector per effect draws the same.
 */
function curl(): Behaviour {
  const f = 10 * 100;
  const force = new Vector2D(0, 0);
  return {
    initialize(): void {},
    applyBehaviour(particle: Particle): void {
      const length = particle.v.length() / 1000;
      let gradient = particle.v.getGradient() ?? NaN;
      gradient += 3.14 / 2;
      force.x = f * length * Math.cos(gradient);
      force.y = f * length * Math.sin(gradient);
      particle.a.add(force);
    },
  };
}

/** particles-bg's "fountain" effect. */
export const fountain: Effect = {
  name: "fountain",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, width, height, options } = env;
    // createProton, index.es.js:1661-1682. Setup draws: the default Rate (Emitter), this Rate, and emit().
    const system = new System();
    const emitter = new Emitter(random);
    emitter.rate = new Rate(random, options.num ? new Span(options.num) : new Span(4, 8), new Span(0.1, 0.25));
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(20, 200));
    emitter.addInitialize(new Life(2, 4));
    emitter.addInitialize(new Velocity(new Span(4, 7), new Span(0, 360), "polar"));
    // The spawn center is fixed at creation (index.es.js:1671): resizing never moves it.
    emitter.addInitialize(new Position(new CircleZone(width / 2, height / 2, 100)));
    emitter.addBehaviour(new Alpha(1, 0));
    emitter.addBehaviour(new Scale(0.2, 1));
    emitter.addBehaviour(curl());
    emitter.addBehaviour(new Color(COLORS, "random"));
    emitter.emit();
    system.addEmitter(emitter);
    // The default renderer, no hooks replaced (index.es.js:1680-1681).
    system.addRenderer(new CanvasRenderer(canvas, env.ctx));

    return {
      frame: (): void => system.update(),
      // onResize is empty (index.es.js:1658-1659); mount has already resized the canvas.
      resize: (): void => {},
      destroy: (): void => system.destroy(),
    };
  },
};
