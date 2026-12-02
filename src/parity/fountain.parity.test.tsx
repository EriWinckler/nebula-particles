// @vitest-environment jsdom
// "fountain" against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { fountain } from "../effects/fountain";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("fountain parity", () => {
  // num 1 takes Rate's `numPan.b === 1` branch (one draw, always 1 particle; proton.js:2257-2258).
  for (const c of standardCases([{ name: "num 1", props: { num: 1 }, run: box }])) {
    it(c.name, () => {
      expectParity({ type: "fountain", ...c.props }, fountain, c.props, c.run);
    });
  }
});
