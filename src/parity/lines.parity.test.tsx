// @vitest-environment jsdom
// "lines" against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { lines } from "../effects/lines";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("lines parity", () => {
  for (const c of standardCases([
    // num 1 takes Rate's other branch (`numPan.b === 1`, proton.js:2257-2258).
    { name: "num 1", props: { num: 1 }, run: box },
    { name: "shrunk to 500x400 at frame 300", props: {}, run: { ...box, resizeAt: 300, resizeTo: { width: 500, height: 400 } } },
  ])) {
    it(c.name, () => {
      expectParity({ type: "lines", ...c.props }, lines, c.props, c.run);
    });
  }
});
