"use client";


import { useEffect, useRef } from "react";
import type { CSSProperties, JSX } from "react";
import { mount } from "./index.js";
import type { MountOptions } from "./index.js";

export interface NebulaParticlesProps extends MountOptions {
  className?: string;
  style?: CSSProperties;
}

/** Renders one `<canvas aria-hidden="true">` and runs the effect on it. Options are read once, at mount. */
export function NebulaParticles(props: NebulaParticlesProps): JSX.Element {
  const { className, style, ...options } = props;
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const handle = mount(ref.current!, options);
    return () => handle.destroy();
    // Options are read once at mount, by design: the empty dependency list is intentional.
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={className} style={style} />;
}
