// Test-only: runs the original and the port with the same arguments and compares their per-frame hashes.
// On a divergence it re-runs both with that frame kept literally and reports the first differing entry.
import { expect } from "vitest";
import type { Effect } from "../effect";
import type { MountOptions } from "../mount";
import { EMPTY_FRAME, firstDivergence } from "../test-utils";
import { originalFrameLog, runOriginal } from "./original";
import type { ParityRunOptions } from "./original";
import { portFrameLog, runPort } from "./port";

/** The first `context` entries around index `at` of both logs, side by side. */
function describeDivergence(original: string[], port: string[], frame: number): string {
  let at = 0;
  while (at < original.length && at < port.length && original[at] === port[at]) at++;
  const from = Math.max(0, at - 3);
  const lines = [`frame ${frame}: first differing entry #${at} (original ${original.length} entries, port ${port.length})`];
  for (let i = from; i < Math.min(at + 4, Math.max(original.length, port.length)); i++) {
    lines.push(`${i === at ? ">" : " "} #${i}\n    original: ${original[i] ?? "<none>"}\n    port:     ${port[i] ?? "<none>"}`);
  }
  return lines.join("\n");
}

/**
 * Asserts that `<ParticlesBg {...props} />` and `mount(canvas, { ...options, effect })` draw the same
 * stream, frame by frame, and that the run actually drew something.
 */
export function expectParity(
  props: Record<string, unknown>,
  effect: Effect,
  options: MountOptions,
  run: ParityRunOptions,
): void {
  const original = runOriginal(props, run);
  const port = runPort(effect, options, run);
  const at = firstDivergence(original, port);
  if (at >= 0) {
    const frame = at + 1;
    const message =
      at < Math.min(original.length, port.length)
        ? describeDivergence(originalFrameLog(props, run, frame), portFrameLog(effect, options, run, frame), frame)
        : `frame counts differ: original ${original.length}, port ${port.length}`;
    expect.fail(message);
  }
  expect(port).toHaveLength(run.frames);
  expect(port.filter((h) => h !== EMPTY_FRAME).length).toBeGreaterThan(run.frames / 2);
}

/** One parity case: the particles-bg props (besides `type`) and the run arguments. */
export interface ParityCase {
  name: string;
  props: { num?: number; color?: string | string[] };
  run: ParityRunOptions;
}

const FRAMES = 600;

/**
 * The plan's M3 case list (not a cross product): default, `num: 7`, `color: "#ff8800"`, `color: "#333"` at
 * 800x600 seed 1; default at 390x844 seeds 2 and 3; default resized to 1000x700 at frame 300.
 */
export function standardCases(extra: readonly ParityCase[] = []): ParityCase[] {
  const box = { seed: 1, frames: FRAMES, width: 800, height: 600 };
  return [
    { name: "default, 800x600, seed 1", props: {}, run: box },
    { name: "num 7", props: { num: 7 }, run: box },
    { name: 'color "#ff8800"', props: { color: "#ff8800" }, run: box },
    { name: 'color "#333"', props: { color: "#333" }, run: box },
    { name: "default, 390x844, seed 2", props: {}, run: { seed: 2, frames: FRAMES, width: 390, height: 844 } },
    { name: "default, 390x844, seed 3", props: {}, run: { seed: 3, frames: FRAMES, width: 390, height: 844 } },
    {
      name: "default, resized to 1000x700 at frame 300",
      props: {},
      run: { ...box, resizeAt: 300, resizeTo: { width: 1000, height: 700 } },
    },
    ...extra,
  ];
}
