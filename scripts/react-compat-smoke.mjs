// Runtime smoke of the packed nebula-particles against whatever React is installed next to it. Copied into each
// scratch project by scripts/check-react-compat.mjs and run there, so "react" resolves to that project's version.
//
//   node smoke.mjs ssr   Node with no DOM: both entries import; react-dom/server renders the components.
//   node smoke.mjs dom   jsdom: mount with the version's own root API, draw, switch <ParticlesBg type>, unmount.
//
// Any failed check, thrown error or console.error (React's dev warnings) exits non-zero.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// react-dom is CommonJS with no `exports` map before 18, so its subpaths only resolve through require.
const require = createRequire(import.meta.url);

const mode = process.argv[2];
const consoleErrors = [];
const originalError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(" "));
  originalError(...args);
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

let diagnostics = () => "";

/** Polls `condition` across macrotasks (React 17-19 run passive effects and their cleanups asynchronously). */
async function waitFor(condition, what) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return;
    await tick();
  }
  assert.fail(`timed out waiting for ${what} (${diagnostics()})`);
}

async function ssr() {
  assert.equal(typeof globalThis.window, "undefined", "ssr mode must run with no DOM");
  const core = await import("nebula-particles");
  const entry = await import("nebula-particles/react");
  assert.equal(typeof core.mount, "function");
  assert.equal(typeof entry.NebulaParticles, "function");
  assert.equal(typeof entry.ParticlesBg, "function");

  const { createElement } = await import("react");
  const server = require("react-dom/server");
  const plain = server.renderToString(createElement(entry.NebulaParticles));
  const withBall = server.renderToString(createElement(entry.NebulaParticles, { effect: core.ball, className: "x" }));
  const bg = server.renderToString(createElement(entry.ParticlesBg, { type: "cobweb", bg: true }));
  for (const html of [plain, withBall, bg]) {
    assert.match(html, /^<canvas[^>]* aria-hidden="true"[^>]*><\/canvas>$/, html);
  }
  assert.match(withBall, / class="x"/, withBall);
  assert.match(bg, / class="particles-bg-canvas-self"/, bg);
  assert.match(bg, /position:absolute/, bg);
  assert.match(bg, /z-index:-1/, bg);
  console.log(`ssr ok: ${bg}`);
}

