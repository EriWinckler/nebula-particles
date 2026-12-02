// @vitest-environment jsdom
// The effect plumbing of mount (lifecycle of an Effect) and the thick effect's num/color options.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Effect, EffectEnv, EffectRun } from "./effect";
import { ball } from "./effects/ball";
import { cobweb } from "./effects/cobweb";
import { custom } from "./effects/custom";
import { fountain } from "./effects/fountain";
import { lines } from "./effects/lines";
import { polygon } from "./effects/polygon";
import { square } from "./effects/square";
import { tadpole } from "./effects/tadpole";
import { thick } from "./effects/thick";
import { mount } from "./mount";
import type { MountOptions } from "./mount";
import { originalFrameLog } from "./parity/original";
import { portFrameLog, runPort } from "./parity/port";
import { EMPTY_FRAME, installRecorder, mulberry32 } from "./test-utils";

let box = { width: 0, height: 0 };
const resizeCallbacks: ResizeObserverCallback[] = [];
let reducedMotion = false;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  // jsdom has no 2D context; any object will do for the lifecycle tests (the stream tests record their own).
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  box = { width: 0, height: 0 };
  reducedMotion = false;
  resizeCallbacks.length = 0;
  Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => box.width });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => box.height });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reducedMotion && query.includes("reduce"), media: query }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: ResizeObserverCallback) {
        resizeCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientWidth");
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientHeight");
});

interface Probe {
  effect: Effect;
  events: string[];
  envs: EffectEnv[];
}

/** A fake effect that logs its lifecycle and listens to window `mousemove` and canvas `mousedown`. */
function probe(): Probe {
  const events: string[] = [];
  const envs: EffectEnv[] = [];
  const effect: Effect = {
    name: "color",
    create(env: EffectEnv): EffectRun {
      envs.push(env);
      events.push(`create ${env.width}x${env.height} canvas ${env.canvas.width}x${env.canvas.height}`);
      env.listen(window, "mousemove", () => events.push("mousemove"));
      env.listen(env.canvas, "mousedown", () => events.push("mousedown"));
      return {
        frame: () => events.push("frame"),
        resize: (w, h) => events.push(`resize ${w}x${h} canvas ${env.canvas.width}x${env.canvas.height}`),
        destroy: () => events.push("destroy"),
      };
    },
  };
  return { effect, events, envs };
}

