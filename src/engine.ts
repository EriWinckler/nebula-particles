/**
 * Pure particle engine: no DOM, no timers. Physics constants and the integration order come from
 * Proton 4.2.1 (see THIRD_PARTY_NOTICES.md); the line numbers cited below refer to its `build/proton.js`.
 * The visual behavior is modeled on the "thick" effect of particles-bg 2.5.5 (`dist/index.es.js`).
 */

/** Fixed step in seconds (`Proton.DEFAULT_INTERVAL`, proton.js:1464; `Proton.USE_CLOCK` is false, so `update` passes it, proton.js:1327). One frame is one step, whatever the refresh rate. */
const DT = 0.0167;
/** `Proton.MEASURE` (proton.js:1453): velocities, forces and drift are authored in 1:100 units. */
const MEASURE = 100;
const TWO_PI = Math.PI * 2;

export interface NebulaOptions {
  /** Number of particles. Default: `particleCount(width, height)` of the canvas. */
  count?: number;
  /** Base particle radius in px. Default 8. The drawn radius oscillates between 50% and 100% of it. */
  radius?: number;
  /** Initial speed range in px/s. Default [10, 50]. */
  speed?: [number, number];
  /** Particles start inside a circle of this radius at the canvas center. Default 100. */
  spawnRadius?: number;
  /** Per-particle hue offset range, in degrees. Default [1, 120]. */
  hueRange?: [number, number];
  /** HSL saturation in percent. Default 80. */
  saturation?: number;
  /** HSL lightness in percent. Default 50. */
  lightness?: number;
  /** Particle alpha, 0 to 1. Default 0.75. */
  alpha?: number;
  /** Alpha of the black veil painted over the previous frame (the trails). Default 0.02. */
  trailAlpha?: number;
  /** Pull toward a moving point. Default `{ force: 3, radius: 200 }`. */
  attraction?: { force?: number; radius?: number };
  /** Push away from a moving point. Default `{ force: 3, radius: 300, offsetY: -100 }`. */
  repulsion?: { force?: number; radius?: number; offsetY?: number };
  /** Random impulses: up to +-x and +-y (1:100 units), at most once per `delay` seconds. Default `{ x: 20, y: 15, delay: 0.15 }`. */
  drift?: { x?: number; y?: number; delay?: number };
  /** Fraction of velocity lost per step. Default 0.008. */
  damping?: number;
  /** Frames between the attraction/repulsion targets jumping to random points. Default 200. */
  retargetEvery?: number;
}

export interface NebulaParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Accumulated acceleration for the current step; cleared by the integrator. */
  ax: number;
  ay: number;
  /** Seconds since the last drift impulse (Proton keeps this per particle, `data.time`). */
  driftTime: number;
  /** Hue offset, fixed per particle (`data.begin`). */
  begin: number;
  /** Radius phase in radians, `+= 0.01` per frame (`data.tha`). */
  tha: number;
}

export interface NebulaState {
  width: number;
  height: number;
  particles: NebulaParticle[];
  /** Shared hue counter, `+= 1` per frame. */
  hue: number;
  /** Frames stepped so far. */
  frame: number;
  attractionTarget: { x: number; y: number };
  repulsionTarget: { x: number; y: number };
  config: ResolvedConfig;
}

interface ResolvedConfig {
  radius: number;
  speed: [number, number];
  hueRange: [number, number];
  saturation: number;
  lightness: number;
  alpha: number;
  trailAlpha: number;
  attractionForce: number;
  attractionRadius: number;
  repulsionForce: number;
  repulsionRadius: number;
  driftX: number;
  driftY: number;
  driftDelay: number;
  damping: number;
  retargetEvery: number;
}

/** Default count: 150 on a 1280x900 canvas or larger, scaled by area below that, never under 30. */
export function particleCount(width: number, height: number): number {
  return Math.max(30, Math.round(150 * Math.min(1, (width * height) / (1280 * 900))));
}

