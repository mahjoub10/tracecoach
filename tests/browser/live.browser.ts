/** What a reader does in the Live view, in a real Chrome. Needs the built page: `npm run test:browser` builds it first. */
import type { Browser, BrowserContext, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { asks, DESK, ends, openBrowser, PHONE, setVisible, uses, World } from "./world";

const FAILED = 3;

let browser: Browser;
let context: BrowserContext;
let page: Page;
let world: World;
let broken: string[];

beforeAll(async () => {
  browser = await openBrowser();
});
afterAll(() => browser?.close());
beforeEach(async () => {
  world = new World();
  const cwd = world.paths.home;
  // Seven tools used twice: the one used once is folded in the graph.
  const common = ["Read", "Edit", "Write", "Grep", "Glob", "WebFetch"].flatMap((name) =>
    [1, 2].flatMap((n) => uses(`${name}${n}`, name, {})),
  );
  world.conversation(
    "work",
    asks("Corrige la page", cwd),
    ...common,
    ...uses("bash1", "Bash", { command: "npm test" }, true),
    ...uses("bash2", "Bash", { command: "npm run build" }),
    ...uses("rare", "mcp__db__query", { sql: "select 1" }, true),
    ...uses("spawn", "Agent", { prompt: "cherche" }),
    ends(),
  );
  world.subagent("work", "z9", "spawn", ...uses("deep", "Read", { file_path: "/x/deep.ts" }, true));
  world.conversation("calm", asks("Dis bonjour", cwd), ...uses("ok", "Bash", { command: "echo bonjour" }), ends());
  await world.start();
  context = await browser.newContext({ viewport: DESK });
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
  broken = [];
  page.on("pageerror", (error) => broken.push(String(error)));
});
afterEach(async () => {
  await context?.close();
  await world?.cut();
  expect(broken).toEqual([]);
});

const failures = () => page.locator(".failures");
const facts = async () => (await page.locator(".facts-line").innerText()).split("Cache")[0]!.replace(/\s+/g, " ");
const button = (name: string | RegExp) => page.getByRole("button", { name });
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.each([
  ["desktop", DESK],
  ["phone", PHONE],
])("lists the failed calls and shows each one in the graph (%s)", async (_, size) => {
  await page.setViewportSize(size);
  await page.goto(world.url({ session: "work" }));
  await failures().waitFor();
  expect(await failures().innerText()).toBe(`${FAILED} échecs`);
  await failures().focus();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: `${FAILED} appels en échec` }).waitFor();
  expect(await page.locator(".view .step").count()).toBe(FAILED);
  expect(await overflow()).toBeLessThanOrEqual(0);

  // A tool on the screen, one behind "more tools", and one inside a folded sub-agent.
  for (const [command, card] of [
    ["npm test", "Bash"],
    ["select 1", "db"],
    ["/x/deep.ts", "Read"],
  ] as const) {
    const step = page.locator(".view .step", { hasText: command });
    await step.getByRole("button", { name: "Voir dans le graphe" }).click();
    const chosen = page.locator(".node.selected");
    await chosen.waitFor();
    expect(await chosen.locator("strong").innerText()).toBe(card);
    await expect.poll(() => isInside(".node.selected", ".view"), { timeout: 5000 }).toBe(true);
    if (size === PHONE) await button("Détails").click();
    await page.locator("aside h3", { hasText: "Appel choisi" }).waitFor();
    const preview = page.locator("aside .call-preview").first();
    await preview.waitFor();
    expect(await preview.innerText()).toMatch(new RegExp(`${command}[\\s\\S]+Exit code 1`));
    if (size === PHONE) await button("Détails").click();
    await failures().click();
  }
  await button("Afficher tous les messages").click();
  await page.locator(".turn").first().waitFor();
});

const isInside = (inner: string, outer: string) =>
  page.evaluate(
    ([a, b]) => {
      const [one, all] = [a, b].map((selector) => document.querySelector(selector!)!.getBoundingClientRect());
      return one!.left >= all!.left && one!.right <= all!.right && one!.top >= all!.top && one!.bottom <= all!.bottom;
    },
    [inner, outer],
  );

