// @vitest-environment jsdom
// "color" (particles-bg's default type) against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { color } from "../effects/color";
import { expectParity, standardCases } from "./parity";

describe("color parity", () => {
  for (const c of standardCases()) {
    it(c.name, () => {
      expectParity({ type: "color", ...c.props }, color, c.props, c.run);
    });
  }
});
