// @vitest-environment jsdom
// "cobweb" against the real particles-bg 2.5.5, 600 frames per case.
import { describe, it } from "vitest";
import { cobweb } from "../effects/cobweb";
import { expectParity, standardCases } from "./parity";

describe("cobweb parity", () => {
  for (const c of standardCases()) {
    it(c.name, () => {
      expectParity({ type: "cobweb", ...c.props }, cobweb, c.props, c.run);
    });
  }
});
