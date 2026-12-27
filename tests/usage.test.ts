import { appendFileSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ask, summarize, weeklyValue } from "../src/engine/account";
import type { Entry } from "../src/engine/history";
import { jumps, type Measure, readMeasures, record } from "../src/engine/limits";
import { budgetReminder, sizeReminder } from "../src/engine/reminder";
import { fold, resumeCommand, search } from "../src/engine/search";
import { readSettings, saveSettings } from "../src/engine/settings";
import { statusLine } from "../src/engine/statusline";
import { retention, usageReport } from "../src/engine/usage";
import type { Account } from "../src/shared/types";
import { answer, en, fakeClaude, fr, group, home, lines, SECRET, stats, write } from "./helpers";

const ANSWERS = {
  initialize: {
    account: { email: "me@example.com", organization: "Private", subscriptionType: "Claude Pro" },
    models: [
      { value: "default", resolvedModel: "claude-opus-5-6" },
      { value: "haiku", resolvedModel: "claude-haiku-5-5", displayName: "Haiku 5.5" },
      { value: "new", displayName: "New", description: "?" },
    ],
  },
  get_usage: {
    subscription_type: "pro",
    rate_limits: {
      limits: [
        { kind: "session", group: "session", percent: 11, resets_at: "2026-01-01T12:00:00+00:00" },
        { kind: "weekly_scoped", group: "weekly", percent: 5, scope: { model: { display_name: "Opus" } } },
      ],
      seven_day_breakdown: {
        window_started_at: "2026-01-01T00:00:00+00:00",
        rows: [{ key: "claude_code", display_name: "Claude Code", percent_of_limit: 25 }],
      },
    },
  },
};

test("summarizes the account without personal data", () => {
  const data = summarize(ANSWERS, en)!;
  expect(data).toMatchObject({ plan: "pro", defaultModel: "claude-opus-5-6", context: [] });
  expect(data.limits.map((x) => x.label)).toEqual(["5-hour limit", "Weekly limit (Opus)"]);
  expect(data.models.map((m) => [m.alias, m.input])).toEqual([
    ["haiku", 0.1],
    ["new", null],
  ]);
  expect(JSON.stringify(data)).not.toMatch(/example\.com|Private/);
  expect(summarize({}, en)).toBeNull();
  expect(summarize({ initialize: {} }, en)!.limits).toEqual([]);
});

test("asks Claude Code, and accepts a refused request", async () => {
  const { home: folder } = home();
  const claude = fakeClaude(
    folder,
    `
import { createInterface } from "node:readline";
for await (const line of createInterface({ input: process.stdin })) {
  const { request_id, request } = JSON.parse(line);
  const subtype = request.subtype === "get_usage" ? "error" : "success";
  console.log(JSON.stringify({ type: "control_response", response: { subtype, request_id, response: { a: 1 } } }));
}`,
  );
  expect(Object.keys(await ask(claude, folder)).sort()).toEqual(["get_context_usage", "initialize"]);
  expect(await ask(join(folder, "missing"), folder)).toEqual({});
});

test("estimates what a week is worth", () => {
  const costs = [
    { ts: "2025-12-31T00:00:00Z", cost: 100 },
    { ts: "2026-01-02T00:00:00Z", cost: 30 },
  ];
  expect(weeklyValue(summarize(ANSWERS, en), costs)).toBe(120);
  expect(weeklyValue(null, costs)).toBeNull();
});

const NOW = Date.parse("2026-01-10T12:00:00Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const entry = (key: string, s: ReturnType<typeof stats>): Entry => ({
  info: { key, title: key, modified: 0, project: "", cwd: "" },
  path: "",
  group: group(s),
});
const parts = (more: object) => ({ reread: 0, write: 0, input: 0, output: 0, search: 0, ...more });

