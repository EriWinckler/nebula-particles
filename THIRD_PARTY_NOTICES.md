# Third-party notices

## Proton

The particle engine of `nebula-particles` is a port of the parts of [Proton](https://github.com/drawcall/Proton)
4.2.1 that particles-bg uses. It covers the emitters, the emission rate, the particle pool, the initializers (mass,
radius, life, velocity, position, body), the behaviours (alpha, scale, color, rotate, gravity, force, attraction,
repulsion, random drift, collision, cross zone), the zones, the Euler integrator with damping, the canvas renderer,
and their constants (the fixed step, the 1:100 measure, the truncated PI). The `thick` effect's engine also follows
Proton's physics constants and integration order. The license follows.

MIT License

Copyright (c) Proton authors.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Source: https://github.com/drawcall/Proton

## particles-bg

The effects of `nebula-particles` (`color`, `ball`, `lines`, `thick`, `circle`, `cobweb`, `polygon`, `square`,
`tadpole`, `fountain`, `custom`) are ported from particles-bg 2.5.5 by lindelof
(https://github.com/lindelof/particles-bg). The port covers their setup, drawing and resize code, their color
palettes and constants, the `custom` configuration keys and their defaults, the `<ParticlesBg>` props and canvas
style, and the weights of `type="random"`.

particles-bg is MIT licensed per its package.json (`"license": "MIT"`, `"author": "lindelof"`). Its package ships no
license file and no copyright line is published, so none is reproduced here. The MIT license terms it is offered
under follow.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Source: https://github.com/lindelof/particles-bg