async function dom() {
  const { JSDOM } = await import("jsdom");
  // pretendToBeVisual: a visible document (mount() pauses while document.hidden).
  const html = "<!doctype html><html><body><div id=root></div></body></html>";
  const { window } = new JSDOM(html, { pretendToBeVisual: true });
  assert.equal(window.document.hidden, false);

  // The animation frame queue, owned here: step() runs the callbacks queued so far.
  const frames = new Map();
  let nextFrame = 1;
  let now = 0;
  const requestAnimationFrame = (callback) => {
    frames.set(nextFrame, callback);
    return nextFrame++;
  };
  const cancelAnimationFrame = (id) => frames.delete(id);
  const step = (count) => {
    for (let i = 0; i < count; i++) {
      const queued = [...frames.entries()];
      frames.clear();
      now += 16;
      for (const [, callback] of queued) callback(now);
    }
  };

  // Every observer must be disconnected by unmount.
  const observers = [];
  class FakeObserver {
    disconnected = false;
    constructor() {
      observers.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.disconnected = true;
    }
  }

  // Listeners live right now, to find the ones mount() leaves behind. React adds its own (on the document or the
  // root container) and keeps them, so only mount's are checked: anything on a canvas, plus the document's
  // "visibilitychange" and the window's "resize".
  const live = new Set();
  const ids = new Map();
  const keyOf = (target, type, listener) => {
    if (!ids.has(listener)) ids.set(listener, ids.size);
    return `${target.nodeName ?? "window"}|${type}|${ids.get(listener)}`;
  };
  const proto = window.EventTarget.prototype;
  const add = proto.addEventListener;
  const remove = proto.removeEventListener;
  proto.addEventListener = function (type, listener, options) {
    live.add(keyOf(this, type, listener));
    return add.call(this, type, listener, options);
  };
  proto.removeEventListener = function (type, listener, options) {
    live.delete(keyOf(this, type, listener));
    return remove.call(this, type, listener, options);
  };
  diagnostics = () => `frames queued: ${frames.size}, live listeners: ${[...live].join(", ")}`;
  const mountListeners = () =>
    [...live].filter((key) => key.startsWith("CANVAS|") || key.startsWith("#document|visibilitychange|") || key.startsWith("window|resize|"));

  // A 2D context per canvas that records every call; any method the effects use is accepted.
  const draws = new WeakMap();
  window.HTMLCanvasElement.prototype.getContext = function () {
    if (!draws.has(this)) draws.set(this, { calls: 0, ctx: null });
    const record = draws.get(this);
    record.ctx ??= new Proxy(
      { canvas: this },
      {
        get(target, key) {
          if (key in target) return target[key];
          return () => {
            record.calls++;
            return { addColorStop() {} };
          };
        },
        set(target, key, value) {
          target[key] = value;
          return true;
        },
      },
    );
    return record.ctx;
  };
  const drawn = (canvas) => draws.get(canvas)?.calls ?? 0;
  // jsdom has no layout: give every canvas a CSS box.
  Object.defineProperty(window.HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  Object.defineProperty(window.HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => 600 });

  Object.assign(window, { requestAnimationFrame, cancelAnimationFrame });
  window.matchMedia = (media) => ({ matches: false, media });
  window.ResizeObserver = FakeObserver;
  window.IntersectionObserver = FakeObserver;
  // The browser globals React and mount() read, installed before react-dom loads (it probes the DOM at import).
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLCanvasElement", "HTMLIFrameElement", "Node", "Element", "Event", "MouseEvent", "getComputedStyle", "matchMedia", "ResizeObserver", "IntersectionObserver", "requestAnimationFrame", "cancelAnimationFrame"]) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "window" ? window : window[key] });
  }

  const React = await import("react");
  const { createElement } = React;
  const major = Number(React.version.split(".")[0]);
  const { NebulaParticles, ParticlesBg } = await import("nebula-particles/react");
  const container = window.document.getElementById("root");

  // The version's own root API: ReactDOM.render for 16/17, createRoot for 18/19.
  let render;
  let unmount;
  if (major >= 18) {
    const { createRoot } = require("react-dom/client");
    const root = createRoot(container);
    render = (element) => root.render(element);
    unmount = () => root.unmount();
  } else {
    const ReactDOM = require("react-dom");
    render = (element) => ReactDOM.render(element, container);
    unmount = () => ReactDOM.unmountComponentAtNode(container);
  }
  const canvas = () => container.querySelector("canvas");

  // <ParticlesBg type="ball"> draws.
  render(createElement(ParticlesBg, { type: "ball", color: "#ff0000" }));
  await waitFor(() => frames.size === 1, "ParticlesBg's first animation frame");
  const first = canvas();
  step(5);
  assert.equal(first.width, 800, "the canvas was sized to its CSS box");
  assert.ok(drawn(first) > 0, "ball drew nothing");
  assert.equal(frames.size, 1, "one loop runs");
  assert.equal(first.style.backgroundColor, "", "ball leaves the canvas background alone");
  assert.equal(mountListeners().length, 1, `one visibilitychange listener: ${mountListeners()}`);

  // A type naming another effect starts it on a fresh canvas; the old loop stops.
  render(createElement(ParticlesBg, { type: "lines", color: "#ff0000" }));
  // The new canvas commits first; its effect (and the old one's cleanup) runs after, asynchronously in 17-19.
  await waitFor(() => canvas() !== first && draws.has(canvas()) && frames.size === 1, "the switch to lines");
  const second = canvas();
  assert.equal(first.isConnected, false, "the old canvas is gone");
  const firstDrawn = drawn(first);
  step(5);
  assert.equal(drawn(first), firstDrawn, "the old effect still draws");
  assert.ok(drawn(second) > 0, "lines drew nothing");
  assert.equal(second.style.backgroundColor, "rgb(255, 0, 0)", "the new canvas runs lines (it sets the background)");
  assert.equal(frames.size, 1, "one loop runs after the switch");
  assert.equal(mountListeners().length, 1, `one visibilitychange listener after the switch: ${mountListeners()}`);

  // Unmount: nothing stays scheduled, no listener of mount's remains, every observer is disconnected.
  unmount();
  await waitFor(() => frames.size === 0 && mountListeners().length === 0, "ParticlesBg's cleanup");
  assert.equal(container.childNodes.length, 0);
  assert.ok(observers.length >= 4 && observers.every((o) => o.disconnected), "an observer stays connected");

  // <NebulaParticles> (thick by default), in a fresh root, does the same.
  if (major >= 18) {
    const root = require("react-dom/client").createRoot(container);
    render = (element) => root.render(element);
    unmount = () => root.unmount();
  }
  render(createElement(NebulaParticles, { className: "bg" }));
  await waitFor(() => frames.size === 1, "NebulaParticles' first animation frame");
  const third = canvas();
  assert.equal(third.className, "bg");
  step(3);
  assert.ok(drawn(third) > 0, "NebulaParticles drew nothing");
  unmount();
  await waitFor(() => frames.size === 0 && mountListeners().length === 0, "NebulaParticles' cleanup");
  assert.ok(observers.every((o) => o.disconnected), "an observer stays connected");
  step(3);
  assert.equal(frames.size, 0, "a frame was scheduled after unmount");

  console.log(`dom ok: React ${React.version}, ${observers.length} observers disconnected`);
}

if (mode === "ssr") await ssr();
else if (mode === "dom") await dom();
else assert.fail(`unknown mode ${mode}`);
assert.deepEqual(consoleErrors, [], "console.error was called");
process.exit(0);
