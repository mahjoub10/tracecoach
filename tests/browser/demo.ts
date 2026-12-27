/** A made-up week of work on an online shop, for the pictures of the README. Nothing here comes from a real conversation. */
import { utimesSync } from "node:fs";
import { join } from "node:path";
import type { Paths } from "../../src/engine/files";
import { fakeClaude, home, lines, write } from "../helpers";

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const OPUS = "claude-opus-5-6";
const HAIKU = "claude-haiku-5-5";

/** Writes one conversation as Claude Code would, with a context that grows at each step. */
class Talk {
  readonly rows: object[] = [];
  private context = 24_000;
  private steps = 0;

  private readonly id: string;
  private readonly cwd: string;
  private clock: number;
  private readonly model: string;

  constructor(id: string, cwd: string, clock: number, model = OPUS) {
    this.id = id;
    this.cwd = cwd;
    this.clock = clock;
    this.model = model;
  }

  private row(more: object, seconds: number): this {
    this.clock += seconds * 1000;
    this.rows.push({ timestamp: new Date(this.clock).toISOString(), cwd: this.cwd, ...more });
    return this;
  }

  private answers(content: object[], added: number, written: number): this {
    const usage = {
      input_tokens: 40,
      cache_read_input_tokens: this.context,
      cache_creation_input_tokens: added,
      cache_creation: { ephemeral_1h_input_tokens: added, ephemeral_5m_input_tokens: 0 },
      output_tokens: written,
    };
    this.context += added + written;
    return this.row({ type: "assistant", message: { id: `${this.id}-m${this.steps++}`, model: this.model, usage, content } }, 4);
  }

  get end(): Date {
    return new Date(this.clock);
  }

  title(aiTitle: string): this {
    return this.row({ type: "ai-title", aiTitle }, 0);
  }

  asks(text: string): this {
    return this.row({ type: "user", message: { content: text } }, 40);
  }

  uses(
    name: string,
    input: object,
    output: string,
    { failed = false, seconds = 1, added = 1800, id = `${this.id}-c${this.steps}` } = {},
  ): this {
    this.answers([{ type: "tool_use", id, name, input }], added, 260);
    return this.row(
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error: failed, content: output }] } },
      seconds,
    );
  }

  says(text: string): this {
    return this.answers([{ type: "text", text }], 600, 420).row({ type: "system", subtype: "turn_duration" }, 0);
  }
}

const FAILED_TEST = `Exit code 1

 FAIL  src/cart.test.ts > a discount applies once
AssertionError: expected 81 to be 90

- Expected   90
+ Received   81

 ❯ src/cart.test.ts:24:31
     22|   cart.apply("SUMMER10");
     23|   cart.apply("SUMMER10");
     24|   expect(cart.total()).toBe(90);

 Test Files  1 failed | 11 passed (12)
      Tests  1 failed | 47 passed (48)
   Duration  2.31s`;

/** Answers what the page asks about the account; no model is called. */
const account = (now: number) => {
  const at = (ms: number) => new Date(now + ms).toISOString();
  return {
    initialize: { models: [] },
    get_usage: {
      subscription_type: "max",
      rate_limits: {
        limits: [
          { kind: "session", group: "session", percent: 58, resets_at: at(90 * MINUTE), severity: "normal" },
          { kind: "weekly_all", group: "weekly", percent: 41, resets_at: at(2.6 * DAY), severity: "normal" },
        ],
      },
    },
    get_context_usage: { categories: [], maxTokens: 200_000 },
  };
};

export interface Demo {
  paths: Paths;
  claude: string;
}

