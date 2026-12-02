/**
 * The "polygon" effect: bursts of translucent polygons and discs thrown upward from the center, falling,
 * shrinking and bouncing off the edges; a big one about to die breaks into small ones of its color
 * (particles-bg 2.5.5 `Polygon`, index.es.js:1426-1628). `num` is the number of shapes per burst (default
 * 4 to 8), for the center and for every break-up; `color` is not used.
 */
import type { Effect, EffectEnv, EffectRun } from "../effect";
import { Alpha, Color, CrossZone, Gravity, Rotate, Scale } from "../core/behaviours";
import { Emitter, Rate } from "../core/emitter";
import { Life, Mass, Radius, Velocity } from "../core/initializers";
import { degreeTransform, randomAToB, Span } from "../core/math";
import type { Behaviour, Particle } from "../core/particle";
import { BaseRenderer, System } from "../core/system";
import { RectZone } from "../core/zones";

/** The main emitter's palette (index.es.js:1426); children take their parent's entry. */
const COLOR: readonly string[] = ["#f6b93b", "#18dcff", "#cd84f1", "#ED4C67", "#ffffff", "#b71540", "#32ff7e", "#ff3838"];

/** `createEmitter`'s options (index.es.js:1524-1540); the rest of the original's keys are constant here. */
interface EmitterOptions {
  x: number;
  y: number;
  /** Children only: the upper end of their Radius span. */
  radius?: number;
  mainEmitter?: boolean;
  color: string | readonly string[];
  zone: "bound" | "dead";
  once: boolean;
  alpha: number;
  gravity: number;
}

/** particles-bg's "polygon" effect. */
export const polygon: Effect = {
  name: "polygon",
  create(env: EffectEnv): EffectRun {
    const { random, canvas, ctx, options } = env;
    // createProton, index.es.js:1466-1471: the renderer is added before any emitter.
    const system = new System();
    const renderer = new BaseRenderer();
    // Full clear at the live size every frame (index.es.js:1478-1480).
    renderer.onProtonUpdate = (): void => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    // index.es.js:1482-1484: one draw, 3..9 corners (7 and more draw a disc).
    renderer.onParticleCreated = (particle: Particle): void => {
      particle.data.count = randomAToB(random, 3, 10, true);
    };
    // index.es.js:1486-1502: rotated about its center by its heading (truncated pi), fill only.
    renderer.onParticleUpdate = (particle: Particle): void => {
      ctx.save();
      ctx.globalAlpha = particle.alpha;
      // Always a palette hex string: the Color behaviour set it (proton.js:3558-3563).
      ctx.fillStyle = particle.color!;
      ctx.translate(particle.p.x, particle.p.y);
      ctx.rotate(degreeTransform(particle.rotation));
      ctx.translate(-particle.p.x, -particle.p.y);
      ctx.beginPath();
      drawPolygon(particle, particle.data.count!);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    };
    system.addRenderer(renderer);

    /**
     * `drawPolygon` (index.es.js:1506-1519): the real `Math.PI` here, evaluated left to right; `count + 1`
     * points, the last one only near the first.
     */
    function drawPolygon(particle: Particle, count: number): void {
      const { p, radius } = particle;
      if (count >= 7) {
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2, true);
      } else {
        for (let i = 0; i <= count; i++) {
          const x = p.x + radius * Math.cos(((Math.PI / 180) * 360) / count * i);
          const y = p.y + radius * Math.sin(((Math.PI / 180) * 360) / count * i);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
    }

    /**
     * `createEmitter` (index.es.js:1524-1569). Three draws: the default Rate, this Rate and `emit`. The
     * zone reads the live bitmap size at this call, so children spawned after a resize get the new size.
     */
    function createEmitter(opts: EmitterOptions): void {
      const emitter = new Emitter(random);
      const num = options.num ? new Span(options.num) : new Span(4, 9);
      emitter.rate = new Rate(random, num, new Span(1.6, 2.2));
      const radiusInit = opts.mainEmitter ? new Radius(10, 110) : new Radius(3, opts.radius);
      emitter.addInitialize(new Mass(1));
      emitter.addInitialize(radiusInit);
      emitter.addInitialize(new Life(3, 6));
      emitter.addInitialize(new Velocity(new Span(4, 6), new Span(-90, 90), "polar"));
      emitter.addBehaviour(new Alpha(opts.alpha, 0.2));
      emitter.addBehaviour(new Color(opts.color));
      emitter.addBehaviour(new Scale(1, 0.3));
      emitter.addBehaviour(new Rotate());
      emitter.addBehaviour(new Gravity(opts.gravity));
      emitter.addBehaviour(customDead);
      emitter.addBehaviour(new CrossZone(new RectZone(0, 0, canvas.width, canvas.height), opts.zone));
      emitter.p.x = opts.x;
      emitter.p.y = opts.y;
      if (opts.once) emitter.emit("once");
      else emitter.emit();
      system.addEmitter(emitter);
    }

    /**
     * `customDeadBehaviour` (index.es.js:1582-1611): once a shape has shrunk to a third of its size while
     * still 5 px or more, it spawns a child emitter at its position, at most twice (on consecutive frames).
     * The child bursts on the next update. One object for every emitter, as the original's are identical.
     */
    const customDead: Behaviour = {
      initialize(particle: Particle): void {
        particle.data.oldRadius = particle.radius;
        particle.data.emitterCount = 0;
      },
      applyBehaviour(particle: Particle): void {
        if (particle.radius < 5) return;
        if (particle.data.emitterCount! >= 2) return;
        if (particle.radius <= (1 / 3) * particle.data.oldRadius!) {
          particle.data.emitterCount!++;
          createEmitter({
            x: particle.p.x,
            y: particle.p.y,
            radius: particle.radius * (1 / 2),
            alpha: 0.5,
            gravity: 5,
            color: particle.color!,
            once: true,
            zone: "dead",
          });
        }
      },
    };

    // onCanvasInited, index.es.js:1441-1453: centered on the CSS box it was given.
    createEmitter({
      x: env.width / 2,
      y: env.height / 2,
      mainEmitter: true,
      color: COLOR,
      zone: "bound",
      once: false,
      alpha: 0.85,
      gravity: 3.5,
    });

    return {
      frame(): void {
        system.update();
        // Leak fix (plan D2): the original keeps every spent child forever (expireEmitter is never called,
        // index.es.js:1568). A child whose single burst is done ("none") and whose shapes are all gone
        // draws nothing and draws no random number, so dropping it leaves the output unchanged. Splice
        // order is kept: the survivors' update order is the draw and random order.
        const emitters = system.emitters;
        for (let i = emitters.length - 1; i >= 0; i--) {
          const emitter = emitters[i]!;
          if (emitter.totalTime === "none" && emitter.particles.length === 0) emitter.destroy();
        }
      },
      // onResize is empty (index.es.js:1463-1464); mount has already resized the canvas.
      resize: (): void => {},
      destroy: (): void => system.destroy(),
    };
  },
};