test("says where the limit went", () => {
  const big = stats(
    [
      answer({ ts: at(-100), context: 50_000, cached: 0, cost: 3, parts: parts({ write: 2, output: 1 }) }),
      answer({ ts: at(-90), context: 51_000, cached: 50_000, cost: 1, parts: parts({ reread: 1 }) }),
      answer({ ts: at(-10), context: 52_000, cached: 0, cost: 4, parts: parts({ write: 4 }) }), // cache lost after a break
      answer({ ts: at(-9), agent: "x", cost: 2, parts: parts({ output: 2 }) }),
      answer({ ts: at(-60 * 24 * 20), cost: 50 }), // too old
    ],
    [],
    { started: at(-100) },
  );
  const copy = stats([], [], { started: at(-5), answers: new Map(big.answers) });
  const data = usageReport([entry("copy", copy), entry("big", big)], home(), "week", null, en, NOW);
  expect(Object.fromEntries(data.causes.map((c) => [c.id, c.cost]))).toEqual({ reread: 1, cold: 4, write: 2, output: 3, search: 0 });
  expect(data).toMatchObject({ total: 10, answers: 4, subagents: 2, cold: { count: 1, pauses: 1, cost: 4 }, exact: false });
  expect(data.sessions).toMatchObject([{ key: "big", cost: 10, top: "cold" }]); // the copy is not counted twice
  expect(data.timeline.reduce((n, b) => n + b.cost, 0)).toBe(10);
});

test("starts the period where the limit really started", () => {
  const account = { limits: [{ kind: "session", resetsAt: at(60) }], weekStart: null } as unknown as Account;
  expect(usageReport([], home(), "session", account, en, NOW)).toMatchObject({ since: at(-240), exact: true });
  expect(usageReport([], home(), "week", account, en, NOW)).toMatchObject({ since: at(-60 * 24 * 7), exact: false });
});

test("keeps the measures that change, and finds the rises", () => {
  const paths = home();
  const now = { session: 10, sessionReset: 1000, week: 5, weekReset: 9000 };
  record(paths, now);
  record(paths, { ...now, sessionReset: 1030 }); // same measure, the reset time moves a little
  record(paths, { ...now, session: 12 });
  record(paths, { session: null, sessionReset: null, week: null, weekReset: null });
  expect(readMeasures(paths).map((m) => m.session)).toEqual([10, 12]);
  const m = (minutes: number, session: number, sessionReset = 1000): Measure => ({
    ts: at(minutes),
    session,
    sessionReset,
    week: null,
    weekReset: null,
  });
  expect(jumps([m(-50, 10), m(-40, 12), m(-30, 30), m(-20, 1, 99_000), m(-10, 7, 99_000)], NOW - 3_600_000)).toEqual([
    { limit: "session", from: at(-50), to: at(-30), before: 10, after: 30 },
    { limit: "session", from: at(-20), to: at(-10), before: 1, after: 7 },
  ]);
});

const usage = (context: number, more = {}) => ({
  type: "assistant",
  timestamp: new Date().toISOString(),
  message: { id: `m${context}`, model: "claude-sonnet-5-6", content: [], usage: { input_tokens: context } },
  ...more,
});

test("reminds once per step, and again after /compact", () => {
  const paths = home();
  const path = join(paths.home, "s.jsonl");
  const seen = [50_000, 120_000, 130_000, 210_000, 30_000, 120_000].map((context) => {
    write(path, lines(usage(context), usage(900_000, { agentId: "sub" })));
    return Boolean(sizeReminder({ transcript_path: path, session_id: "s" }, join(paths.home, "memory"), en));
  });
  expect(seen).toEqual([false, true, false, true, false, true]);
  for (const session_id of ["", "../x", null])
    expect(sizeReminder({ transcript_path: path, session_id }, join(paths.home, "other"), en)).toBeNull();
});

