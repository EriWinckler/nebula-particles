// @vitest-environment jsdom
// "tadpole" against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { tadpole } from "../effects/tadpole";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("tadpole parity", () => {
  // Color picks from an array (one draw), "random" costs a second draw per particle (proton.js:2167-2171,
  // 29-31), and a non-integer num creates ceil(num) particles (proton.js:4209).
  const extra = [
    { name: 'color "random"', props: { color: "random" }, run: box },
    { name: 'color ["#ff0000", "#00ff00", "#0000ff"]', props: { color: ["#ff0000", "#00ff00", "#0000ff"] }, run: box },
    { name: "num 2.5", props: { num: 2.5 }, run: box },
  ];
  for (const c of standardCases(extra)) {
    it(c.name, () => {
      expectParity({ type: "tadpole", ...c.props }, tadpole, c.props, c.run);
    });
  }
});
