// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { EMPTY_FRAME, createStreamHash, firstDivergence, formatCall, formatSet, installRecorder, serialize } from "./test-utils";
import type { Recording } from "./test-utils";

describe("serialize", () => {
  it("keeps NaN, -0, Infinity and undefined apart from their look-alikes", () => {
    expect(serialize(NaN)).toBe("NaN");
    expect(serialize("NaN")).toBe('"NaN"');
    expect(serialize(-0)).toBe("-0");
    expect(serialize(0)).toBe("0");
    expect(serialize(Infinity)).toBe("Infinity");
    expect(serialize("Infinity")).toBe('"Infinity"');
    expect(serialize(undefined)).toBe("undefined");
    expect(serialize("undefined")).toBe('"undefined"');
    expect(serialize(null)).toBe("null");
    expect(serialize([1, NaN, "a"])).toBe('[1,NaN,"a"]');
  });

  it("distinguishes an undefined argument from a missing one, and a call from a set", () => {
    expect(formatCall("fill", [])).toBe("fill()");
    expect(formatCall("fill", [undefined])).toBe("fill(undefined)");
    expect(formatCall("arc", [1, -0, 3])).toBe("arc(1,-0,3)");
    expect(formatSet("fillStyle", "rgba(51,3,NaN, 1)")).toBe('fillStyle="rgba(51,3,NaN, 1)"');
  });

  it("tags canvases and images by size and src, not identity", () => {
    const a = document.createElement("canvas");
    a.width = 4;
    a.height = 2;
    expect(serialize(a)).toBe("<canvas 4x2>");
    expect(serialize({ src: "x.png", width: 8, height: 8 })).toBe('<img "x.png" 8x8>');
  });
});

describe("createStreamHash", () => {
  it("equals one sha256 over the newline-terminated entries, however they are chunked", () => {
    const entries = Array.from({ length: 20_000 }, (_, i) => formatCall("arc", [i, i / 3, NaN]));
    const stream = createStreamHash();
    for (const e of entries) stream.add(e);
    const whole = createHash("sha256").update(entries.map((e) => e + "\n").join("")).digest("hex");
    expect(stream.digest()).toBe(whole);
    // digest() does not end the stream.
    stream.add("fill()");
    expect(stream.digest()).not.toBe(whole);
  });

  it("depends on entry order and boundaries", () => {
    const h = (...entries: string[]): string => {
      const s = createStreamHash();
      for (const e of entries) s.add(e);
      return s.digest();
    };
    expect(h("a", "b")).not.toBe(h("b", "a"));
    expect(h("ab")).not.toBe(h("a", "b"));
    expect(h()).toBe(EMPTY_FRAME);
  });

  it("reports the first diverging frame", () => {
    expect(firstDivergence(["a", "b"], ["a", "b"])).toBe(-1);
    expect(firstDivergence(["a", "b"], ["a", "c"])).toBe(1);
    expect(firstDivergence(["a"], ["a", "b"])).toBe(1);
  });
});

describe("installRecorder", () => {
  let recording: Recording | undefined;
  afterEach(() => recording?.restore());

  it("hashes only in-frame context calls per frame, one recorder per canvas", () => {
    recording = installRecorder({ literalFrames: [2] });
    const main = document.createElement("canvas");
    const buffer = document.createElement("canvas");
    const ctx = main.getContext("2d")!;
    ctx.fillStyle = "red"; // outside any frame: whole stream only

    recording.beginFrame();
    ctx.fillRect(0, 0, 1, 1);
    recording.endFrame();

    recording.beginFrame();
    ctx.fillStyle = "rgba(1,2,NaN, 1)";
    ctx.fill();
    buffer.getContext("2d")!.arc(1, 2, 3, 0, 1); // created mid-frame 2
    recording.endFrame();

    const r = recording.recorderFor(main);
    const b = recording.recorderFor(buffer);
    expect(r.tag).toBe("canvas#0");
    expect(b.tag).toBe("canvas#1");
    expect(r.ctx).toBe(ctx);
    expect(r.frameHashes).toHaveLength(2);
    expect(b.frameHashes).toEqual([EMPTY_FRAME, expect.any(String)]);
    expect(b.frameHashes[1]).not.toBe(EMPTY_FRAME);
    expect(r.literal.get(2)).toEqual(['fillStyle="rgba(1,2,NaN, 1)"', "fill()"]);
    expect(r.literal.has(1)).toBe(false);

    const one = createStreamHash();
    one.add("fillRect(0,0,1,1)");
    expect(r.frameHashes[0]).toBe(one.digest());
  });

  it("records canvas size and style in the whole stream, and a size assignment resets the context state", () => {
    recording = installRecorder();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const before = recording.recorderFor(canvas).streamHash();
    ctx.fillStyle = "red";
    ctx.save();
    canvas.width = 300;
    expect(canvas.width).toBe(300);
    expect(ctx.fillStyle).toBe("#000000");
    expect(ctx.globalCompositeOperation).toBe("source-over");
    const sized = recording.recorderFor(canvas).streamHash();
    expect(sized).not.toBe(before);
    canvas.style.backgroundColor = "red"; // not through the cssText setter
    expect(recording.recorderFor(canvas).streamHash()).not.toBe(sized);
  });

  it("does not dedupe repeated sets, and throws on members a 2D context does not have", () => {
    recording = installRecorder({ literalFrames: [1] });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    recording.beginFrame();
    ctx.lineWidth = 2;
    ctx.lineWidth = 2;
    recording.endFrame();
    expect(recording.recorderFor(canvas).literal.get(1)).toEqual(["lineWidth=2", "lineWidth=2"]);
    expect(() => (ctx as unknown as { fooBar(): void }).fooBar()).toThrow(/unknown member/);
  });

  it("puts the original getContext back on restore", () => {
    const original = HTMLCanvasElement.prototype.getContext;
    recording = installRecorder();
    expect(HTMLCanvasElement.prototype.getContext).not.toBe(original);
    recording.restore();
    expect(HTMLCanvasElement.prototype.getContext).toBe(original);
  });
});
