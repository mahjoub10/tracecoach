import { defineConfig, type UserConfig } from "vite";

/** The program and the status line, each in one file without any dependency. */
export default defineConfig(
  ({ mode }): UserConfig => ({
    build: {
      ssr: mode === "statusline" ? "src/statusline.ts" : "src/cli.ts",
      target: "node22",
      outDir: "plugin/dist",
      emptyOutDir: false,
      minify: false,
      rollupOptions: { output: { entryFileNames: mode === "statusline" ? "statusline.mjs" : "coach.mjs", codeSplitting: false } },
    },
  }),
);
