/**
 * The "square" effect: translucent rectangles in a fixed palette rising from the bottom edge and wrapping
 * around (particles-bg 2.5.5 `Square`, index.es.js:942-1063). `num` is the size of each of its two bursts
 * (default 50, so 100 rectangles); `color` is not used.
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, CrossZone } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Mass, Position, Radius, Velocity } from "../core/initializers";
import { degreeTransform, randomAToB, Span } from "../core/math";
import { BaseRenderer, System } from "../core/system";
import { LineZone, RectZone } from "../core/zones";

/** The fixed palette (index.es.js:950); `color` is never read. */
const COLORS: readonly string[] = ["#fad390", "#81ecec", "#ffffff", "#badc58", "#f9ca24", "#FEA47F"];

/** How far outside the canvas the wrap zone reaches on every side (index.es.js:993). */
const DIS = 150;

/** particles-bg's "square" effect. */
export const square: Effect = {
  name: "square",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, ctx, options } = env;
    // createProton, index.es.js:981-1006. The zones read the bitmap size (index.es.js:991, 994); mount has
    // just assigned it from the CSS box.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.rate = new Rate(random, options.num ? options.num : 50);
    emitter.damping = 0;
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(4, 70));
    // Span(0) still costs a draw per particle: every rectangle moves straight up.
    emitter.addInitialize(new Velocity(new Span(2, 10), new Span(0), "polar"));
    emitter.addInitialize(new Position(new LineZone(0, canvas.height, canvas.width, canvas.height)));
    const wrap = new RectZone(-DIS, -DIS, canvas.width + 2 * DIS, canvas.height + 2 * DIS);
    emitter.addBehaviour(new CrossZone(wrap, "cross"));
    emitter.addBehaviour(new Alpha(new Span(0.1, 0.55)));
    emitter.addBehaviour(new Color(COLORS));
    emitter.emit("once");
    system.addEmitter(emitter);

    // createRenderer, index.es.js:1008-1045: a CustomRenderer. Its onParticleCreated (one draw for `h`)
    // is attached before preEmit, as in the original.
    const renderer = new BaseRenderer();
    renderer.onParticleCreated = (particle): void => {
      particle.data.w = particle.radius || 60;
      particle.data.h = randomAToB(random, 100, 200, "int");
    };
    system.addRenderer(renderer);

    // index.es.js:1005: 119 updates of 0.0167 s; the first burst is born at update 60 and has moved 60
    // steps by frame 1, which emits the second burst (totalTime is "once" again). The original also draws
    // these updates, but its first frame clears them before they are seen, so create() does not draw
    // (the drawing hooks are attached below, after it).
    emitter.preEmit(2);

    renderer.onProtonUpdate = (): void => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    renderer.onParticleUpdate = (particle): void => {
      const w = particle.data.w!;
      const h = particle.data.h!;
      ctx.save();
      ctx.globalAlpha = particle.alpha;
      // Always a string: Color picked it from the palette.
      ctx.fillStyle = particle.color!;
      ctx.translate(particle.p.x, particle.p.y);
      ctx.rotate(degreeTransform(particle.rotation));
      ctx.translate(-particle.p.x, -particle.p.y);
      ctx.beginPath();
      ctx.rect(particle.p.x - w / 2, particle.p.y - h / 2, w, h);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    };

    return {
      frame: (): void => system.update(),
      // onResize, index.es.js:973-979: the wrap zone follows the canvas (its corner stays at -150, -150);
      // the CustomRenderer's resize is empty (proton.js:4528-4529). The spawn line and particles stay put.
      resize(w: number, h: number): void {
        wrap.width = w + 2 * DIS;
        wrap.height = h + 2 * DIS;
      },
      destroy: (): void => system.destroy(),
    };
  },
};
