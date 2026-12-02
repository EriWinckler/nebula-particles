// @vitest-environment jsdom
// "polygon" against the real particles-bg 2.5.5: 600 frames per case, plus the AC6 3,000-frame run that
// bounds the port's emitter list (spec effect-polygon.md section 7; plan M4).
import Proton from "proton-engine";
import { describe, expect, it } from "vitest";
import { System } from "../core/system";
import { polygon } from "../effects/polygon";
import { firstDivergence } from "../test-utils";
import { runOriginal } from "./original";
import { runPort } from "./port";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("polygon parity", () => {
  const extra = [
    // num 1 takes Rate's `numPan.b === 1` branch for the main emitter and every child (proton.js:2257-2258).
    { name: "num 1", props: { num: 1 }, run: box },
    // Crowded bursts: many spawns in one frame, children appended mid-update.
    { name: "num 30", props: { num: 30 }, run: box },
    // Shrinking: the main "bound" zone keeps 800x600, children spawned later get the live 600x400 "dead" zone.
    {
      name: "default, resized to 600x400 at frame 300",
      props: {},
      run: { ...box, resizeAt: 300, resizeTo: { width: 600, height: 400 } },
    },
    // Child shapes spawning grandchildren (spec section 7: rare, needs room to fall): 14 such spawns here.
    { name: "num 30, 800x4000, 1,200 frames", props: { num: 30 }, run: { ...box, frames: 1200, height: 4000 } },
  ];
  for (const c of standardCases(extra)) {
    it(c.name, () => {
      expectParity({ type: "polygon", ...c.props }, polygon, c.props, c.run);
    });
  }

  // AC6: the original never removes a child emitter (index.es.js:1568, spec section 7); the port drops a
  // spent one. Over 3,000 frames the streams must stay equal while the port's list stays within M + 1,
  // M being the most emitters that hold particles at any frame end of the original.
  it("AC6: 3,000 frames, emitters bounded, stream unchanged", () => {
    const run = { seed: 1, frames: 3000, width: 800, height: 600 };

    const protonUpdate = Proton.prototype.update;
    let originalUpdates = 0;
    let holding = 0;
    let originalEmitters = 0;
    Proton.prototype.update = function (this: InstanceType<typeof Proton>): void {
      protonUpdate.call(this);
      originalUpdates++;
      holding = Math.max(holding, this.emitters.filter((e) => e.particles.length > 0).length);
      originalEmitters = this.emitters.length;
    };
    let original: string[];
    try {
      original = runOriginal({ type: "polygon" }, run);
    } finally {
      Proton.prototype.update = protonUpdate;
    }

    // Sampled when each update starts (the list as the previous frame() left it, after its prune) and when
    // it ends (before this frame's prune: new children and children emptied this frame still listed).
    const systemUpdate = System.prototype.update;
    let portUpdates = 0;
    let portMax = 0;
    let portPeak = 0;
    System.prototype.update = function (this: System): void {
      portUpdates++;
      portMax = Math.max(portMax, this.emitters.length);
      systemUpdate.call(this);
      portPeak = Math.max(portPeak, this.emitters.length);
    };
    let port: string[];
    try {
      port = runPort(polygon, {}, run);
    } finally {
      System.prototype.update = systemUpdate;
    }

    expect(originalUpdates).toBe(run.frames);
    expect(portUpdates).toBe(run.frames);
    expect(firstDivergence(original, port)).toBe(-1);
    expect(portMax).toBeLessThanOrEqual(holding + 1);
    expect(portPeak).toBeLessThanOrEqual(holding + 1);
    expect(originalEmitters).toBeGreaterThan(holding + 1);
  });
});