export function demo(lang: "fr" | "en"): Demo {
  const t = (fr: string, en: string) => (lang === "fr" ? fr : en);
  const paths = home();
  const now = Date.now();
  const shop = join(paths.home, "shop");
  write(join(shop, "CLAUDE.md"), "# Shop\n\n- Run `npm test` before saying that it is done.\n");
  write(join(paths.data, "settings.json"), { lang });
  const save = (name: string, talk: Talk) => {
    const path = write(join(paths.projects, `shop/${name}.jsonl`), lines(...talk.rows));
    utimesSync(path, talk.end, talk.end);
  };

  const main = new Talk("main", shop, now - 6 * MINUTE)
    .title(t("Codes promo dans le panier", "Discount codes in the cart"))
    .asks(t("Ajoute les codes promo au panier", "Add discount codes to the cart"))
    .uses("Agent", { subagent_type: "Explore", prompt: "Where is the total computed?" }, "src/cart.ts, total()", { id: "look", seconds: 9 })
    .uses("Read", { file_path: "src/cart.ts" }, "export class Cart {…}", { added: 4200 })
    .uses("Edit", { file_path: "src/cart.ts", old_string: "total() {", new_string: "apply(code) {…}\n  total() {" }, "Done")
    .uses("Edit", { file_path: "src/pay.ts", old_string: "pay(cart)", new_string: "pay(cart, code)" }, "Done")
    .uses("Bash", { command: "npm test" }, FAILED_TEST, { failed: true, seconds: 6 })
    .says(t("Le code s'applique deux fois. Je corrige.", "The code applies twice. Fixing it."))
    .asks(t("Vérifie aussi dans le navigateur", "Check it in the browser too"))
    .uses("Edit", { file_path: "src/cart.ts", old_string: "push(code)", new_string: "add(code)" }, "Done")
    .uses("Bash", { command: "npm test" }, "Tests  48 passed (48)", { seconds: 5 })
    .uses("mcp__playwright__browser_navigate", { url: "http://localhost:5173" }, "ok", { added: 5200 })
    .uses("mcp__playwright__browser_click", { element: t("Payer", "Pay") }, "ok", { added: 5200 })
    .uses("Bash", { command: "git commit -am 'Discount codes'" }, "[main 4f1c2aa] Discount codes")
    .says(t("C'est fait : un code ne s'applique qu'une fois.", "Done: a code applies only once."));
  save("cart", main);
  const child = new Talk("child", shop, now - 5 * MINUTE, HAIKU)
    .asks("Where is the total computed?")
    .uses("Grep", { pattern: "total\\(" }, "src/cart.ts:18")
    .uses("Read", { file_path: "src/cart.ts" }, "export class Cart {…}")
    .says("src/cart.ts, total()");
  const agent = join(paths.projects, "shop/cart/subagents/agent-a1");
  write(`${agent}.jsonl`, lines(...child.rows));
  write(`${agent}.meta.json`, { agentType: "Explore", toolUseId: "look", finished: true });

  const past: [name: string, days: number, title: string, messages: number, steps: number, added: number][] = [
    ["slow", 1, t("Page produit trop lente", "Slow product page"), 9, 7, 3800],
    ["notes", 2, t("Rédige les notes de version", "Write the release notes"), 3, 2, 1500],
    ["login", 3, t("Connexion par lien magique", "Sign in with a magic link"), 6, 6, 2600],
    ["search", 4, t("Recherche sans accents", "Search without accents"), 4, 5, 2200],
    ["mail", 5, t("E-mail de confirmation", "Confirmation e-mail"), 4, 4, 1900],
  ];
  for (const [name, days, title, messages, steps, added] of past) {
    const talk = new Talk(name, shop, now - days * DAY).title(title);
    for (let m = 0; m < messages; m++) {
      talk.asks(m ? t("Continue", "Go on") : title);
      for (let s = 0; s < steps; s++)
        if (s % 3 === 2) talk.uses("Bash", { command: "npm test" }, "Tests  48 passed (48)", { added, seconds: 4 });
        else talk.uses(s % 3 ? "Edit" : "Read", { file_path: `src/${name}${s}.ts` }, "…", { added });
      talk.says(t("C'est fait.", "Done."));
    }
    save(name, talk);
  }

  const seconds = (ms: number) => Math.round((now + ms) / 1000);
  const measure = (ago: number, session: number, week: number) => ({
    ts: new Date(now - ago).toISOString(),
    session,
    sessionReset: seconds(90 * MINUTE),
    week,
    weekReset: seconds(2.6 * DAY),
  });
  write(join(paths.data, "limits.jsonl"), lines(measure(150 * MINUTE, 22, 34), measure(80 * MINUTE, 41, 38), measure(3 * MINUTE, 58, 41)));

  const answers = JSON.stringify(account(now));
  const claude = fakeClaude(
    paths.home,
    `import { createInterface } from "node:readline";
const answers = ${answers};
for await (const line of createInterface({ input: process.stdin })) {
  const { request_id, request } = JSON.parse(line);
  console.log(JSON.stringify({ type: "control_response", response: { subtype: "success", request_id, response: answers[request.subtype] } }));
}`,
  );
  return { paths, claude };
}