describe("mount with an effect", () => {
  it("creates the effect once the box is non-zero, then runs one frame per animation frame", () => {
    const { effect, events, envs } = probe();
    const canvas = document.createElement("canvas");
    const random = mulberry32(1);
    const handle = mount(canvas, { effect, num: 3, random });
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(events).toEqual([]);
    box = { width: 300, height: 200 };
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(events).toEqual(["create 300x200 canvas 300x200", "frame", "frame"]);
    expect(envs[0]!.random).toBe(random);
    expect(envs[0]!.options.num).toBe(3);
    handle.destroy();
  });

  it("calls resize after assigning the new canvas size, only on a real size change", () => {
    const { effect, events } = probe();
    box = { width: 300, height: 200 };
    const handle = mount(document.createElement("canvas"), { effect });
    vi.advanceTimersToNextFrame();
    for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
    box = { width: 400, height: 250 };
    for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
    expect(events).toEqual(["create 300x200 canvas 300x200", "frame", "resize 400x250 canvas 400x250"]);
    handle.destroy();
  });

  it("removes the listen() listeners, destroys the run and leaves no frame on destroy", () => {
    const { effect, events } = probe();
    box = { width: 300, height: 200 };
    const canvas = document.createElement("canvas");
    const handle = mount(canvas, { effect });
    vi.advanceTimersToNextFrame();
    window.dispatchEvent(new MouseEvent("mousemove"));
    canvas.dispatchEvent(new MouseEvent("mousedown"));
    handle.destroy();
    window.dispatchEvent(new MouseEvent("mousemove"));
    canvas.dispatchEvent(new MouseEvent("mousedown"));
    expect(events).toEqual(["create 300x200 canvas 300x200", "frame", "mousemove", "mousedown", "destroy"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never creates the effect under reduced motion or without a 2D context", () => {
    box = { width: 300, height: 200 };
    reducedMotion = true;
    const first = probe();
    mount(document.createElement("canvas"), { effect: first.effect }).destroy();
    reducedMotion = false;
    const second = probe();
    const canvas = document.createElement("canvas");
    canvas.getContext = (() => null) as typeof canvas.getContext;
    mount(canvas, { effect: second.effect });
    vi.advanceTimersToNextFrame();
    expect(first.events).toEqual([]);
    expect(second.events).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

/** The whole stream of `mount(canvas, options)` for 120 frames at 800x600. */
function stream(options: MountOptions): string {
  box = { width: 800, height: 600 };
  const recording = installRecorder();
  try {
    const canvas = document.createElement("canvas");
    const handle = mount(canvas, { random: mulberry32(5), ...options });
    for (let k = 0; k < 120; k++) vi.advanceTimersToNextFrame();
    handle.destroy();
    return recording.recorderFor(canvas).streamHash();
  } finally {
    recording.restore();
  }
}

const RUN = { seed: 1, frames: 3, width: 800, height: 600 };

describe("thick effect", () => {
  it("is the default: { effect: thick } and { num: 0 } give the default stream", () => {
    const base = stream({});
    expect(stream({ effect: thick })).toBe(base);
    expect(stream({ num: 0 })).toBe(base);
    expect(stream({ num: 7 })).not.toBe(base);
  });

  it("num sets the particle count; count wins over num", () => {
    const arcs = (options: MountOptions): number =>
      portFrameLog(thick, options, RUN, 2).filter((e) => e.startsWith("arc(")).length;
    expect(arcs({ num: 7 })).toBe(7);
    expect(arcs({ num: 7, count: 12 })).toBe(12);
    expect(arcs({})).toBe(63);
  });

  it("color tints the veil exactly like particles-bg (6-digit hex only)", () => {
    for (const color of ["#ff8800", "#333", "red"]) {
      const port = portFrameLog(thick, { color }, RUN, 2).slice(0, 2);
      const original = originalFrameLog({ type: "thick", color }, RUN, 2).slice(0, 2);
      expect(port).toEqual(original);
    }
    expect(portFrameLog(thick, { color: "#ff8800" }, RUN, 1)[0]).toBe('fillStyle="rgba(255,136,0, 0.02)"');
    expect(portFrameLog(thick, { color: "#333" }, RUN, 1)[0]).toBe('fillStyle="rgba(undefined,undefined,undefined, 0.02)"');
  });

  it("color sets the canvas background (onCanvasDidMount)", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      const canvas = document.createElement("canvas");
      const handle = mount(canvas, { color: "#ff8800" });
      vi.advanceTimersToNextFrame();
      expect(canvas.style.backgroundColor).toBe("rgb(255, 136, 0)");
      handle.destroy();
    } finally {
      recording.restore();
    }
  });

  it("runPort records one non-empty hash per frame, across a resize", () => {
    const hashes = runPort(thick, {}, { seed: 2, frames: 40, width: 390, height: 844, resizeAt: 20, resizeTo: { width: 640, height: 480 } });
    expect(hashes).toHaveLength(40);
    expect(hashes).not.toContain(EMPTY_FRAME);
  });
});

describe("lines effect", () => {
  it("color sets the canvas background (onCanvasDidMount, index.es.js:701-705); no color leaves it unset", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      for (const [options, expected] of [
        [{ color: "#ff8800" }, "rgb(255, 136, 0)"],
        [{}, ""],
      ] as const) {
        const canvas = document.createElement("canvas");
        const handle = mount(canvas, { effect: lines, random: mulberry32(1), ...options });
        vi.advanceTimersToNextFrame();
        expect(canvas.style.backgroundColor).toBe(expected);
        handle.destroy();
      }
    } finally {
      recording.restore();
    }
  });
});

describe("square effect", () => {
  it("create() runs preEmit(2) without touching the context; frame 1 draws both bursts", () => {
    const touched: string[] = [];
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, prop) => {
        touched.push(String(prop));
        return () => {};
      },
      set: (_target, prop) => {
        touched.push(`${String(prop)}=`);
        return true;
      },
    });
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const env: EffectEnv = { canvas, ctx, width: 800, height: 600, random: mulberry32(1), options: { num: 2 }, listen: () => {} };
    const run = square.create(env);
    // The original draws its 119 preEmit updates too (index.es.js:1005), outside any proton.update().
    expect(touched).toEqual([]);
    run.frame();
    expect(touched[0]).toBe("clearRect");
    // Burst A (born in preEmit) and burst B (born on frame 1), num rectangles each.
    expect(touched.filter((t) => t === "fill")).toHaveLength(4);
    touched.length = 0;
    run.frame();
    expect(touched.filter((t) => t === "fill")).toHaveLength(4);
    run.destroy();
  });
});

