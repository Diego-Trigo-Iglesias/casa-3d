import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/casa-3d/",
  build: { target: "es2023", chunkSizeWarningLimit: 850 },
  test: { include: ["tests/**/*.test.ts"] },
});