function between(rand: () => number, a: number, b: number): number {
  return a + rand() * (b - a);
}

export function createState(
  width: number,
  height: number,
  options: NebulaOptions,
  rand: () => number,
): NebulaState {
  const config: ResolvedConfig = {
    radius: options.radius ?? 8,
    speed: options.speed ?? [10, 50],
    hueRange: options.hueRange ?? [1, 120],
    saturation: options.saturation ?? 80,
    lightness: options.lightness ?? 50,
    alpha: options.alpha ?? 0.75,
    trailAlpha: options.trailAlpha ?? 0.02,
    attractionForce: options.attraction?.force ?? 3,
    attractionRadius: options.attraction?.radius ?? 200,
    repulsionForce: options.repulsion?.force ?? 3,
    repulsionRadius: options.repulsion?.radius ?? 300,
    driftX: options.drift?.x ?? 20,
    driftY: options.drift?.y ?? 15,
    driftDelay: options.drift?.delay ?? 0.15,
    damping: options.damping ?? 0.008,
    retargetEvery: options.retargetEvery ?? 200,
  };
  const spawnRadius = options.spawnRadius ?? 100;
  const count = options.count ?? particleCount(width, height);
  const cx = width / 2;
  const cy = height / 2;

  const particles: NebulaParticle[] = [];
  for (let i = 0; i < count; i++) {
    // Velocity, polar form: Polar2D getX = r sin(tha), getY = -r cos(tha) (proton.js:2046-2054),
    // r = span * MEASURE (proton.js:2428, 2431-2436), tha a uniform 0-360 degrees span.
    const speed = between(rand, config.speed[0], config.speed[1]);
    const heading = rand() * TWO_PI;
    // Position, CircleZone.getPosition (proton.js:5618-5626): uniform angle, uniform radius (not uniform area).
    const angle = rand() * TWO_PI;
    const distance = rand() * spawnRadius;
    particles.push({
      x: cx + distance * Math.cos(angle),
      y: cy + distance * Math.sin(angle),
      vx: speed * Math.sin(heading),
      vy: -speed * Math.cos(heading),
      ax: 0,
      ay: 0,
      driftTime: 0,
      begin: between(rand, config.hueRange[0], config.hueRange[1]),
      tha: rand() * TWO_PI,
    });
  }

  return {
    width,
    height,
    particles,
    hue: 0,
    frame: 0,
    attractionTarget: { x: cx, y: cy },
    repulsionTarget: { x: cx, y: cy + (options.repulsion?.offsetY ?? -100) },
    config,
  };
}

/**
 * Proton `Attraction.applyBehaviour` (proton.js:2850-2866): the pull is the unit vector toward the target,
 * scaled by `1 - d^2 / radius^2` and by the force; nothing outside the radius or on top of the target.
 * `Repulsion` is the same behavior with the force negated (proton.js:3753).
 */
function pull(
  p: NebulaParticle,
  target: { x: number; y: number },
  force: number,
  radius: number,
): void {
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const lengthSq = dx * dx + dy * dy;
  const radiusSq = radius * radius;
  if (lengthSq > 0.00004 && lengthSq < radiusSq) {
    const k = ((1 - lengthSq / radiusSq) * force) / Math.sqrt(lengthSq);
    p.ax += dx * k;
    p.ay += dy * k;
  }
}

/**
 * One fixed frame (dt 0.0167), in Proton's order (`Proton.update`, proton.js:1311-1330, then
 * `Emitter.integrate`, proton.js:4167-4190), which runs for each particle, last to first:
 *   1. behaviours, in the order Proton ends up with: CrossZone, Repulsion, Attraction, RandomDrift
 *      (Emitter.addBehaviour pushes its arguments in reverse, proton.js:4110-4120; Color only sets an
 *      unused color, the renderer overrides it);
 *   2. integration (Integration.eulerIntegrate, proton.js:1165-1181): `v += a*dt`, `p += v_old*dt`,
 *      then `v *= 1 - damping`, then `a = 0` (mass is 1);
 * with the shared `hue += 1` and each particle's `tha += 0.01` done before drawing, as the renderer does,
 * and the target jump last (`Thick.renderProton`, index.es.js:916-927), so it first affects the next frame.
 */
