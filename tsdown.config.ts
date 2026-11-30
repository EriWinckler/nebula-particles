import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/index.ts", react: "src/react.tsx" },
  format: "esm",
  dts: true,
  platform: "neutral",
  target: "es2022",
  // react.tsx imports the core as "./index.js". Keeping that import external stops the bundler from
  // hoisting the shared modules into a third chunk, so the package is exactly index + react (+ typings).
  deps: { neverBundle: [/^\.\/index\.js$/] },
});
