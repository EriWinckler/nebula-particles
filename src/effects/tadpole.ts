/**
 * The "tadpole" effect: round heads that drift around the canvas and bounce off its edges, each trailing a
 * tapering tail through its last few positions (particles-bg 2.5.5 `Tadpole`, index.es.js:1270-1424). `num`
 * is the number of tadpoles (one burst, default 50, they never die); `color` is their fill and stroke color
 * (a string, an array to pick from, or `"random"`; default `"#bbb"`). The background is not painted.
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Attraction, Color, CrossZone, RandomDrift } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Mass, Position, Radius, Velocity } from "../core/initializers";
import { Span } from "../core/math";
import type { Particle } from "../core/particle";
import { CanvasRenderer } from "../core/renderer";
import { System } from "../core/system";
import { RectZone } from "../core/zones";

/** The tail keeps at most this many numbers, i.e. 5 points (index.es.js:1331). */
const JOINT_COUNT = 10;
/** A tail point is sampled on every 8th update of a particle, starting with its first (index.es.js:1332). */
const DELAY_TIME = 8;

/**
 * `linearEvaluation` (index.es.js:1387-1398): the line width of tail point `i` (an even array index) out of
 * `l` numbers, from 6 at the head down to 1, truncated toward zero.
 */
function linearEvaluation(i: number, l: number): number {
  if (l <= 2) return 1;
  const max = 6;
  const A = (max - 1) / (2 / l - 1);
  const B = 1 - A;
  const X = (i + 2) / l;
  return (A * X + B) >> 0;
}

/** particles-bg's "tadpole" effect. */
export const tadpole: Effect = {
  name: "tadpole",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, ctx, width, height, options } = env;
    // createProton, index.es.js:1300-1327. The Position zone reads the arguments (the CSS box), the bound
    // zone reads the bitmap size; mount has just assigned one from the other, so they are equal.
    const system = new System();
    const emitter = new Emitter(random);
    emitter.damping = 0.008;
    emitter.rate = new Rate(random, options.num ? options.num : 50);
    emitter.addInitialize(new Mass(1));
    emitter.addInitialize(new Radius(5, 9));
    // Span(1.5) still costs a draw per particle (proton.js:2434): every tadpole starts at 150 px/s.
    emitter.addInitialize(new Velocity(new Span(1.5), new Span(0, 360), "polar"));
    emitter.addInitialize(new Position(new RectZone(0, 0, width, height)));
    // Inert: force 0 and radius 0 never pass its range test (proton.js:2858), but it still runs.
    const attraction = new Attraction({ x: width / 2, y: height / 2 }, 0, 0);
    const bound = new RectZone(0, 0, canvas.width, canvas.height);
    const crossZone = new CrossZone(bound, "bound");
    emitter.addBehaviour(new Color(options.color || "#bbb"));
    // Two arguments are pushed in reverse: crossZone runs before attraction (proton.js:4116-4121).
    emitter.addBehaviour(attraction, crossZone);
    emitter.addBehaviour(new RandomDrift(15, 15, 0.05));
    emitter.emit("once");
    system.addEmitter(emitter);

    // createRenderer, index.es.js:1330-1401: a CanvasRenderer whose three hooks are replaced, so neither
    // the "#ff0000" color default nor drawCircle ever runs.
    const renderer = new CanvasRenderer(canvas, ctx);
    renderer.onProtonUpdate = (): void => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    renderer.onParticleCreated = (particle): void => {
      particle.data.points = [];
      particle.data.index = 0;
    };
    // index.es.js:1352-1360: the newest point goes first; past 5 points the oldest is dropped.
    const fillPointsData = (particle: Particle): void => {
      const points = particle.data.points!;
      points.unshift(particle.p.y);
      points.unshift(particle.p.x);
      if (points.length > JOINT_COUNT) {
        points.pop();
        points.pop();
      }
    };
    // index.es.js:1362-1368. The arc ends at the real Math.PI * 2. `color` is always a string here:
    // Color picked it when the particle was created.
    const drawTadpoleHead = (particle: Particle): void => {
      ctx.fillStyle = particle.color!;
      ctx.beginPath();
      ctx.arc(particle.p.x, particle.p.y, particle.radius, 0, Math.PI * 2, true);
      ctx.closePath();
      ctx.fill();
    };
    // index.es.js:1370-1385: one path from the head through the samples, stroked after every segment
    // (so earlier segments are stroked again at each narrower width).
    const drawTadpoleTail = (particle: Particle): void => {
      ctx.beginPath();
      ctx.strokeStyle = particle.color!;
      ctx.moveTo(particle.p.x, particle.p.y);
      const points = particle.data.points!;
      const l = points.length;
      for (let i = 0; i < l; i += 2) {
        ctx.lineWidth = linearEvaluation(i, l);
        ctx.lineTo(points[i]!, points[i + 1]!);
        ctx.stroke();
      }
    };
    // index.es.js:1345-1350: the tail uses the samples from before this update.
    renderer.onParticleUpdate = (particle): void => {
      drawTadpoleTail(particle);
      if (particle.data.index! % DELAY_TIME === 0) fillPointsData(particle);
      drawTadpoleHead(particle);
      particle.data.index!++;
    };
    system.addRenderer(renderer);

    return {
      frame: (): void => system.update(),
      // onResize, index.es.js:1293-1297: the bound zone follows the canvas, then the renderer re-assigns the
      // size mount already set (proton.js:4592-4595). Particles and their tail points stay where they are.
      resize(w: number, h: number): void {
        bound.width = w;
        bound.height = h;
        renderer.resize(w, h);
      },
      // Unlike the original (no componentWillUnmount, index.es.js:1282-1422), the loop and the system stop.
      destroy: (): void => system.destroy(),
    };
  },
};
