// React compatibility check of the packed package (needs the network: it installs each React).
//
// Builds and packs nebula-particles, then for each React major below, in a scratch project under os.tmpdir():
// - installs react, react-dom, the latest matching @types/react, typescript and jsdom, then the tarball with a plain
//   `npm install` (no --legacy-peer-deps), so a peerDependencies range that excludes the version fails here;
// - runs scripts/react-compat-smoke.mjs in Node with no DOM (both entries import, react-dom/server renders) and in
//   jsdom (mount with the version's own root API, draw, switch <ParticlesBg type>, unmount, nothing left behind);
// - type-checks a TSX consumer with strict, skipLibCheck false and moduleResolution bundler, after a control file
//   that does not import this package (so an error inside @types/react itself is told apart from ours), against
//   the latest and the first @types/react of the major (the first 16.x/17.x typings have no `JSX` export).
//
// Usage: npm run check:react [-- 17 19]   (default: every major). Removes its scratch directory on exit.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const devVersion = (name) => JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")).version;

// The lowest supported release of 16 (the peer range's floor) and the latest 17/18/19; each major's typings, latest
// first (installed with React), then an early release. @types/react 18.0.0 is left out: it does not type-check on
// its own with skipLibCheck false (TS2307, no 'scheduler/tracing'), and its `JSX` export is not in question.
const MATRIX = [
  { major: "16", react: "16.14.0", types: ["16", "16.14.0"] },
  { major: "17", react: "17.0.2", types: ["17", "17.0.2"] },
  { major: "18", react: "18.3.1", types: ["18"] },
  { major: "19", react: "19", types: ["19", "19.0.0"] },
];
const selected = process.argv.slice(2);
const matrix = selected.length > 0 ? MATRIX.filter((entry) => selected.includes(entry.major)) : MATRIX;
if (matrix.length === 0) throw new Error(`no React major among ${selected.join(", ")}; known: 16, 17, 18, 19`);

const scratch = mkdtempSync(join(tmpdir(), "nebula-react-compat-"));
const cleanup = () => rmSync(scratch, { recursive: true, force: true });
process.on("exit", cleanup);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    cleanup();
    process.exit(130);
  });
}

/** Runs a command; returns its result, printing its output when it fails. */
function run(command, args, cwd, { timeout = 300_000, env = process.env } = {}) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout, env });
  const ok = result.status === 0 && !result.error;
  if (!ok) {
    console.log(`  $ ${command} ${args.join(" ")}  (in ${cwd})`);
    console.log(result.error ? `  ${result.error.message}` : `  exit ${result.status}`);
    console.log(`${result.stdout}${result.stderr}`.trim().replace(/^/gm, "    "));
  }
  return { ok, stdout: result.stdout ?? "" };
}

function must(result, what) {
  if (!result.ok) throw new Error(what);
  return result;
}

const NPM = ["--no-audit", "--no-fund", "--loglevel=error", "--legacy-peer-deps=false", "--strict-peer-deps=false"];

const TSCONFIG = {
  compilerOptions: {
    target: "es2022",
    module: "preserve",
    moduleResolution: "bundler",
    jsx: "react-jsx",
    strict: true,
    skipLibCheck: false,
    noEmit: true,
    types: [],
    lib: ["es2022", "dom"],
  },
};

const CONTROL = `import { useRef } from "react";
import type { CSSProperties, ReactElement } from "react";

export function Plain(props: { style?: CSSProperties }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  return <canvas ref={ref} style={props.style} />;
}
`;

const CONSUMER = `import type { ReactElement } from "react";
import { ball, cobweb, mount } from "nebula-particles";
import type { CustomConfig, NebulaHandle } from "nebula-particles";
import { NebulaParticles, ParticlesBg } from "nebula-particles/react";
import type { NebulaParticlesProps, ParticlesBgProps } from "nebula-particles/react";

const config: CustomConfig = { num: [4, 7], rps: 0.1, radius: [5, 40], life: [1.5, 3], v: [2, 3], tha: [-40, 40] };
const props: NebulaParticlesProps = { effect: ball, num: 40, color: ["#fff"], className: "bg", style: { opacity: 0.5 } };
const bg: ParticlesBgProps = { type: "custom", config, bg: { zIndex: 0 } };

export const elements: ReactElement[] = [
  <NebulaParticles />,
  <NebulaParticles {...props} />,
  <NebulaParticles effect={cobweb} respectReducedMotion={false} random={Math.random} />,
  <ParticlesBg type="cobweb" bg />,
  <ParticlesBg {...bg} />,
  NebulaParticles({}),
  ParticlesBg({ type: "random" }),
];

export function start(canvas: HTMLCanvasElement): NebulaHandle {
  return mount(canvas, { effect: ball });
}
`;

