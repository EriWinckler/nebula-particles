// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ball, circle, cobweb, color, custom, fountain, lines, mount, particleCount, polygon, square, tadpole, thick } from "./index";
import type { Effect, EffectEnv, EffectName } from "./index";
import { NebulaParticles, ParticlesBg } from "./react";

const fakeCtx = {
  fillStyle: "",
  fillRect: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  closePath: vi.fn(),
  fill: vi.fn(),
};

const observers = { resize: [] as Array<{ disconnect: ReturnType<typeof vi.fn> }>, intersection: [] as Array<{ disconnect: ReturnType<typeof vi.fn> }> };

function stubBrowser(reducedMotion: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: reducedMotion && query.includes("reduce"), media: query })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor() {
        observers.resize.push(this);
      }
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor() {
        observers.intersection.push(this);
      }
    },
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => fakeCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // jsdom has no layout: give the canvas a CSS box.
  Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
  observers.resize.length = 0;
  observers.intersection.length = 0;
  for (const fn of Object.values(fakeCtx)) if (typeof fn === "function") fn.mockClear();
  stubBrowser(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientWidth");
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientHeight");
});

describe("NebulaParticles", () => {
  it("renders exactly one aria-hidden canvas and passes className and style", () => {
    const { container } = render(<NebulaParticles className="bg" style={{ opacity: 0.5 }} />);
    const canvases = container.querySelectorAll("canvas");
    expect(canvases).toHaveLength(1);
    const canvas = canvases[0]!;
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    expect(canvas.className).toBe("bg");
    expect(canvas.style.opacity).toBe("0.5");
  });

  it("starts a loop that sizes the canvas to its CSS box and draws one frame per animation frame", () => {
    const { container } = render(<NebulaParticles />);
    const canvas = container.querySelector("canvas")!;
    expect(vi.getTimerCount()).toBe(1);
    expect(fakeCtx.fillRect).not.toHaveBeenCalled();

    vi.advanceTimersToNextFrame();
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(1);
    expect(fakeCtx.fillRect).toHaveBeenCalledWith(0, 0, 800, 600);
    expect(fakeCtx.arc).toHaveBeenCalledTimes(particleCount(800, 600));

    vi.advanceTimersToNextFrame();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("destroys on unmount: nothing is scheduled afterwards and the observers are disconnected", () => {
    const { unmount } = render(<NebulaParticles />);
    vi.advanceTimersToNextFrame();
    const drawn = fakeCtx.fillRect.mock.calls.length;
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    vi.advanceTimersToNextFrame();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(drawn);
    expect(observers.resize.every((o) => o.disconnect.mock.calls.length > 0)).toBe(true);
    expect(observers.intersection.every((o) => o.disconnect.mock.calls.length > 0)).toBe(true);
  });

  it("draws nothing when the user prefers reduced motion (default)", () => {
    stubBrowser(true);
    const { container } = render(<NebulaParticles />);
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersToNextFrame();
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled();
    expect(fakeCtx.fillRect).not.toHaveBeenCalled();
  });

  it("animates under reduced motion when respectReducedMotion is false", () => {
    stubBrowser(true);
    render(<NebulaParticles respectReducedMotion={false} />);
    vi.advanceTimersToNextFrame();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(1);
  });
});

describe("mount", () => {
  it("pauses and resumes, and pauses while the document is hidden", () => {
    const canvas = document.createElement("canvas");
    const handle = mount(canvas);
    vi.advanceTimersToNextFrame();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(1);

    handle.pause();
    expect(vi.getTimerCount()).toBe(0);
    handle.resume();
    expect(vi.getTimerCount()).toBe(1);

    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(vi.getTimerCount()).toBe(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(vi.getTimerCount()).toBe(1);

    handle.destroy();
    expect(vi.getTimerCount()).toBe(0);
    handle.resume(); // no effect after destroy
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pauses while the canvas is off screen", () => {
    const callbacks: Array<(entries: IntersectionObserverEntry[]) => void> = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(cb: (entries: IntersectionObserverEntry[]) => void) {
          callbacks.push(cb);
        }
      },
    );
    const entry = (isIntersecting: boolean): IntersectionObserverEntry =>
      ({ isIntersecting }) as IntersectionObserverEntry;

    const handle = mount(document.createElement("canvas"));
    expect(vi.getTimerCount()).toBe(1);
    callbacks[0]!([entry(false)]);
    expect(vi.getTimerCount()).toBe(0);
    callbacks[0]!([entry(true)]);
    expect(vi.getTimerCount()).toBe(1);
    handle.destroy();
  });

  it("does nothing while the canvas has no size, and starts once it has one", () => {
    Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => 0 });
    const handle = mount(document.createElement("canvas"));
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(fakeCtx.fillRect).not.toHaveBeenCalled();
    Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
    vi.advanceTimersToNextFrame();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(1);
    handle.destroy();
  });

  it("does nothing, without throwing, when the browser refuses a 2D context", () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => {
      throw new Error("canvas blocked");
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    const canvas = document.createElement("canvas");
    const handle = mount(canvas);
    expect(() => handle.pause()).not.toThrow();
    expect(() => handle.destroy()).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("NebulaParticles with an effect", () => {
  afterEach(() => vi.restoreAllMocks());

  it("passes effect, num, color and config through to mount", () => {
    const envs: EffectEnv[] = [];
    vi.spyOn(custom, "create").mockImplementation((env) => {
      envs.push(env);
      return { frame() {}, resize() {}, destroy() {} };
    });
    const config = { num: 3 };
    render(<NebulaParticles effect={custom} num={4} color="#123456" config={config} />);
    vi.advanceTimersToNextFrame();
    expect(envs).toHaveLength(1);
    expect(envs[0]!.options).toMatchObject({ num: 4, color: "#123456", config });
  });
});

const ALL: readonly Effect[] = [color, ball, lines, thick, circle, cobweb, polygon, square, tadpole, fountain, custom];

/** Spies every effect's `create` (drawing nothing) and returns what was created, with its options. */
function spyEffects(): Array<{ name: EffectName; env: EffectEnv }> {
  const created: Array<{ name: EffectName; env: EffectEnv }> = [];
  for (const effect of ALL) {
    vi.spyOn(effect, "create").mockImplementation((env) => {
      created.push({ name: effect.name, env });
      return { frame() {}, resize() {}, destroy() {} };
    });
  }
  return created;
}

describe("ParticlesBg", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders one aria-hidden canvas with the original class name and a 100% box", () => {
    const { container } = render(<ParticlesBg />);
    const canvases = container.querySelectorAll("canvas");
    expect(canvases).toHaveLength(1);
    const canvas = canvases[0]!;
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    expect(canvas.className).toBe("particles-bg-canvas-self");
    expect(canvas.style.cssText).toBe("width: 100%; height: 100%;");
  });

  it("bg: true is an absolute layer behind the content; an object is merged; anything else is ignored", () => {
    const style = (bg: unknown): string => {
      const { container, unmount } = render(<ParticlesBg bg={bg as boolean} />);
      const css = container.querySelector("canvas")!.style.cssText;
      unmount();
      return css;
    };
    expect(style(true)).toBe("width: 100%; height: 100%; position: absolute; z-index: -1; top: 0px; left: 0px;");
    expect(style({ height: "50vh", opacity: 0.5 })).toBe("width: 100%; height: 50vh; opacity: 0.5;");
    expect(style(false)).toBe("width: 100%; height: 100%;");
    expect(style("yes")).toBe("width: 100%; height: 100%;");
  });

  it("maps type case-insensitively; an unknown or absent type is color", () => {
    const pick = (type: unknown): EffectName => {
      const created = spyEffects();
      const { unmount } = render(<ParticlesBg type={type as string} />);
      vi.advanceTimersToNextFrame();
      unmount();
      vi.restoreAllMocks();
      expect(created).toHaveLength(1);
      return created[0]!.name;
    };
    for (const effect of ALL) {
      expect(pick(effect.name)).toBe(effect.name);
      expect(pick(effect.name.toUpperCase())).toBe(effect.name);
    }
    expect(pick(undefined)).toBe("color");
    expect(pick(null)).toBe("color");
    expect(pick("sparkles")).toBe("color");
  });

  it("forwards num and color; thick gets num || 150; custom gets only config", () => {
    const options = (props: Record<string, unknown>) => {
      const created = spyEffects();
      const { unmount } = render(<ParticlesBg {...props} />);
      vi.advanceTimersToNextFrame();
      unmount();
      vi.restoreAllMocks();
      return created[0]!.env.options;
    };
    expect(options({ type: "ball", num: 30, color: "#ff8800" })).toMatchObject({ effect: ball, num: 30, color: "#ff8800" });
    expect(options({ type: "thick" }).num).toBe(150);
    expect(options({ type: "thick", num: 0 }).num).toBe(150);
    expect(options({ type: "thick", num: 40 }).num).toBe(40);
    expect(options({ type: "color" }).num).toBeUndefined();
    const config = { num: 2 };
    const customOptions = options({ type: "custom", num: 30, color: "#ff8800", config });
    expect(customOptions.config).toBe(config);
    expect(customOptions.num).toBeUndefined();
    expect(customOptions.color).toBeUndefined();
  });

  it("switches effect on a new type, on a fresh canvas, as particles-bg renders a different component", () => {
    const created = spyEffects();
    const { container, rerender } = render(<ParticlesBg type="ball" />);
    vi.advanceTimersToNextFrame();
    const first = container.querySelector("canvas");
    rerender(<ParticlesBg type="LINES" />);
    vi.advanceTimersToNextFrame();
    expect(created.map((c) => c.name)).toEqual(["ball", "lines"]);
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    expect(container.querySelector("canvas")).not.toBe(first);
  });

  it("keeps the running effect when only other props change, or the type names the same effect", () => {
    const created = spyEffects();
    const { rerender } = render(<ParticlesBg type="nope" num={5} />);
    vi.advanceTimersToNextFrame();
    rerender(<ParticlesBg type="color" num={9} color="#ff0000" />);
    vi.advanceTimersToNextFrame();
    rerender(<ParticlesBg type="Color" num={9} />);
    vi.advanceTimersToNextFrame();
    expect(created.map((c) => c.name)).toEqual(["color"]);
  });

  it("never re-rolls type=\"random\" on a re-render", () => {
    const created = spyEffects();
    let draws = 0;
    const random = (): number => {
      draws++;
      return 0.5;
    };
    const { rerender } = render(<ParticlesBg type="random" random={random} />);
    vi.advanceTimersToNextFrame();
    const afterMount = draws;
    rerender(<ParticlesBg type="random" random={random} num={3} />);
    vi.advanceTimersToNextFrame();
    expect(created).toHaveLength(1);
    expect(draws).toBe(afterMount);
  });

  it("draws nothing under reduced motion and leaves nothing scheduled after unmount", () => {
    stubBrowser(true);
    const created = spyEffects();
    const { unmount } = render(<ParticlesBg type="ball" />);
    vi.advanceTimersToNextFrame();
    expect(created).toHaveLength(0);
    unmount();
    stubBrowser(false);
    const second = render(<ParticlesBg type="ball" />);
    vi.advanceTimersToNextFrame();
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
