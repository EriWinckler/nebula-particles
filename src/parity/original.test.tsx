// @vitest-environment jsdom
// The oracle itself: runOriginal records the real particles-bg and leaves nothing behind between runs.
// The cases run in file order and later ones compare with earlier results (one case per `it`).
import RAFManager from "raf-manager";
import { describe, expect, it } from "vitest";
import { EMPTY_FRAME, firstDivergence } from "../test-utils";
import { originalFrameLog, runOriginal } from "./original";
import type { ParityRunOptions } from "./original";

const BOX: ParityRunOptions = { seed: 1, frames: 600, width: 800, height: 600 };
const SHORT: ParityRunOptions = { ...BOX, frames: 200 };
const results: Record<string, string[]> = {};

describe("runOriginal", () => {
  it("records 600 cobweb frames, none empty, and leaves RAFManager idle", () => {
    const hashes = runOriginal({ type: "cobweb" }, BOX);
    expect(hashes).toHaveLength(600);
    expect(hashes).not.toContain(EMPTY_FRAME);
    expect(new Set(hashes).size).toBeGreaterThan(590);
    expect(RAFManager.animations).toHaveLength(0);
    expect(RAFManager.state).toBe("stop");
    results["cobweb"] = hashes;
  });

  it("records tadpole after cobweb", () => {
    const hashes = runOriginal({ type: "tadpole" }, SHORT);
    expect(hashes).toHaveLength(200);
    expect(hashes).not.toContain(EMPTY_FRAME);
    results["tadpole"] = hashes;
  });

  it("gives cobweb the same stream after tadpole as when it ran first", () => {
    expect(firstDivergence(runOriginal({ type: "cobweb" }, BOX), results["cobweb"]!)).toBe(-1);
  });

  it("gives tadpole the same stream after tadpole, cobweb, tadpole", () => {
    expect(firstDivergence(runOriginal({ type: "tadpole" }, SHORT), results["tadpole"]!)).toBe(-1);
  });

  it("depends on the seed", () => {
    expect(firstDivergence(runOriginal({ type: "cobweb" }, { ...SHORT, seed: 2 }), results["cobweb"]!)).toBe(0);
  });

  it("resizes between frame resizeAt - 1 and resizeAt", () => {
    const hashes = runOriginal({ type: "cobweb" }, { ...SHORT, resizeAt: 50, resizeTo: { width: 1000, height: 700 } });
    expect(hashes).toHaveLength(200);
    expect(firstDivergence(hashes, results["cobweb"]!)).toBe(49);
  });

  it("returns a frame's literal entries for diagnostics", () => {
    const log = originalFrameLog({ type: "cobweb" }, { ...BOX, frames: 3 }, 2);
    expect(log.length).toBeGreaterThan(100);
    expect(log[0]).toMatch(/^clearRect\(/);
  });
});
