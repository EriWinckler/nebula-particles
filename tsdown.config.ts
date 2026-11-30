import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/index.ts", react: "src/react.tsx" },
  format: "esm",
  dts: true,
  platform: "neutral",
  target: "es2022",
});
