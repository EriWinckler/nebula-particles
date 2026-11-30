# nebula-particles

## TL;DR

Glowing, drifting canvas particles that shift color over time and leave soft trails. A framework-free core
(`mount(canvas)`) and a React component (`<NebulaParticles />`). TypeScript, ES modules, no runtime
dependencies. [Live demo](https://eriwinckler.github.io/nebula-particles/).

## Install

```sh
npm install nebula-particles
```

React is an optional peer dependency (`>=18`), needed only for `nebula-particles/react`.

## Usage

### Plain JavaScript

```js
import { mount } from "nebula-particles";

const handle = mount(document.querySelector("canvas"), { count: 120 });

handle.pause();
handle.resume();
handle.destroy(); // stops the loop, removes every listener and observer
```

The canvas pixel size follows its CSS box (no `devicePixelRatio` scaling), so give the canvas a size in CSS.
The effect paints a translucent black veil each frame to make the trails, so over a colored background use
`mix-blend-mode: screen` on the canvas:

```css
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  mix-blend-mode: screen;
}
```

### React

```tsx
import { NebulaParticles } from "nebula-particles/react";

export function Hero() {
  return <NebulaParticles className="nebula" />;
}
```

The component renders one `<canvas aria-hidden="true">` and accepts every option below plus `className` and
`style`. Options are read once, when the component mounts.

### Engine only

`createState`, `step`, `resize` and `draw` are exported from `nebula-particles` for custom loops and
tests. `step` advances one fixed frame (dt 0.0167 s) with the random source you pass in, so a seeded
generator gives a reproducible run.

## Options

All optional. Speeds and forces use the units of the original effect.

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
| `trailAlpha` | `0.02` | Alpha of the black veil painted each frame; lower means longer trails. |
| `attraction` | `{ force: 3, radius: 200 }` | Pull toward a point that jumps to a random position. |
| `repulsion` | `{ force: 3, radius: 300, offsetY: -100 }` | Push away from a point that starts `offsetY` px from the center and then jumps randomly. |
| `drift` | `{ x: 20, y: 15, delay: 0.15 }` | Random impulse up to `x` and `y` (x100 px/s^2) at most every `delay` seconds. |
| `damping` | `0.008` | Fraction of velocity lost per frame. |
| `retargetEvery` | `200` | Frames between jumps of the attraction and repulsion points. |
| `respectReducedMotion` | `true` | Do not animate when the user prefers reduced motion. |
| `random` | `Math.random` | Random source in [0, 1), for reproducible runs. |

Particles that leave one edge re-enter on the opposite one.

One frame is one fixed physics step per animation frame, as in the original, so the effect runs faster on
displays above 60 Hz.

## Accessibility

- With `prefers-reduced-motion: reduce` (and `respectReducedMotion` left at `true`) nothing is animated: the
  loop never starts. The preference is read once, when the effect mounts.
- The canvas is decorative and is rendered with `aria-hidden="true"` by the React component; add the
  attribute yourself when you use `mount` on your own canvas.
- The loop pauses while the page is hidden and while the canvas is off screen.

## Browser support

Ships ES2022 as ES modules. Needs `<canvas>` 2D and `requestAnimationFrame`; uses `ResizeObserver`,
`IntersectionObserver` and `matchMedia` when present (without `ResizeObserver` it listens to window resize).

## Credits

The physics comes from [Proton](https://github.com/drawcall/Proton) and the look is modeled on the "thick"
effect of [particles-bg](https://github.com/lindelof/particles-bg). See
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Releases

0.1.0 has no npm provenance: it was published by hand. Later versions are published from GitHub Actions
with provenance.

## License

MIT, see [LICENSE](./LICENSE).
