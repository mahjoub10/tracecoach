import { defineConfig } from "vitest/config";

/** Apart from the other tests: these need Google Chrome and the built page. `--mode screenshots` makes the pictures of the README. */
export default defineConfig(({ mode }) => ({
  test: {
    include: [mode === "screenshots" ? "tests/browser/screenshots.ts" : "tests/browser/*.browser.ts"],
    testTimeout: 60_000,
    hookTimeout: 30_000,
  },
}));