export function step(state: NebulaState, rand: () => number): void {
  const c = state.config;
  const keep = 1 - c.damping;
  const driftX = c.driftX * MEASURE;
  const driftY = c.driftY * MEASURE;
  const radius = c.radius;
  const { width, height, particles } = state;

  state.hue += 1;

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]!;

    // CrossZone "cross" on RectZone(0, 0, width, height) (proton.js:5725-5728): leave one edge, re-enter on
    // the opposite one, with the particle radius as margin, only if still moving outward.
    if (p.x + radius < 0 && p.vx <= 0) p.x = width + radius;
    else if (p.x - radius > width && p.vx >= 0) p.x = -radius;
    if (p.y + radius < 0 && p.vy <= 0) p.y = height + radius;
    else if (p.y - radius > height && p.vy >= 0) p.y = -radius;

    pull(p, state.repulsionTarget, -c.repulsionForce * MEASURE, c.repulsionRadius);
    pull(p, state.attractionTarget, c.attractionForce * MEASURE, c.attractionRadius);

    // RandomDrift (proton.js:2942-2956): a per-particle timer, an impulse in [-d, d] on each axis once it
    // reaches the delay (0.0167 accumulates to 0.1503 after 9 frames, so every 9th).
    p.driftTime += DT;
    if (p.driftTime >= c.driftDelay) {
      p.ax += between(rand, -driftX, driftX);
      p.ay += between(rand, -driftY, driftY);
      p.driftTime = 0;
    }

    const vx = p.vx;
    const vy = p.vy;
    p.vx = (vx + p.ax * DT) * keep;
    p.vy = (vy + p.ay * DT) * keep;
    p.x += vx * DT;
    p.y += vy * DT;
    p.ax = 0;
    p.ay = 0;

    p.tha += 0.01;
  }

  if (state.frame % c.retargetEvery === 0) {
    state.attractionTarget.x = rand() * width;
    state.attractionTarget.y = rand() * height;
    state.repulsionTarget.x = rand() * width;
    state.repulsionTarget.y = rand() * height;
  }
  state.frame++;
}

/** The CrossZone follows the canvas; the targets and the particles stay where they are (`Thick.onResize`). */
export function resize(state: NebulaState, width: number, height: number): void {
  state.width = width;
  state.height = height;
}

/** Drawn radius: `r * 1/4 * cos(tha) + r * 3/4`, so between 50% and 100% of the base radius (index.es.js:895). */
export function drawnRadius(state: NebulaState, particle: NebulaParticle): number {
  return state.config.radius * 0.25 * Math.cos(particle.tha) + state.config.radius * 0.75;
}

/** Trail veil first, then the particles last to first, as Proton updates them. Never passes a canvas color. */
export function draw(ctx: CanvasRenderingContext2D, state: NebulaState): void {
  drawWithVeil(ctx, state, `rgba(0, 0, 0, ${state.config.trailAlpha})`);
}

/**
 * `draw` with the veil's fill given (the thick effect's `color` option tints it, index.es.js:881).
 * Internal: the package entry does not re-export it.
 */
export function drawWithVeil(ctx: CanvasRenderingContext2D, state: NebulaState, veil: string): void {
  const c = state.config;
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, state.width, state.height);

  const { particles } = state;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]!;
    ctx.beginPath();
    ctx.fillStyle = `hsla(${(p.begin + state.hue) % 360},${c.saturation}%,${c.lightness}%,${c.alpha})`;
    ctx.arc(p.x, p.y, drawnRadius(state, p), 0, TWO_PI, true);
    ctx.closePath();
    ctx.fill();
  }
}