test("shows no command when nothing failed", async () => {
  await page.goto(world.url({ session: "calm" }));
  await page.locator(".facts-line button", { hasText: "$" }).waitFor();
  expect(await failures().count()).toBe(0);
});

test("says that the cost is an estimate, and how it is shared", async () => {
  await page.goto(world.url({ session: "work" }));
  await failures().waitFor();
  expect(await facts()).toContain("Coût API estimé");
  await page.locator(".facts-line button", { hasText: "$" }).click();
  const split = page.locator(".view .block").first();
  expect(await split.innerText()).toMatch(/Sous-agents compris[\s\S]+Conversation principale[\s\S]+Sous-agents/);
});

test("explains a failure at the start, then recovers without reloading", async () => {
  await page.route("**/api/sessions", (route) => route.abort());
  await page.goto(world.url({ view: "live" }));
  await page.locator(".offline").waitFor();
  expect(await page.locator(".view").innerText()).toContain("n'ont pas pu être lues");
  await button("Réglages").click();
  expect(await page.locator("dialog").innerText()).toContain("ne répond pas");
  await page.unroute("**/api/sessions");
  await page.locator("dialog").getByRole("button", { name: "Réessayer" }).click();
  await page.locator("dialog").getByText("Langue").waitFor(); // the real settings take the place of the explanation
  await page.keyboard.press("Escape");
  await page.locator(".offline").waitFor({ state: "detached" });
  await page.locator(".node").first().waitFor();
});

test("survives a cut in the middle of a conversation, without losing or repeating anything", async () => {
  await page.goto(world.url({ session: "work" }));
  await failures().click();
  const step = page.locator(".view .step", { hasText: "select 1" });
  await step.getByRole("button", { name: "Voir dans le graphe" }).click();
  await page.locator(".node.selected").waitFor();
  const before = await facts();
  expect(before).toContain("Appels d'outils 17 ");

  await world.cut();
  await page.locator(".offline", { hasText: "Dernières données reçues à" }).waitFor();
  expect(await facts()).toBe(before);
  // Meanwhile, Claude goes on, and another conversation becomes the latest one.
  world.add("work", ...uses("late1", "Bash", { command: "npm run lint" }), ...uses("late2", "Bash", { command: "git status" }, true));
  world.conversation("newer", asks("Autre chose", world.paths.home), ends());

  await world.start();
  await page.locator(".offline").waitFor({ state: "detached", timeout: 20_000 });
  await page.locator(".failures", { hasText: `${FAILED + 1} échecs` }).waitFor();
  expect(await facts()).toContain("Messages 1 Appels d'outils 19 ");
  expect(await page.locator(".title-pick").innerText()).toContain("Corrige la page");
  expect(await page.locator(".node.selected strong").innerText()).toBe("db");

  world.add("work", ...uses("late3", "Bash", { command: "ls" })); // the live stream works again
  await expect.poll(facts, { timeout: 5000 }).toContain("Appels d'outils 20 ");
});

test("stops asking for the list while hidden, and still follows the conversation", async () => {
  await page.goto(world.url({ session: "work" }));
  await failures().waitFor();
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/sessions")) asked++;
  });
  await setVisible(page, false);
  await page.waitForTimeout(300);
  asked = 0;
  world.add("work", ...uses("hidden", "Bash", { command: "ls" }));
  await page.waitForTimeout(6000); // more than one round
  expect(asked).toBe(0);
  expect(await facts()).toContain("Appels d'outils 18 ");
  await setVisible(page, true);
  await expect.poll(() => asked).toBe(1);
});

