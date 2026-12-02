/**
 * The "lines" effect: particles burst from the center in every direction and wander, each drawing its
 * path as a thin line in its own random color over a slowly fading veil (particles-bg 2.5.5 `Lines`,
 * index.es.js:687-797). `num` is the number of particles (one burst, default 250); `color` sets the
 * canvas background and tints the veil (6-digit hex only, as the original).
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Attraction, Color, CrossZone, RandomDrift } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Mass, Radius, Velocity } from "../core/initializers";
import { Span } from "../core/math";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";
import { getColor } from "./colors";

/** particles-bg's "lines" effect. */
export const lines: Effect = {
  name: "lines",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, ctx, width, height, options } = env;
    // onCanvasDidMount, index.es.js:701-705 (set at creation here, as thick does: plan B-05).
    if (options.color) canvas.style.backgroundColor = String(options.color);
    // createProton, index.es.js:728-755.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.damping = 0.008;
    emitter.rate = new Rate(random, options.num ? options.num : 250);
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(4));
    emitter.addInitialize(new Velocity(new Span(1.5), new Span(0, 360), "polar"));
    // Inert: force 0 and radius 0 never pass its range test (proton.js:2858), but it still runs.
    const attraction = new Attraction({ x: width / 2, y: height / 2 }, 0, 0);
    // The zone reads the bitmap size (index.es.js:744); mount has just assigned it from the CSS box.
    const wrap = new RectZone(0, 0, canvas.width, canvas.height);
    const crossZone = new CrossZone(wrap, "cross");
    emitter.addBehaviour(new Color("random"));
    // Two arguments are pushed in reverse: crossZone runs before attraction (proton.js:4116-4121).
    emitter.addBehaviour(attraction, crossZone);
    emitter.addBehaviour(new RandomDrift(10, 10, 0.05));
    emitter.p.x = canvas.width / 2;
    emitter.p.y = canvas.height / 2;
    emitter.emit("once");
    system.addEmitter(emitter);

    // createRenderer, index.es.js:758-779: a 2% veil instead of the clear, and each particle's last
    // step as a line. `color` is read on every frame in the original; the options do not change here
    // (mount copies them), so the veil is computed once.
    const veil = getColor(options.color, 0.02) || "rgba(0, 0, 0, 0.02)";
    const renderer = new CanvasRenderer(canvas, ctx);
    renderer.onProtonUpdate = (): void => {
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };
    renderer.onParticleUpdate = (particle): void => {
      ctx.beginPath();
      // Always a string: onParticleCreated defaulted it (proton.js:4603-4609).
      ctx.strokeStyle = particle.color!;
      ctx.lineWidth = 1;
      ctx.moveTo(particle.old.p.x, particle.old.p.y);
      ctx.lineTo(particle.p.x, particle.p.y);
      ctx.closePath();
      ctx.stroke();
    };
    system.addRenderer(renderer);

    return {
      frame: (): void => system.update(),
      // onResize, index.es.js:722-726: the wrap zone follows the canvas, then the renderer re-assigns the
      // size mount already set (proton.js:4592-4595). The emitter and the particles stay where they are.
      resize(w: number, h: number): void {
        wrap.width = w;
        wrap.height = h;
        renderer.resize(w, h);
      },
      destroy: (): void => system.destroy(),
    };
  },
};