describe("tadpole effect", () => {
  it("stops drawing on destroy (the original never removes its loop, index.es.js:1404-1411)", () => {
    box = { width: 300, height: 200 };
    const recording = installRecorder();
    try {
      const canvas = document.createElement("canvas");
      const handle = mount(canvas, { effect: tadpole, random: mulberry32(1) });
      for (let k = 0; k < 5; k++) vi.advanceTimersToNextFrame();
      const recorder = recording.recorderFor(canvas);
      const drawn = recorder.streamHash();
      handle.destroy();
      expect(vi.getTimerCount()).toBe(0);
      for (let k = 0; k < 5; k++) vi.advanceTimersToNextFrame();
      expect(recorder.streamHash()).toBe(drawn);
    } finally {
      recording.restore();
    }
  });
});

describe("fountain effect", () => {
  it("ignores color: no canvas background (index.es.js:1708-1715 passes no color)", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      const canvas = document.createElement("canvas");
      const handle = mount(canvas, { effect: fountain, random: mulberry32(1), color: "#ff8800" });
      for (let k = 0; k < 3; k++) vi.advanceTimersToNextFrame();
      expect(canvas.style.backgroundColor).toBe("");
      handle.destroy();
    } finally {
      recording.restore();
    }
  });
});

describe("ball effect", () => {
  it("color tints only the veil, never the canvas background (index.es.js:342-347, 404-410); destroy stops drawing", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      const canvas = document.createElement("canvas");
      const handle = mount(canvas, { effect: ball, random: mulberry32(1), color: "#ff8800" });
      for (let k = 0; k < 3; k++) vi.advanceTimersToNextFrame();
      expect(canvas.style.backgroundColor).toBe("");
      const recorder = recording.recorderFor(canvas);
      const drawn = recorder.streamHash();
      handle.destroy();
      expect(vi.getTimerCount()).toBe(0);
      for (let k = 0; k < 3; k++) vi.advanceTimersToNextFrame();
      expect(recorder.streamHash()).toBe(drawn);
    } finally {
      recording.restore();
    }
  });
});

describe("polygon effect", () => {
  it("never reads color (index.es.js:1426-1628), so the canvas background stays unset; destroy stops drawing", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      const canvas = document.createElement("canvas");
      const handle = mount(canvas, { effect: polygon, random: mulberry32(1), color: "#ff8800" });
      for (let k = 0; k < 3; k++) vi.advanceTimersToNextFrame();
      expect(canvas.style.backgroundColor).toBe("");
      const recorder = recording.recorderFor(canvas);
      const drawn = recorder.streamHash();
      handle.destroy();
      expect(vi.getTimerCount()).toBe(0);
      for (let k = 0; k < 3; k++) vi.advanceTimersToNextFrame();
      expect(recorder.streamHash()).toBe(drawn);
    } finally {
      recording.restore();
    }
  });
});