test("shows what a call received and gave back: in the panel, in a window, then in a tab", async () => {
  const long = Array.from({ length: 300 }, (_, i) => `ligne ${i + 1}`).join("\n");
  world.add(
    "calm",
    ...uses("big", "Bash", { command: "cat journal.txt", description: "Lire le journal" }, false, `TOKEN=abcdef123\n${long}`),
  );
  await page.goto(world.url({ session: "calm" }));
  const step = page.locator("aside .step", { hasText: "cat journal.txt" });
  await step.locator(".detail").focus();
  await page.keyboard.press("Enter");
  const preview = step.locator(".call-preview");
  await preview.waitFor();
  const start = await preview.innerText();
  for (const part of ["Entrée", "Commande", "cat journal.txt", "Sortie", "TOKEN=***", "ligne 7 …", "301 lignes"])
    expect(start).toContain(part);
  expect(start).not.toContain("ligne 8");

  await preview.getByRole("button", { name: /Tout voir/ }).click();
  const dialog = page.locator("dialog.call-window");
  await dialog.waitFor();
  const full = await dialog.innerText();
  for (const part of ["Lire le journal", "ligne 300", "301 lignes"]) expect(full).toContain(part);
  expect(full).not.toContain("abcdef123");
  const [tab] = await Promise.all([context.waitForEvent("page"), dialog.getByRole("link", { name: "Ouvrir dans un onglet" }).click()]);
  await tab.getByRole("heading", { name: "Bash" }).waitFor();
  expect(await tab.locator("main, body").first().innerText()).toContain("ligne 300");
  await tab.close();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });

  // A short one needs no window.
  const small = page.locator("aside .step", { hasText: "echo bonjour" });
  await small.locator(".detail").click();
  await small.getByRole("button", { name: "Agrandir" }).waitFor();
  await page.setViewportSize(PHONE);
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("finds something in the graph, and comes back to the latest activity", async () => {
  await page.goto(world.url({ session: "work" }));
  await page.locator(".graph-tools").waitFor();
  const bright = () => page.locator(".node:not(.dim) strong").allInnerTexts();
  const all = (await bright()).length;
  await page.getByRole("button", { name: "Échecs", exact: true }).click();
  await expect.poll(bright).toEqual(["3 autres outils", "explorer"]); // folded cards answer for what they hide
  expect(await page.locator(".graph-tools [role=status]").innerText()).toBe("2 carte(s), 3 appel(s)");
  await page.getByLabel("Chercher dans le graphe").fill("npm TEST");
  await expect.poll(bright).toEqual(["3 autres outils"]);
  await page.getByLabel("Chercher dans le graphe").fill("rien de tel");
  await page.getByText("Rien trouvé").waitFor();
  await page.getByLabel("Chercher dans le graphe").fill("");
  await page.getByRole("button", { name: "Tout", exact: true }).click();
  await expect.poll(bright).toHaveLength(all);

  await button("Dernière activité").click();
  await page.locator(".node.selected").waitFor();
  const chosen = await page.locator(".node.selected strong").innerText();
  await page.locator("aside h3", { hasText: "Appel choisi" }).waitFor();
  // Claude goes on: the reader stays where they are.
  world.add("work", ...uses("more", "Bash", { command: "git log" }));
  await expect.poll(facts).toContain("Appels d'outils 18 ");
  expect(await page.locator(".node.selected strong").innerText()).toBe(chosen);
});

test("puts the menu under the thumb on a phone, without hiding anything", async () => {
  await page.setViewportSize(PHONE);
  await page.goto(world.url({ session: "work" }));
  await failures().waitFor();
  const bar = page.locator(".tab-bar");
  expect(await bar.locator("> *").allInnerTexts()).toEqual(["Accueil", "En direct", "Historique", "Conso", "Plus"]);
  expect(await overflow()).toBeLessThanOrEqual(0);
  // At the end of the page, the last command is above the bar.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const bottom = async (selector: string) => page.locator(selector).evaluate((e) => e.getBoundingClientRect());
  expect((await bottom(".composer")).bottom).toBeLessThan((await bottom(".tab-bar")).top + 1); // less than a pixel
  await button("Plus").click();
  await page.locator(".sheet").getByRole("button", { name: "Réglages" }).click();
  await page.locator("dialog.settings").getByText("Langue").waitFor();
  await page.keyboard.press("Escape");
  await button("Plus").click();
  await page.locator(".sheet").getByRole("link", { name: "Boîte à outils" }).click();
  await page.getByRole("heading", { name: "Boîte à outils" }).waitFor();
  expect(await page.locator(".sheet").count()).toBe(0);
  await page.setViewportSize(DESK);
  await page.getByRole("link", { name: "Améliorer" }).waitFor(); // back to the full menu
});
