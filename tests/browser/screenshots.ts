/** Makes the pictures of the README again: `npm run screenshots`. */
import { resolve } from "node:path";
import { test } from "vitest";
import { serve } from "../../src/server/serve";
import { demo } from "./demo";
import { openBrowser } from "./world";

const SIZE = { width: 1440, height: 860 };

test.concurrent.each(["en", "fr"] as const)("pictures in %s", async (lang) => {
  const { paths, claude } = demo(lang);
  const server = await serve(paths, { port: 0, claude, web: resolve("plugin/dist/web") });
  const browser = await openBrowser();
  try {
    const context = await browser.newContext({
      viewport: SIZE,
      deviceScaleFactor: 2,
      locale: lang,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    // A plausible home folder in place of the temporary one. The live events are a stream, and hold no folder.
    await context.route(/\/api\/(?!events|stream)/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll(paths.home, "/Users/me") });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const shoot = async (name: string) => {
      await page.waitForTimeout(1000); // the graph finds its place
      await page.screenshot({ path: resolve(`docs/${name}${lang === "fr" ? ".fr" : ""}.png`) });
    };
    const base = `http://127.0.0.1:${server.port}/`;
    const show = (view: string) => page.goto(`${base}#${view}`);

    await page.goto(`${base}?${new URLSearchParams({ ticket: server.ticket(), session: "shop/cart" })}`);
    await page.locator(".node").first().waitFor();
    // The failed test, with what it received and gave back.
    await page.locator("aside .step.failed").locator(".detail").click();
    await page.locator("aside .call-preview").waitFor();
    await page.locator("aside .step.failed").evaluate((step) => step.scrollIntoView({ block: "center" }));
    await shoot("live");
    await page.locator("aside .call-preview button").last().click();
    await page.locator("dialog.call-window").waitFor();
    await shoot("call");
    await page.keyboard.press("Escape");
    for (const view of ["home", "usage", "improve"]) {
      await show(view);
      await page.waitForLoadState("networkidle");
      await shoot(view);
    }
  } finally {
    await browser.close();
    await server.close();
  }
});
