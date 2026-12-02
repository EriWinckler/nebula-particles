/**
 * Private core: the `Proton` object of Proton 4.2.1 (proton.js:1184-1466), as particles-bg drives it: one
 * fixed 0.0167 s step per `update()` (`_fps` is "auto" and `USE_CLOCK` false, proton.js:1314-1327).
 */
import type { Emitter } from "./emitter";
import { Pool } from "./particle";
import type { Particle } from "./particle";

/** `Proton.DEFAULT_INTERVAL` (proton.js:1464): the step of every update. */
export const DT = 0.0167;

/**
 * The renderer hooks Proton's events reach (`BaseRenderer`, proton.js:4458-4573). Proton registers one
 * closure per event that calls the hook by name at dispatch time, so a hook assigned later still runs.
 */
export interface RendererHooks {
  onProtonUpdate(): void;
  onProtonUpdateAfter(): void;
  onEmitterAdded(emitter: Emitter): void;
  onEmitterRemoved(emitter: Emitter): void;
  onParticleCreated(particle: Particle): void;
  onParticleUpdate(particle: Particle): void;
  onParticleDead(particle: Particle): void;
}

/** A hook that receives a particle. */
export type ParticleHook = "onParticleCreated" | "onParticleUpdate" | "onParticleDead";

/** `BaseRenderer` (proton.js:4458-4573) with every hook a no-op; `CustomRenderer` (proton.js:5446-5459) is this. */
export class BaseRenderer implements RendererHooks {
  parent: System | null = null;

  /** `init` (proton.js:4514-4526). */
  init(system: System): void {
    this.parent = system;
  }

  /** `remove` (proton.js:4537-4549). */
  remove(): void {
    this.parent = null;
  }

  onProtonUpdate(): void {}
  onProtonUpdateAfter(): void {}
  onEmitterAdded(_emitter: Emitter): void {}
  onEmitterRemoved(_emitter: Emitter): void {}
  onParticleCreated(_particle: Particle): void {}
  onParticleUpdate(_particle: Particle): void {}
  onParticleDead(_particle: Particle): void {}
}

/** The `Proton` object: emitters, renderers, one shared particle pool. */
export class System {
  readonly emitters: Emitter[] = [];
  readonly renderers: BaseRenderer[] = [];
  /** Shared by every emitter of this system (proton.js:1218), so they recycle each other's particles. */
  readonly pool: Pool = new Pool();

  /** `addRenderer` (proton.js:1243-1246). */
  addRenderer(renderer: BaseRenderer): void {
    renderer.init(this);
    this.renderers.push(renderer);
  }

  /** `addEmitter` (proton.js:1275-1280): only renderers added before it see `EMITTER_ADDED`. */
  addEmitter(emitter: Emitter): void {
    this.emitters.push(emitter);
    emitter.parent = this;
    let i = this.renderers.length;
    while (i--) this.renderers[i]!.onEmitterAdded(emitter);
  }

  /** `removeEmitter` (proton.js:1294-1300), with an index guard (Proton splices index -1). */
  removeEmitter(emitter: Emitter): void {
    const index = this.emitters.indexOf(emitter);
    if (index > -1) this.emitters.splice(index, 1);
    emitter.parent = null;
    let i = this.renderers.length;
    while (i--) this.renderers[i]!.onEmitterRemoved(emitter);
  }

  /**
   * `EventDispatcher.dispatchEvent` (proton.js:1104-1124) for a particle event: last-registered renderer
   * first. Renderer handlers return nothing, so Proton's truthy short-circuit never applies.
   */
  dispatch(hook: ParticleHook, particle: Particle): void {
    let i = this.renderers.length;
    while (i--) this.renderers[i]![hook](particle);
  }

  /**
   * `update` (proton.js:1311-1331): `PROTON_UPDATE`, every emitter last to first (an emitter added during
   * the loop waits for the next update, proton.js:1350-1355), then `PROTON_UPDATE_AFTER`.
   */
  update(): void {
    let i = this.renderers.length;
    while (i--) this.renderers[i]!.onProtonUpdate();
    let e = this.emitters.length;
    while (e--) this.emitters[e]!.update(DT);
    i = this.renderers.length;
    while (i--) this.renderers[i]!.onProtonUpdateAfter();
  }

  /** `destroy` (proton.js:1419-1438): pool, emitters (last to first), then renderers. */
  destroy(): void {
    this.pool.destroy();
    let e = this.emitters.length;
    while (e--) this.emitters[e]?.destroy();
    this.emitters.length = 0;
    let i = this.renderers.length;
    while (i--) this.renderers[i]!.remove();
    this.renderers.length = 0;
  }
}
