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
