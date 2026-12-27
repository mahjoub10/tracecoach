import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const target = "http://127.0.0.1:8777";

export default defineConfig({
  root: "web",
  plugins: [react()],
  build: {
    license: { fileName: "licenses.md" },
    outDir: "../plugin/dist/web",
    emptyOutDir: true,
    rollupOptions: {
      output: { entryFileNames: "assets/[name].js", chunkFileNames: "assets/[name].js", assetFileNames: "assets/[name][extname]" },
    },
  },
  // While developing, the API is served by `npm start`; the origin is rewritten to pass its check.
  server: { host: "127.0.0.1", proxy: { "/api": { target, changeOrigin: true, headers: { origin: target } } } },
  test: { root: ".", include: ["tests/**/*.test.ts"], testTimeout: 20_000 },
} as Parameters<typeof defineConfig>[0]);
