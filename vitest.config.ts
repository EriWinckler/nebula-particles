import { defineConfig } from "vitest/config";

export default defineConfig({
  // The parity tests replay hundreds of frames of the original against the port.
  test: { testTimeout: 120_000 },
});
