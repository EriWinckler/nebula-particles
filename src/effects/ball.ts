/**
 * The "ball" effect: bursts of colored balls thrown up and to the right, falling under gravity, bouncing
 * off the edges and off each other; a big ball that hits the floor bursts into small balls of its color,
 * all over a translucent veil (particles-bg 2.5.5 `Ball`, index.es.js:283-415). `num` is the number of
 * balls per burst (default 4 to 8); `color` tints the veil (6-digit hex only, as the original).
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Collision, Color, CrossZone, Gravity, Scale } from "../core/behaviours";
import type { Behaviour, Particle } from "../core/particle";
import { Emitter, Rate } from "../core/emitter";
import { Life, Mass, Radius, Velocity } from "../core/initializers";
import { Span } from "../core/math";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";
import { getColor } from "./colors";

/** The main emitter's palette (index.es.js:330). */
const COLORS: readonly string[] = ["#36aaf3", "#fd769c", "#94ff22", "#ffa545", "#ffffff"];

/** particles-bg's "ball" effect. */
export const ball: Effect = {
  name: "ball",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, ctx, options } = env;
    // createProton, index.es.js:315-348. It reads the bitmap size, not its width/height arguments; mount
    // has just assigned the bitmap from the CSS box. Setup draws: the default Rate (Emitter), this Rate,
    // and emit(); the mini emitter's two follow below.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.rate = new Rate(random, options.num ? new Span(options.num) : new Span(4, 9), new Span(0.8, 1.3));
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(1, 50));
    emitter.addInitialize(new Life(5, 6));
    emitter.addInitialize(new Velocity(new Span(5, 8), new Span(30, 70), "polar"));
    emitter.addBehaviour(new Alpha(1, 0));
    emitter.addBehaviour(new Color(COLORS));
    emitter.addBehaviour(new Scale(0.7, 1));
    emitter.addBehaviour(new Gravity(3));
    emitter.addBehaviour(new Collision(emitter));
    // customDeadBehaviour, index.es.js:351-365: a ball bigger than 9 px that touches the live canvas
    // bottom bursts (the mini emitter fires on the next frame) and dies after this frame's draw.
    const customDead: Behaviour = {
      initialize(): void {},
      applyBehaviour(particle: Particle): void {
        if (particle.p.y + particle.radius >= canvas.height) {
          if (particle.radius > 9) {
            miniEmitting(particle);
            particle.dead = true;
          }
        }
      },
    };
    emitter.addBehaviour(customDead);
    // The zone keeps the size it had here: resizing never moves the walls (index.es.js:311-312, 335).
    emitter.addBehaviour(new CrossZone(new RectZone(0, 0, canvas.width, canvas.height), "bound"));
    emitter.p.x = Math.min(500, Math.max(canvas.width / 2 - 400, 50));
    emitter.p.y = canvas.height / 2 + 50;
    emitter.emit();
    system.addEmitter(emitter);

    // The veil replaces the clear (index.es.js:342-347). `color` is read on every frame in the original;
    // the options do not change here.
    const renderer = new CanvasRenderer(canvas, ctx);
    renderer.onProtonUpdate = (): void => {
      ctx.fillStyle = getColor(options.color, 0.2) || "rgba(255, 255, 255, 0.2)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };
    system.addRenderer(renderer);

    // createMiniEmitter, index.es.js:367-387: added after the main emitter, so it updates first each
    // frame (proton.js:1350-1355). Its radius and color are re-targeted before every burst.
    const mini = new Emitter(random);
    mini.rate = new Rate(random, new Span(3, 6), new Span(1, 2));
    const miniRadius = new Radius();
    const miniColor = new Color("#ffffff");
    mini.addInitialize(new Mass(1));
    mini.addInitialize(miniRadius);
    mini.addInitialize(new Life(0.5, 1));
    mini.addInitialize(new Velocity(new Span(1.5, 3), new Span(0, 70, true), "polar"));
    mini.addBehaviour(new Alpha(1, 0));
    mini.addBehaviour(miniColor);
    mini.addBehaviour(new Gravity(4));
    mini.addBehaviour(new Collision(mini));
    mini.addBehaviour(new CrossZone(new RectZone(0, 0, canvas.width, canvas.height), "bound"));
    system.addEmitter(mini);

    /**
     * miniEmitteing, index.es.js:390-397: one draw (`rate.init`). Several floor hits in one frame each
     * overwrite the burst's radius, color and position, so the last one processed wins.
     */
    function miniEmitting(particle: Particle): void {
      miniRadius.reset(particle.radius * 0.05, particle.radius * 0.2);
      // Always a string: the Color behaviour set it (proton.js:3557-3560).
      miniColor.reset(particle.color!);
      mini.p.x = particle.p.x;
      mini.p.y = particle.p.y;
      mini.emit("once");
    }

    return {
      frame: (): void => system.update(),
      // onResize is empty (index.es.js:311-312); mount has already resized the canvas.
      resize: (): void => {},
      destroy: (): void => system.destroy(),
    };
  },
};
