// @vitest-environment jsdom
// "square" against the real particles-bg 2.5.5, 600 frames per case. Its preEmit(2) burst is set up in
// create() and drawn from frame 1 on, together with the second burst the first update emits.
import { describe, it } from "vitest";
import { square } from "../effects/square";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("square parity", () => {
  for (const c of standardCases([
    // num 1 takes Rate's other branch (`numPan.b === 1`, proton.js:2257-2258).
    { name: "num 1", props: { num: 1 }, run: box },
    // A shrink parks the particles right of the new zone at x = -150 - r for good (spec section 2.8).
    { name: "shrunk to 500x400 at frame 300", props: {}, run: { ...box, resizeAt: 300, resizeTo: { width: 500, height: 400 } } },
  ])) {
    it(c.name, () => {
      expectParity({ type: "square", ...c.props }, square, c.props, c.run);
    });
  }
});