describe("custom effect", () => {
  it("follow mode and onMouseDown listen only while mounted; destroy removes both listeners and stops drawing", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    const added: string[] = [];
    const removed: string[] = [];
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    try {
      const canvas = document.createElement("canvas");
      const downs: number[] = [];
      const handle = mount(canvas, {
        effect: custom,
        random: mulberry32(1),
        config: { emitter: "follow", onMouseDown: (event) => downs.push(event.clientX) },
      });
      for (let k = 0; k < 2; k++) vi.advanceTimersToNextFrame();
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: 50, clientY: 50 }));
      canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: 7 }));
      vi.advanceTimersToNextFrame();
      expect(downs).toEqual([7]);
      for (const [type] of addSpy.mock.calls) added.push(String(type));
      handle.destroy();
      for (const [type] of removeSpy.mock.calls) removed.push(String(type));
      expect(added).toContain("mousemove");
      expect(removed).toContain("mousemove");
      expect(vi.getTimerCount()).toBe(0);
      const recorder = recording.recorderFor(canvas);
      const drawn = recorder.streamHash();
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: 20, clientY: 20 }));
      canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: 9 }));
      for (let k = 0; k < 3; k++) vi.advanceTimersToNextFrame();
      expect(downs).toEqual([7]);
      expect(recorder.streamHash()).toBe(drawn);
    } finally {
      recording.restore();
    }
  });
});

