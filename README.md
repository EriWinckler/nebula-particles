# nebula-particles

## TL;DR

Canvas particle effects for the web, and the successor of [particles-bg](https://github.com/lindelof/particles-bg):
all 11 of its effects (`color`, `ball`, `lines`, `thick`, `circle`, `cobweb`, `polygon`, `square`, `tadpole`,
`fountain`, `custom`), ported so that they draw the same frames as particles-bg 2.5.5 (`thick` keeps its 0.1.x
engine, see [Thick](#thick)). It has a framework-free core (`mount(canvas, { effect })`), a React component
(`<NebulaParticles />`) and a drop-in `<ParticlesBg />`. It is written in TypeScript and ships as ES modules with no
runtime dependencies. Each effect is its own export, so a page bundles only the effects it imports (plus `thick`,
`mount`'s default). [Live demo](https://eriwinckler.github.io/nebula-particles/).

Coming from particles-bg? Change the import and keep your JSX:

```diff
- import ParticlesBg from "particles-bg";
+ import { ParticlesBg } from "nebula-particles/react";
```

## Install

```sh
npm install nebula-particles
```

React is an optional peer dependency (`>=16.14.0`: React 16.14, 17, 18 and 19), needed only for
`nebula-particles/react`. The package is ES modules only; a bundler, if you use one, must read package `exports`
(webpack 5 does, webpack 4 cannot load it; see [Migrating from particles-bg](#migrating-from-particles-bg)).

## Usage

### Plain JavaScript

```js
import { mount, cobweb } from "nebula-particles";

const canvas = document.querySelector("canvas");
const handle = mount(canvas, { effect: cobweb, num: 80, color: "#4a90d9" });

handle.pause();
handle.resume();
handle.destroy(); // stops the loop, removes every listener and observer
```

Without `effect`, `mount(canvas)` runs `thick`, the glowing, color-shifting effect of 0.1.x, exactly as 0.1.x did.

The canvas pixel size follows its CSS box (no `devicePixelRatio` scaling, as in particles-bg), so give the canvas a
size in CSS. A full-page background layer, for example:

```css
canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
}
```

Most effects clear the canvas every frame, so the page shows through. Three paint a translucent veil instead,
which makes their trails: `thick` and `lines` (black unless you set `color`) and `ball` (white unless you set
`color`). For `thick` over a colored page, add `mix-blend-mode: screen` to its canvas or give it a `color`. In
WebKit (Safari's engine), screen blending leaves a faint web of old trails on the page: WebKit stops fading them at
`rgb(25,25,25)`, where Firefox fades them to black (the Chromium run showed no such trails either).

### React

```tsx
"use client";

import { NebulaParticles } from "nebula-particles/react";
import { fountain } from "nebula-particles";

export function Hero() {
  return <NebulaParticles effect={fountain} className="particles" />;
}
```

`<NebulaParticles>` renders one `<canvas aria-hidden="true">` and accepts every `mount` option plus `className` and
`style`. Options are read once, when the component mounts. To apply new ones, remount it, for example by changing its
`key`.

Both components are client components (`"use client"`). From a React Server Component (the Next.js App Router), pass
`effect`, `random` and `config` callbacks from a file marked `"use client"`, as in the example: functions cannot
cross from server to client. `<ParticlesBg type="...">` with plain props works anywhere.

### Migrating from particles-bg

`<ParticlesBg>` from `nebula-particles/react` takes the same props as particles-bg's default export: `type`, `num`,
`color`, `bg` and `config`.

```tsx
import { ParticlesBg } from "nebula-particles/react";

<ParticlesBg type="circle" num={30} bg={true} />;
```

- `type` is case-insensitive. A missing or unknown type gives `"color"`, as in particles-bg. `"random"` picks an effect
  with particles-bg's weights.
- `bg={true}` makes the canvas an absolute, full-size layer behind the content (`z-index: -1`). An object is merged
  into the canvas style. The canvas has `width/height: 100%` (a `bg` object can override them) and the class
  `particles-bg-canvas-self`.
- `type="thick"` defaults to 150 particles, as in particles-bg. `type="custom"` reads only `config` and `bg`.
- One extra prop: `random`, a random source in [0, 1) that the effect and the `"random"` pick use.
- The package is ES modules only, like 0.1.x (particles-bg also shipped CommonJS), and is reached only through
  package `exports` (there is no `main`). A bundler must read `exports` and parse the built syntax (`??=`, public
  class fields): webpack 5 does (5.113.0 checked). webpack 4, for example in Create React App 4, resolves neither
  `nebula-particles` nor `nebula-particles/react`, so a webpack 4 project stays on particles-bg or upgrades its
  bundler first.
  TypeScript needs `moduleResolution` `bundler`, `node16` or `nodenext`; Jest needs ESM mode or `nebula-particles` in
  `transformIgnorePatterns`.
- In TypeScript, a `config` kept in a variable needs its type, `const config: CustomConfig = { ... }` (or
  `satisfies CustomConfig`): otherwise `[4, 7]` is inferred as `number[]` and `"dead"` as `string`, which the
  stricter `CustomConfig` rejects. Inline `config={{ ... }}` needs nothing.

What behaves differently from particles-bg is listed under [Differences from particles-bg](#differences-from-particles-bg).
It comes down to the runtime (pausing, resizing, cleanup), and to props other than `type` being read once.

### Engine only

`createState`, `step`, `resize` and `draw` drive `thick` from your own loop or tests. `step` advances one fixed
frame (dt 0.0167 s) with the random source you pass in, so a seeded generator gives a reproducible run.

## Effects

Import an effect by its particles-bg name and pass it as `effect`. `num` and `color` mean what they meant in
particles-bg, which differs from effect to effect. A `num` of `0`, or none, keeps the default.

| Effect | What it draws | `num` | `color` |
| --- | --- | --- | --- |
| `color` | Big soft circles appear all over, shrink and turn opaque while their color drifts toward a random one. The default `type` of `<ParticlesBg>`. | Circles per burst, a burst every 0.1-0.25 s. Default 5-7. | Not used. |
| `ball` | Balls thrown up and to the right fall, bounce off the edges and each other. A big ball hitting the floor bursts into small ones of its color. | Balls per burst, a burst every 0.8-1.3 s. Default 4-8. | The translucent veil painted each frame (default white). 6-digit hex only. |
| `lines` | Particles burst from the center and wander, each drawing its path as a thin line, over a slowly fading veil. | Total, in one burst. Default 250. | The canvas background (any CSS color) and the veil tint (6-digit hex only; default black). |
| `thick` | Glowing circles shift through the hues and leave soft trails. `mount`'s default effect. | Total. Default: scaled by canvas area (`count` wins over `num`). `<ParticlesBg>`: 150. | The canvas background (any CSS color) and the veil tint (6-digit hex only; default black). |
| `circle` | Big translucent circles drift and wrap around the edges, nudged every half second. | Total, in one burst. Default 20. | One color, or a list to pick from. Default: a 7-color palette. |
| `cobweb` | Slow dots wrap around the canvas, joined by lines that fade with distance. | Total, in one burst. Default 100. | The dots and the lines. Default: `#333` dots, near-black lines. |
| `polygon` | Translucent polygons and discs thrown up from the center fall, shrink and bounce. A big one about to die breaks into small ones of its color. | Shapes per burst: every 1.6-2.2 s from the center, and for every break-up. Default 4-8. | Not used. |
| `square` | Translucent rectangles in a fixed palette rise from the bottom and wrap around. | Rectangles in each of its two bursts, so 2 x `num` in total. Default 50. | Not used. |
| `tadpole` | Round heads drift and bounce off the edges, each trailing a tapering tail. They never die. | Total, in one burst. Default 50. | Their fill and stroke: one color, a list to pick from, or `"random"`. Default `#bbb`. |
| `fountain` | Colored discs burst from a circle at the center, curl sideways, grow and fade out. | Discs per burst, a burst every 0.1-0.25 s. Default 4-7. | Not used. |
| `custom` | Your configuration, see [The custom effect](#the-custom-effect). | Not used (see `config.num`). | Not used (see `config.color`). |

How each effect reacts to a resize is particles-bg's (see [Faithful quirks](#faithful-quirks)).

## Options

All optional. `mount(canvas, options)` and `<NebulaParticles {...options} />` take the same options.

| Option | Default | Meaning |
| --- | --- | --- |
| `effect` | `thick` | The effect to run, one of the exports above. |
| `num` | per effect | particles-bg's `num`, see [Effects](#effects). |
| `color` | per effect | particles-bg's `color`: a string or a list of strings, see [Effects](#effects). |
| `config` | none | The `custom` effect's configuration, see [The custom effect](#the-custom-effect). |
| `respectReducedMotion` | `true` | Do not animate when the user prefers reduced motion. |
| `random` | `Math.random` | Random source in [0, 1), for reproducible runs. |

`thick` also reads the options of 0.1.x. Every other effect ignores them:

| Option | Default | Meaning |
| --- | --- | --- |
| `count` | `particleCount(width, height)` | Number of particles: 150 at 1280x900 or larger, scaled by canvas area below that, never under 30. |
| `radius` | `8` | Base radius in px. The drawn radius oscillates between 50% and 100% of it. |
| `speed` | `[10, 50]` | Initial speed range, px/s, at a random angle. |
| `spawnRadius` | `100` | Particles start inside a circle of this radius at the canvas center. |
| `hueRange` | `[1, 120]` | Per-particle hue offset range (degrees). A shared hue advances by 1 per frame. |
| `saturation` | `80` | HSL saturation, percent. |
| `lightness` | `50` | HSL lightness, percent. |
| `alpha` | `0.75` | Particle alpha. |
| `trailAlpha` | `0.02` | Alpha of the veil painted each frame; lower means longer trails. |
| `attraction` | `{ force: 3, radius: 200 }` | Pull toward a point that jumps to a random position. |
| `repulsion` | `{ force: 3, radius: 300, offsetY: -100 }` | Push away from a point that starts `offsetY` px from the center and then jumps randomly. |
| `drift` | `{ x: 20, y: 15, delay: 0.15 }` | Random impulse up to `x` and `y` (x100 px/s^2) at most every `delay` seconds. |
| `damping` | `0.008` | Fraction of velocity lost per frame. |
| `retargetEvery` | `200` | Frames between jumps of the attraction and repulsion points. |

In `thick`, particles that leave one edge re-enter on the opposite one.

Every effect advances one fixed step (0.0167 s) per animation frame, as particles-bg does, so effects run faster on
displays above 60 Hz.

## The custom effect

```js
import { mount, custom } from "nebula-particles";

const canvas = document.querySelector("canvas");
mount(canvas, {
  effect: custom,
  config: {
    num: [4, 7],
    rps: 0.1,
    radius: [5, 40],
    life: [1.5, 3],
    v: [2, 3],
    tha: [-40, 40],
    alpha: [0.6, 0],
    scale: [1, 0.1],
    color: ["random", "#ff0000"],
    random: 15,
    g: 5,
  },
});
```

The keys are particles-bg's, with its rules: a range is a number or `[a, b]` (a value drawn in `[a, b)` per
particle), and `[[2, 9, 4]]` picks one of the listed values. A falsy value (`0`, `false`, `""`) means "use the
default", so `0` cannot be configured.

| Key | Default | Meaning |
| --- | --- | --- |
| `num` | `[5, 8]` | Particles per burst (5, 6 or 7). |
| `rps` | `[0.1, 0.2]` | Seconds between bursts, despite the name. Ignored in follow mode. |
| `mass` | `1` | Divides the forces. |
| `radius` | `[10, 30]` | Radius in px. |
| `life` | `[2, 3]` | Lifetime in seconds. `Infinity` never dies of age. |
| `v` | `[2, 3]` | Speed, in units of 100 px/s. |
| `tha` | `[-15, 15]` | Direction in degrees: 0 is up, positive is clockwise. |
| `alpha` | `[0, 1]` | Start and end alpha. A number keeps it constant. |
| `scale` | `[1, 0.2]` | Start and end scale. A number keeps it constant. |
| `color` | a 7-color palette | One color, or `[start, end]`: a list is a start and an end color, not a palette. For a palette, nest it: `[["#a1b2c3", "#d4e5f6"], "random"]`. `"random"` is a random color. Colors are 6-digit hex. |
| `position` | center | `"all"` or `"screen"`: anywhere on the canvas. `{ x, y, width, height }`: inside that rectangle. Anything else: the canvas center. |
| `cross` | `"dead"` | At the canvas edge: `"dead"` removes the particle, `"bound"` bounces it, `"cross"` wraps it to the other side. |
| `random` | none | Strength of a random drift. |
| `g` | none | Gravity. Negative pulls up. |
| `f` | none | A constant force: `[fx, fy]`. A single number applies to both axes. |
| `body` | none | An image URL or `HTMLImageElement` drawn instead of a circle. It replaces `color`. |
| `rotate` | none | Image bodies only. `true` or `"rotate"` faces the direction of motion. A number adds that many degrees per step; `[a, b]`: the amount per step goes from `a` at birth to `b` at death. |
| `emitter` | none | `"follow"`: a burst at the mouse after it moves (at most one per frame; the emitter follows the mouse with easing). No mouse move, no particles. |
| `onUpdate(ctx, width, height)` | clears the canvas | Called first in every frame, instead of the clear. `width`/`height` are the canvas size when the effect started. |
| `onParticleCreated(ctx, particle)` | loads `body` images | Called once per new particle, before its first step. It replaces the image loading. |
| `onParticleUpdate(ctx, particle)` | draws a circle or the image | Called for every particle every frame, newest first, after it moved. It replaces the drawing. |
| `onMouseDown(event)` | none | A `mousedown` on the canvas, with the native `MouseEvent` (see [Differences](#differences-from-particles-bg)). |

The particle passed to the callbacks (type `CustomParticle`) has Proton's field names: `p`, `v`, `a` (`{ x, y }`),
`old.p`, `old.v`, `radius`, `scale`, `alpha`, `rotation` (degrees), `color`, `rgb` (`{ r, g, b }`), `life`, `age`,
`energy` (1 at birth, 0 at death), `dead`, `mass`, `body`, `id` and `data`. Particles are pooled: an object is reused
after its particle dies, and its `data` is emptied. The types `CustomConfig`, `CustomParticle`, `CustomRange`,
`CustomPair` and `CustomColor` are exported.

## Faithful quirks

The goal is that a page looks the same after switching from particles-bg. So the port keeps the original's visible
oddities, and issues the same canvas calls in these cases too:

- **Colors that are not 6-digit hex.** Where particles-bg turns `color` into an `rgba()` veil or line color, only
  6-digit hex works. Anything else becomes `rgba(undefined,undefined,undefined, a)`, an invalid color that the canvas
  spec says to ignore, so the veil keeps the previous fill color. Particle colors go through Proton's parser, which
  misreads 3-digit hex: `#333` becomes `rgba(51,3,NaN,a)`. A named color gives `NaN` channels.
- **No composite operation.** particles-bg sets a composite mode per effect (`darker`, `lighter`, `darken`, `xor`), but
  sets it before it sizes the canvas, and sizing a canvas resets its context state (canvas spec). The port draws with
  the default `source-over` and never sets one.
- **Resizing** follows each effect's original handler. `ball`, `color`, `polygon` and `fountain` update nothing:
  their spawn points and bounce walls keep the size the effect started with. The others update their wrap or bounce
  area, and their spawn points stay where they were. A resize clears the canvas.
- **custom config rules**, as listed above: falsy values fall back to the defaults, `color: [a, b]` is a start and an
  end, `rps` is a delay, and a single number for `f` is a diagonal force.
- **Fixed step**: one 0.0167 s step per animation frame, whatever the display's refresh rate.
- **No limit on `num`.** Every particle is simulated and drawn each frame, so very large values (tens of thousands)
  stall the page or run out of memory, as in particles-bg. `polygon` is the steep one: `num` also sets the size of
  every break-up burst, so the shape count compounds; above about 50 it can miss frames.
- **Invalid colors that crash particles-bg crash here too.** `circle`, `cobweb` and `tadpole` need `color` to be a
  non-empty string or list of strings; `[]` or a number throws on every frame, as in particles-bg (see the error rule
  under [Differences](#differences-from-particles-bg)).

## Differences from particles-bg

Runtime improvements, which change when frames run but not what a frame draws:

- **Nothing animates** when the user prefers reduced motion (`respectReducedMotion`, default `true`).
- **The loop pauses** while the page is hidden and while the canvas is off screen.
- **The first frame comes as soon as the canvas has a size**, without particles-bg's 100 ms delay and its 10 Hz size
  polling. A `ResizeObserver` tracks the size (or a window `resize` listener without one). The canvas is resized, and
  cleared, only when its size really changes.
- **`destroy()` (or unmounting) removes everything**: the frame loop, every listener (including `custom`'s follow-mode
  `mousemove`) and every observer. particles-bg's `tadpole` never stopped its loop. `polygon` frees the emitters
  it is done with, where particles-bg kept them all.
- **A context failure is harmless**: if the browser refuses a 2D context, nothing runs and nothing throws.
- **Errors are bounded.** An error thrown in one frame (say, from a `custom` callback) is rethrown and the loop goes
  on, as particles-bg's did; an error in two frames in a row stops the loop for good, so a persistent error reaches
  the page's error reporting twice instead of on every frame. (0.1.x stopped at the first error.)
- **Reproducible runs**: every random draw goes through `random`. Given the same sequence of numbers that
  particles-bg's `Math.random` returned, every effect except `thick` (see below) makes the same canvas calls, frame
  for frame. The test suite checks this against particles-bg 2.5.5 itself.

Deliberate deviations:

- **Props and options are read once**, at mount. particles-bg re-read `color` every frame in `ball`, `lines` and
  `thick`. With `type="random"`, the effect is drawn once per mount from `random`. particles-bg drew it again on every
  render. A new `type` that names another effect starts it on a fresh canvas, as particles-bg did; any other prop
  change keeps the running effect, and `config.onMouseDown` is the one from when the effect started: an inline
  callback that reads state sees that render's state. Give the component a `key` that changes to start over with new
  props.
- **`onMouseDown` receives the native `MouseEvent`** from a `mousedown` listener on the canvas, in `mount` and in
  `<ParticlesBg>`. particles-bg passed React's synthetic event, which carries the same fields (`clientX`, `offsetX`,
  `button`, ...). The listener belongs to the running effect, so it is not attached under reduced motion, without a
  2D context or before the canvas has a size; particles-bg called it in every state.
- **The canvas background** (`color` of `thick` and `lines`) is set when the effect starts, so it stays unset under
  reduced motion. particles-bg set it at mount. `destroy()` leaves it set: to reuse the canvas for another effect,
  clear `canvas.style.backgroundColor` yourself (particles-bg's canvas went away with its component).
- **Image bodies are cached per mount**, not page-wide. A remounted `custom` effect waits for its images to load
  again, which the browser cache usually makes instant.
- **`particle.rotation` with `rotate: true`** is `NaN` before the particle's first step, where Proton had the string
  `"VelocityNaN"`. Either way, the first step replaces it with the direction of motion.
- **Not included**: the internal `Canvas` callbacks of particles-bg (`onCanvasInited`, `onCanvasDidMount`,
  `onResize`) and a composite-operation option. They were never part of its public props.

## Thick

`thick` is the 0.1.x engine with particles-bg's `num` and `color` added on top. `mount(canvas)` without new options
behaves exactly as in 0.1.x, including for a seeded `random`. Each frame matches Proton 4.2.1's to about 7e-12.
It does not replay particles-bg's random sequence: it uses 6 draws per new particle where Proton uses 10. So the
same seed gives a different, equally random-looking picture.

## Accessibility

- With `prefers-reduced-motion: reduce` (and `respectReducedMotion` left at `true`) nothing is animated: the loop
  never starts. The preference is read once, when the effect mounts.
- The canvas is decorative and is rendered with `aria-hidden="true"` by both React components. Add the attribute
  yourself when you use `mount` on your own canvas.
- The loop pauses while the page is hidden and while the canvas is off screen.

## Browser support

Ships ES2022 as ES modules. It needs `<canvas>` 2D and `requestAnimationFrame`. It uses
`ResizeObserver`, `IntersectionObserver` and `matchMedia` when present (without `ResizeObserver` it listens to window
resize).

Minimum versions: Chrome and Edge 85, Firefox 79, Safari and iOS Safari 16. These come from MDN's compat data
(`@mdn/browser-compat-data` 8.1.11) for the newest syntax in the built `dist/index.js`: the `??=` operator (Chrome
and Edge 85, Firefox 79) and public class fields (Safari 16; MDN lists Safari 14.1-15.6 as partial). They are derived,
not tested on those versions.

Tested before release, in Playwright's browser builds (Safari itself and mobile browsers were not run): Chrome
Headless Shell 159, Firefox 159 and WebKit 27.2 (Safari's engine). In each, the 10 effects other than `thick` drew
pixel-identical frames to particles-bg 2.5.5 given the same random sequence, the canvas behavior behind
[Faithful quirks](#faithful-quirks) held (invalid colors ignored, sizing resets the context), and the pages logged no
errors. Firefox and WebKit were also run under reduced motion: nothing animated. The Chromium run used an earlier
build of the effects, before the last review fixes; the Firefox and WebKit runs used the 1.0.0 core
(`dist/index.js`).

`nebula-particles/react` works with React 16.14 and later (16.14, 17, 18 and 19; peer range `>=16.14.0`), with
`ReactDOM.render` or `createRoot`, and renders on the server with `react-dom/server` (an empty `<canvas>`; the effect
starts in the browser). Its typings work with `@types/react` 16.14 and later. `npm run check:react`, also a CI job,
checks the packed package against React 16.14.0, 17.0.2, 18.3.1 and the latest 19: install without
`--legacy-peer-deps`, import and server-render in Node, mount, switch and unmount in jsdom, and a strict TypeScript
consumer. It runs no bundler: React 16 and 17 projects on webpack 4 cannot use this package (see
[Migrating from particles-bg](#migrating-from-particles-bg)).

## Credits

The effects, their palettes and the `"random"` weights are ported from
[particles-bg](https://github.com/lindelof/particles-bg) by lindelof. The particle engine underneath is a port of the
parts of [Proton](https://github.com/drawcall/Proton) 4.2.1 that particles-bg uses. Both are MIT licensed, see
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Releases

0.1.0 has no npm provenance: it was published by hand. Later versions are published from GitHub Actions with
provenance.

## License

MIT, see [LICENSE](./LICENSE).
