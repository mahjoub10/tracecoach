import { cpSync, rmSync } from "node:fs";
import { defineConfig } from "vite";

/** The VS Code and Cursor extension: one file, with the built program of the plugin beside it. */
export default defineConfig({
  plugins: [
    {
      name: "add-program",
      closeBundle() {
        rmSync("vscode/dist/program", { recursive: true, force: true });
        cpSync("plugin/dist", "vscode/dist/program", { recursive: true });
        cpSync("LICENSE", "vscode/LICENSE");
        cpSync("plugin/.claude-plugin/icon.png", "vscode/icon.png");
      },
    },
  ],
  build: {
    ssr: "vscode/src/extension.ts",
    target: "node22",
    outDir: "vscode/dist",
    emptyOutDir: true,
    minify: false,
    rollupOptions: { external: ["vscode"], output: { format: "cjs", entryFileNames: "extension.cjs" } },
  },
});