describe("mount robustness (M9 review)", () => {
  /** Advances one animation frame and returns the error it threw, if any. */
  function tick(): unknown {
    try {
      vi.advanceTimersToNextFrame();
      return null;
    } catch (error) {
      return error;
    }
  }

  it("keeps animating after a frame throws, as RAFManager.tick requests the next frame before its callbacks", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      let calls = 0;
      const errors: unknown[] = [];
      const handle = mount(document.createElement("canvas"), {
        effect: custom,
        random: mulberry32(1),
        config: {
          onUpdate(): void {
            if (++calls === 3) throw new Error("callback");
          },
        },
      });
      for (let k = 0; k < 10; k++) {
        const error = tick();
        if (error) errors.push(error);
      }
      expect(errors).toHaveLength(1);
      expect(calls).toBe(10);
      expect(vi.getTimerCount()).toBe(1);
      handle.destroy();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      recording.restore();
    }
  });

  it("stops for good once frames throw twice in a row, so a persistent error cannot flood the host", () => {
    box = { width: 100, height: 100 };
    const recording = installRecorder();
    try {
      let calls = 0;
      const errors: unknown[] = [];
      const handle = mount(document.createElement("canvas"), {
        effect: custom,
        random: mulberry32(1),
        config: {
          onUpdate(): void {
            if (++calls >= 3) throw new Error("persistent");
          },
        },
      });
      for (let k = 0; k < 10; k++) {
        const error = tick();
        if (error) errors.push(error);
      }
      expect(errors).toHaveLength(2);
      expect(calls).toBe(4);
      expect(vi.getTimerCount()).toBe(0);
      handle.resume();
      expect(vi.getTimerCount()).toBe(0);
      handle.destroy();
    } finally {
      recording.restore();
    }
  });

  it("still stops for good when the effect's create() throws (no retry every frame)", () => {
    box = { width: 100, height: 100 };
    let creates = 0;
    const effect: Effect = {
      name: "color",
      create(): EffectRun {
        creates++;
        throw new Error("create");
      },
    };
    mount(document.createElement("canvas"), { effect });
    expect(tick()).toBeInstanceOf(Error);
    for (let k = 0; k < 3; k++) tick();
    expect(creates).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads the options object at mount(): a later mutation does not reach the first frame (0.1.1 behavior)", () => {
    const recording = installRecorder({ literalFrames: [1] });
    try {
      const canvas = document.createElement("canvas");
      const options: MountOptions = { count: 5, random: mulberry32(1) };
      const handle = mount(canvas, options);
      options.count = 50;
      box = { width: 300, height: 200 };
      recording.beginFrame();
      vi.advanceTimersToNextFrame();
      recording.endFrame();
      const arcs = recording.recorderFor(canvas).literal.get(1)!.filter((entry) => entry.startsWith("arc("));
      expect(arcs).toHaveLength(5);
      handle.destroy();
    } finally {
      recording.restore();
    }
  });

  for (const hook of ["onParticleUpdate", "onParticleCreated"] as const) {
    it(`destroy() from inside custom's ${hook} finishes the frame without throwing and stops the loop`, () => {
      box = { width: 100, height: 100 };
      const recording = installRecorder();
      try {
        let calls = 0;
        let destroyed = 0;
        const canvas = document.createElement("canvas");
        const handle = mount(canvas, {
          effect: custom,
          random: mulberry32(1),
          config: {
            num: 5,
            rps: 0.01,
            [hook](): void {
              if (++calls === 2) {
                handle.destroy();
                destroyed = calls;
              }
            },
          },
        });
        const errors: unknown[] = [];
        for (let k = 0; k < 20; k++) {
          const error = tick();
          if (error) errors.push(error);
        }
        expect(errors).toEqual([]);
        expect(destroyed).toBe(2);
        expect(vi.getTimerCount()).toBe(0);
        const drawn = recording.recorderFor(canvas).streamHash();
        for (let k = 0; k < 3; k++) tick();
        expect(recording.recorderFor(canvas).streamHash()).toBe(drawn);
      } finally {
        recording.restore();
      }
    });
  }

  it("destroy() and then a throw in the same callback: the run is destroyed and nothing is rescheduled", () => {
    const { effect, events } = probe();
    box = { width: 100, height: 100 };
    let handle: ReturnType<typeof mount> | null = null;
    const throwing: Effect = {
      name: "color",
      create(env: EffectEnv): EffectRun {
        const run = effect.create(env);
        return {
          ...run,
          frame(): void {
            run.frame();
            handle!.destroy();
            throw new Error("after destroy");
          },
        };
      },
    };
    handle = mount(document.createElement("canvas"), { effect: throwing });
    expect(tick()).toBeInstanceOf(Error);
    expect(events).toEqual(["create 100x100 canvas 100x100", "frame", "destroy"]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("per-frame allocations (M9 review)", () => {
  /** A context that accepts every call and property. */
  function sinkContext(): CanvasRenderingContext2D {
    return new Proxy({} as CanvasRenderingContext2D, { get: () => () => {}, set: () => true });
  }

  function envFor(options: MountOptions): EffectEnv {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    return { canvas, ctx: sinkContext(), width: 800, height: 600, random: mulberry32(1), options, listen: () => {} };
  }

  it("ball's Collision reads the particle list in place (no slice per particle per frame)", () => {
    const run = ball.create(envFor({ num: 30 }));
    for (let k = 0; k < 300; k++) run.frame();
    const slice = vi.spyOn(Array.prototype, "slice");
    for (let k = 0; k < 120; k++) run.frame();
    expect(slice).not.toHaveBeenCalled();
    run.destroy();
  });

  it("cobweb parses its color once, not once per line per frame", () => {
    const run = cobweb.create(envFor({ color: "#ff0000" }));
    for (let k = 0; k < 60; k++) run.frame();
    const exec = vi.spyOn(RegExp.prototype, "exec");
    for (let k = 0; k < 120; k++) run.frame();
    // Only particles-bg's 6-digit hex regex (src/effects/colors.ts) counts; the test runtime runs others.
    const hexParses = exec.mock.contexts.filter((re) => (re as RegExp).source.includes("[a-f\\d]{2}"));
    expect(hexParses).toHaveLength(0);
    run.destroy();
  });
});
