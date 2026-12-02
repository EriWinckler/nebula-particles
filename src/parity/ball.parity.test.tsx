// @vitest-environment jsdom
// "ball" against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { ball } from "../effects/ball";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("ball parity", () => {
  const extra = [
    // num 1 takes Rate's `numPan.b === 1` branch (one draw, always 1 ball; proton.js:2257-2258).
    { name: "num 1", props: { num: 1 }, run: box },
    // Crowded bursts: many collisions and several floor deaths in one frame (one coalesced mini burst).
    { name: "num 30", props: { num: 30 }, run: box },
    // Shrinking: the zones keep 800x600 while the veil and the dead check read the live 600x400.
    {
      name: "default, resized to 600x400 at frame 300",
      props: {},
      run: { ...box, resizeAt: 300, resizeTo: { width: 600, height: 400 } },
    },
  ];
  for (const c of standardCases(extra)) {
    it(c.name, () => {
      expectParity({ type: "ball", ...c.props }, ball, c.props, c.run);
    });
  }
});
