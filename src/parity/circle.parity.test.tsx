// @vitest-environment jsdom
// "circle" against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { circle } from "../effects/circle";
import { expectParity, standardCases } from "./parity";

const box = { seed: 1, frames: 600, width: 800, height: 600 };

describe("circle parity", () => {
  // circle is the one M3 effect that takes an array color (index.es.js:1240-1251).
  for (const c of standardCases([{ name: 'color ["#123456", "#abcdef"]', props: { color: ["#123456", "#abcdef"] }, run: box }])) {
    it(c.name, () => {
      expectParity({ type: "circle", ...c.props }, circle, c.props, c.run);
    });
  }
});
