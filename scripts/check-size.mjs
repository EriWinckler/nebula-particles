// Size and shape guard for the published build (run after `npm run build`).
//
// Fails when:
// - dist/ holds anything but index.js, index.d.ts, react.js and react.d.ts;
// - dist/react.js imports anything but react and ./index.js (a deeper import makes tsdown emit a shared chunk, a
//   fifth file; `react/jsx-runtime` does not resolve under Node ESM or webpack 5 with React 16.14/17);
// - `import { mount } from "nebula-particles"` (the thick-only path) bundles, minified, to more than 4,000 B gzipped;
// - `import { NebulaParticles } from "nebula-particles/react"` bundles to more than 4,500 B gzipped, or pulls in
//   effect code (any effect's palette string), i.e. tree shaking of the effects stopped working.
import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { rolldown } from "rolldown";
import { parseSync } from "rolldown/utils";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

const DIST_FILES = ["index.d.ts", "index.js", "react.d.ts", "react.js"];
const REACT_IMPORTS = new Set(["react", "./index.js"]);
const MOUNT_LIMIT = 4000;
const REACT_LIMIT = 4500;
// Strings only the other effects hold (color/fountain/custom, ball, circle, square, polygon palettes; tadpole's and
// cobweb's defaults); none may reach a bundle that only uses thick.
const EFFECT_MARKERS = ["#529B88", "#36aaf3", "#74b9ff", "#fad390", "#f6b93b", "#bbb", "rgba(3, 3, 3, "];

const failures = [];

const files = (await readdir(dist)).sort();
if (files.join() !== DIST_FILES.join()) {
  failures.push(`dist/ must hold exactly ${DIST_FILES.join(", ")}; found: ${files.join(", ") || "nothing"}`);
}

const reactPath = join(dist, "react.js");
const reactCode = await readFile(reactPath, "utf8");
const { program, errors } = parseSync(reactPath, reactCode);
if (errors.length > 0) failures.push(`dist/react.js does not parse: ${errors[0].message}`);
const reactImports = program.body
  .filter((node) => /^(Import|ExportAll|ExportNamed)Declaration$/.test(node.type) && node.source)
  .map((node) => node.source.value);
for (const source of reactImports) {
  if (!REACT_IMPORTS.has(source)) failures.push(`dist/react.js imports "${source}"; allowed: ${[...REACT_IMPORTS].join(", ")}`);
}
if (/\bimport\s*\(|\brequire\s*\(/.test(reactCode)) failures.push("dist/react.js has a dynamic import or require");

/** Bundles `code` (an ES module importing dist/ by absolute path), minified, and returns its text. */
async function bundle(code) {
  const id = "\0check-size-entry";
  const build = await rolldown({
    input: id,
    external: [/^react(\/|$)/],
    plugins: [{ name: "check-size-entry", resolveId: (source) => (source === id ? id : null), load: (source) => (source === id ? code : null) }],
    logLevel: "silent",
  });
  const { output } = await build.generate({ format: "esm", minify: true });
  await build.close();
  if (output.length !== 1) failures.push(`expected one chunk for ${code}, got ${output.length}`);
  return output[0].code;
}

const cases = [
  { label: 'import { mount } from "nebula-particles"', code: `export { mount } from ${JSON.stringify(join(dist, "index.js"))};`, limit: MOUNT_LIMIT },
  { label: 'import { NebulaParticles } from "nebula-particles/react"', code: `export { NebulaParticles } from ${JSON.stringify(reactPath)};`, limit: REACT_LIMIT },
];

for (const { label, code, limit } of cases) {
  const text = await bundle(code);
  const gzipped = gzipSync(text).length;
  console.log(`${label}: ${text.length} B minified, ${gzipped} B gzipped (limit ${limit} B)`);
  if (gzipped > limit) failures.push(`${label} is ${gzipped} B gzipped, over the ${limit} B limit`);
  const leaked = EFFECT_MARKERS.filter((marker) => text.includes(marker));
  if (leaked.length > 0) failures.push(`${label} pulls in effect code (found ${leaked.join(", ")})`);
}

console.log(`dist/: ${files.join(", ")}`);
console.log(`dist/react.js imports: ${reactImports.join(", ")}`);

if (failures.length > 0) {
  for (const failure of failures) console.error(`check:size: ${failure}`);
  process.exit(1);
}
console.log("check:size: ok");
