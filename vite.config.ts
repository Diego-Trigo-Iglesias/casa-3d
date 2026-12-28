import { defineConfig } from "vite";

export default defineConfig({
  base: "/casa-3d/",
  build: { target: "es2023", chunkSizeWarningLimit: 850 },
});
