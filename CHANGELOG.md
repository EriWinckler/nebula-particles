# Changelog

## 1.0.0

1.0.0 is the first stable API: from here on versions follow semver, and a breaking change comes only in a new major
version.

All 11 effects of particles-bg 2.5.5, so nebula-particles can replace it. Code written for 0.1.x keeps working:
`mount(canvas)` and `<NebulaParticles />` without new options draw exactly what 0.1.1 drew. The two changes it can
notice are the last two bullets (errors thrown in a frame, and the new `MountOptions` keys).

- New effect exports: `color`, `ball`, `lines`, `thick`, `circle`, `cobweb`, `polygon`, `square`, `tadpole`,
  `fountain` and `custom`. Each one is a separate export, so a bundle holds only the effects it imports (a
  thick-only `import { mount }` stays under 4 kB gzipped).
- New `mount` options, also props of `<NebulaParticles>`: `effect`, `num` and `color` (particles-bg's meaning per
  effect), and `config` for `custom`.
- `thick` now reads particles-bg's `num` (particle count, when `count` is not set) and `color` (canvas background
  and trail tint).
- New `<ParticlesBg type num color bg config />` in `nebula-particles/react`, a drop-in for particles-bg's component
  (plus a `random` prop). `type="random"` uses particles-bg's weights, drawn once per mount.
- `custom` reads all 22 of particles-bg's config keys, including follow mode (`emitter: "follow"`), image bodies and
  the four callbacks. Callbacks get a particle with Proton's field names (type `CustomParticle`). `onMouseDown`
  receives the native `MouseEvent`.
- Every effect makes the same canvas calls as particles-bg 2.5.5, frame for frame, given the same random sequence
  (`thick` excepted, see the README). Its visible quirks are kept on purpose, for example colors that are not 6-digit
  hex. Every effect also runs on this package's runtime: nothing under reduced motion, paused while hidden or off
  screen, and full cleanup on `destroy()`. This fixes particles-bg's leaks (`tadpole` never stopped, `polygon` kept
  every emitter).
- New types: `Effect`, `EffectEnv`, `EffectName`, `EffectRun`, `CustomConfig`, `CustomParticle`, `CustomRange`,
  `CustomPair`, `CustomColor` and `ParticlesBgProps`.
- `nebula-particles/react` supports React 16.14 and 17, as particles-bg did: the peer range is now
  `>=16.14.0` (was `>=18`), so npm no longer refuses the install next to React 16 or 17. Unlike particles-bg, the
  package needs a bundler, if one is used, that reads package `exports` and parses ES2022 syntax: webpack 5, not
  webpack 4 (for example in Create React App 4). The components call
  `createElement` instead of importing `react/jsx-runtime`, which Node and webpack 5 cannot resolve from an ES module
  against React 16/17, and return `ReactElement` (older `@types/react` 16/17 have no `JSX` export).
- The demo page has an effect picker, and the selection is kept in the URL hash (`#ball`).
- Changed: an error thrown inside a frame no longer stops the loop at once. One failing frame is rethrown and the
  loop goes on (as in particles-bg); a second failing frame in a row stops it for good. 0.1.x stopped at the first.
- `MountOptions` gains the keys `effect`, `num`, `color` and `config`. A TypeScript interface that extends
  `MountOptions` and declares one of these names with another type must rename it.

## 0.1.1

Same code as 0.1.0. First release published from GitHub Actions through npm trusted publishing, so it
carries npm provenance (a signed link from the package to the exact source commit and workflow run).

## 0.1.0

First release: a framework-free canvas core (`nebula-particles`) and a React component
(`nebula-particles/react`) for the glowing, drifting "thick" particle effect. Published by hand, so this
version has no npm provenance.