console.log("building and packing");
must(run("npm", ["run", "build", "--silent"], root), "npm run build failed");
const packed = must(run("npm", ["pack", "--json", "--pack-destination", scratch], root), "npm pack failed");
const tarball = join(scratch, JSON.parse(packed.stdout)[0].filename);
const typescript = devVersion("typescript");
const jsdom = devVersion("jsdom");

const failures = [];
for (const { major, react, types } of matrix) {
  const dir = mkdtempSync(join(scratch, `react${major}-`));
  const fail = (what) => failures.push(`React ${major}: ${what}`);
  console.log(`React ${major} (react@${react}, @types/react@${types.join(", ")})`);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: `react${major}-consumer`, private: true, type: "module" }));
  const deps = [`react@${react}`, `react-dom@${react}`, `@types/react@${types[0]}`, `typescript@${typescript}`, `jsdom@${jsdom}`];
  if (!run("npm", ["install", ...NPM, ...deps], dir).ok) {
    fail("installing React failed");
    continue;
  }
  const installed = JSON.parse(readFileSync(join(dir, "node_modules/react/package.json"), "utf8")).version;
  if (!run("npm", ["install", ...NPM, tarball], dir).ok) {
    fail(`npm install of the tarball next to react@${installed} failed (peer range?)`);
    continue;
  }
  console.log(`  installed the tarball next to react@${installed} without --legacy-peer-deps`);

  copyFileSync(join(root, "scripts/react-compat-smoke.mjs"), join(dir, "smoke.mjs"));
  for (const mode of ["ssr", "dom"]) {
    // React's development build, so its warnings reach console.error (which fails the smoke).
    const result = run(process.execPath, ["smoke.mjs", mode], dir, { timeout: 120_000, env: { ...process.env, NODE_ENV: "development" } });
    if (result.ok) console.log(`  ${result.stdout.trim().split("\n").at(-1)}`);
    else fail(`${mode} smoke failed`);
  }

  const tsc = join(dir, "node_modules/typescript/bin/tsc");
  writeFileSync(join(dir, "control.tsx"), CONTROL);
  writeFileSync(join(dir, "consumer.tsx"), CONSUMER);
  writeFileSync(join(dir, "tsconfig.control.json"), JSON.stringify({ ...TSCONFIG, files: ["control.tsx"] }));
  writeFileSync(join(dir, "tsconfig.consumer.json"), JSON.stringify({ ...TSCONFIG, files: ["consumer.tsx"] }));
  for (const [index, spec] of types.entries()) {
    if (index > 0 && !run("npm", ["install", ...NPM, `@types/react@${spec}`], dir).ok) {
      fail(`installing @types/react@${spec} failed`);
      continue;
    }
    const typesInstalled = JSON.parse(readFileSync(join(dir, "node_modules/@types/react/package.json"), "utf8")).version;
    if (!run(process.execPath, [tsc, "-p", "tsconfig.control.json"], dir).ok) {
      fail(`@types/react@${typesInstalled} does not type-check on its own (control file); the consumer check is moot`);
    } else if (run(process.execPath, [tsc, "-p", "tsconfig.consumer.json"], dir).ok) {
      console.log(`  types ok: TypeScript ${typescript}, @types/react@${typesInstalled}, skipLibCheck false`);
    } else {
      fail(`the TypeScript consumer does not compile with @types/react@${typesInstalled}`);
    }
  }
}

if (failures.length > 0) {
  console.log(`\nReact compatibility check failed:\n${failures.map((f) => `- ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(`\nReact compatibility check passed: ${matrix.map((m) => m.major).join(", ")}`);