test("warns about the daily budget at 80% then 100%", () => {
  const paths = home();
  const memory = join(paths.home, "memory");
  const path = write(join(paths.projects, "p/s.jsonl"), lines(usage(100_000))); // $0.20
  const remind = (minutes: number) => Boolean(budgetReminder(paths, memory, en, Date.now() + minutes));
  const start = new Date().setHours(23, 0, 0, 0);
  if (Date.now() > start) return; // the test would cross midnight
  expect(remind(0)).toBe(false); // no budget
  saveSettings(paths, { budget: 0.24 });
  expect([remind(0), remind(6 * 60_000)]).toEqual([true, false]);
  appendFileSync(path, lines(usage(50_000)));
  utimesSync(path, new Date(), new Date(Date.now() + 1000));
  expect([remind(7 * 60_000), remind(12 * 60_000)]).toEqual([false, true]); // read again five minutes later
});

test("keeps only valid settings", () => {
  const paths = home();
  expect(readSettings(paths)).toEqual({ lang: "fr", budget: 0, content: false });
  expect(saveSettings(paths, { lang: "en", budget: 5, content: true, other: 1 })).toEqual({ lang: "en", budget: 5, content: true });
  expect(saveSettings(paths, { lang: "xx", budget: -1, content: "yes" })).toEqual({ lang: "en", budget: 5, content: true });
  write(join(paths.data, "settings.json"), "{ broken");
  expect(readSettings(paths).lang).toBe("fr");
});

test("searches past conversations", async () => {
  const paths = home();
  const cwd = join(paths.home, "app");
  write(
    join(paths.projects, "p/abc.jsonl"),
    lines(
      { type: "user", cwd, timestamp: "2026-01-01T00:00:00Z", message: { content: "Répare la requête" } },
      {
        type: "assistant",
        timestamp: "2026-01-01T00:00:01Z",
        message: {
          content: [
            { type: "text", text: "The query is fixed" },
            { type: "tool_use", id: "1", name: "Bash", input: { command: `export API_KEY=${SECRET}; redis-cli` } },
          ],
        },
      },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "1", content: "hidden output" }] } },
    ),
  );
  const [hit] = await search(paths, "REQUETE redis");
  expect(hit).toMatchObject({ key: "p/abc", cwd, resume: `cd "${cwd}" && claude --resume abc` });
  expect(hit!.matches.map((m) => m.who).sort()).toEqual(["tool", "you"]);
  expect(JSON.stringify(hit)).not.toContain(SECRET);
  for (const query of ["hidden", "redis absent", "  "]) expect(await search(paths, query)).toEqual([]);
  expect(fold("Été")).toBe("ete");
  expect(resumeCommand("p/x", "")).toBe("claude --resume x");
});

test("counts the conversations about to be deleted", () => {
  const paths = home();
  for (const [name, days] of [
    ["old", 25],
    ["new", 1],
  ] as const) {
    const date = new Date(NOW - days * 86_400_000);
    utimesSync(write(join(paths.projects, `p/${name}.jsonl`), "{}\n"), date, date);
  }
  expect(retention(paths, NOW)).toEqual({ days: 30, chosen: false, total: 2, soon: 1 });
  write(join(paths.claude, "settings.json"), { cleanupPeriodDays: 365 });
  expect(retention(paths, NOW)).toMatchObject({ days: 365, chosen: true, soon: 0 });
});

test("draws the status line", () => {
  const data = {
    model: { display_name: "Opus" },
    context_window: { total_input_tokens: 160_000 },
    cost: { total_cost_usd: 1.5 },
    rate_limits: { five_hour: { used_percentage: 90, resets_at: NOW / 1000 + 60 }, seven_day: { used_percentage: 10 } },
  };
  const plain = (text: string) => text.replace(/\u001b\[\d+m/g, "");
  expect(plain(statusLine(data, en, NOW))).toMatch(/^Opus · context 160k \/clear or \/compact · 5 h 90% → \d\d:\d\d · week 10% · \$1\.50$/);
  expect(plain(statusLine(data, fr, NOW))).toContain("contexte 160k");
  expect(plain(statusLine({}, en, NOW))).toBe("Claude");
});
