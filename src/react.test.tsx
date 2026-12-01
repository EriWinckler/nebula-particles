// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, particleCount } from "./index";
import { NebulaParticles } from "./react";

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
