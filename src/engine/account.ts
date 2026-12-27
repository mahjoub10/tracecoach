/**
 * Subscription, limits, models and starting context, asked to Claude Code itself.
 *
 * Uses the control messages of `claude -p` (those of the official SDK): no message is sent to the model, so nothing is
 * counted, and the login token is never touched. `get_usage` is described as experimental: any missing part is simply
 * left out. The e-mail address and the organisation are never returned.
 */
import type { Locale } from "../shared/locale.ts";
import type { Account, AvailableModel, Limit } from "../shared/types.ts";
import { run } from "./claude.ts";
import { isObject, type Json, parseJson } from "./files.ts";
import { PRICES, priceName } from "./pricing.ts";
import { sum } from "./stats.ts";

const REQUESTS = ["initialize", "get_usage", "get_context_usage"] as const;
const CACHE_MS = 60_000;

const families = ({ t }: Locale): [string, string][] => [
  ["opus", t("Travail complexe et tâches de tous les jours", "Complex work and everyday tasks")],
  ["sonnet", t("Le plus économe pour les tâches simples", "The most economical for simple tasks")],
  ["fable", t("Les défis les plus difficiles", "The hardest challenges")],
  ["haiku", t("Le plus rapide pour les réponses courtes", "The fastest for short answers")],
];
const contents = ({ t }: Locale): Record<string, [string, string]> => {
  const fixed = t("Fixe.", "Fixed.");
  const servers = t("Retire les serveurs dont tu ne te sers pas.", "Remove the servers you do not use.");
  return {
    system_prompt: [t("Consignes de Claude Code", "Claude Code instructions"), fixed],
    system_tools: [t("Outils intégrés", "Built-in tools"), fixed],
    mcp_tools: [t("Outils MCP", "MCP tools"), servers],
    mcp_instructions: [t("Consignes des MCP", "MCP instructions"), servers],
    custom_agents: [t("Tes sous-agents", "Your sub-agents"), t("Garde des descriptions courtes.", "Keep descriptions short.")],
    memory_files: [t("Mémoire (CLAUDE.md)", "Memory (CLAUDE.md)"), t("Garde moins de 200 lignes.", "Keep it under 200 lines.")],
    skills: [
      t("Liste des skills", "List of skills"),
      t("Désactive les skills inutiles, voir /skill-doctor.", "Turn off useless skills, see /skill-doctor."),
    ],
    messages: [t("Messages", "Messages"), t("Grandit à chaque étape : /clear ou /compact.", "Grows at every step: /clear or /compact.")],
  };
};

type Answers = Partial<Record<(typeof REQUESTS)[number], Json>>;

/** Claude Code's answer to each request; a refused request is missing. */
export async function ask(claude: string, cwd: string): Promise<Answers> {
  const input = REQUESTS.map(
    (name) => `${JSON.stringify({ type: "control_request", request_id: name, request: { subtype: name } })}\n`,
  ).join("");
  const done = await run(claude, ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"], cwd, 30, input);
  const found: Answers = {};
  for (const line of (done?.out ?? "").split("\n")) {
    const row = parseJson(line);
    if (!isObject(row) || row.type !== "control_response" || row.response?.subtype !== "success") continue;
    found[row.response.request_id as keyof Answers] = row.response.response ?? {};
  }
  return found;
}

function limit(row: Json, { t }: Locale): Limit {
  const scope = row.scope?.model?.display_name;
  const kind = row.kind === "session" ? "session" : row.group === "weekly" || row.kind === "weekly_all" ? "week" : "other";
  const label = {
    session: t("Limite de 5 heures", "5-hour limit"),
    week: t("Limite de la semaine", "Weekly limit"),
    other: t("Limite", "Limit"),
  }[kind];
  return {
    kind: scope ? `${kind}:${scope}` : kind,
    label: scope ? `${label} (${scope})` : label,
    percent: row.percent || 0,
    resetsAt: row.resets_at ?? null,
    severity: row.severity || "normal",
  };
}

function model(row: Json, l: Locale): AvailableModel {
  const id = String(row.resolvedModel || row.value || "").replace(/\[1m\]$/, "");
  const price = PRICES[priceName(id)];
  const family = families(l).find(([name]) => id.includes(name));
  return {
    alias: row.value,
    name: row.displayName,
    id,
    latest: row.value === family?.[0],
    description: family?.[1] ?? row.description ?? "",
    input: price?.input ?? null,
    output: price?.output ?? null,
  };
}

/** Keeps only what is shown. */
export function summarize(answers: Answers, l: Locale): Account | null {
  if (!Object.keys(answers).length) return null;
  const { initialize: start = {}, get_usage: usage = {}, get_context_usage: context = {} } = answers;
  const rates: Json = usage.rate_limits ?? {};
  const week: Json = rates.seven_day_breakdown ?? {};
  const listed: Json[] = start.models ?? [];
  const known = contents(l);
  return {
    plan: usage.subscription_type || start.account?.subscriptionType || null,
    limits: (rates.limits ?? []).map((r: Json) => limit(r, l)),
    extraUsage: Boolean(rates.extra_usage?.is_enabled),
    weekStart: week.window_started_at ?? null,
    weekShares: (week.rows ?? [])
      .filter((r: Json) => r.percent_of_limit)
      .map((r: Json) => ({ name: r.display_name, percent: r.percent_of_limit, key: r.key })),
    defaultModel: listed.find((m) => m.value === "default")?.resolvedModel ?? null,
    models: listed.filter((m) => m.value !== "default").map((m) => model(m, l)),
    context: (context.categories ?? [])
      .filter((c: Json) => c.kind === "used" && known[c.id] && c.tokens)
      .map((c: Json) => ({ name: known[c.id]![0], tokens: c.tokens, advice: known[c.id]![1] })),
    contextMax: context.maxTokens ?? null,
  };
}

/** Keeps the answer for a minute, so that Claude Code is not started again for each page. */
export class AccountReader {
  private readonly claude: string;
  private readonly home: string;
  private readonly onRead: (account: Account) => void;
  private time = 0;
  private answers: Promise<Answers> | null = null;

  constructor(claude: string, home: string, onRead: (account: Account) => void = () => undefined) {
    this.claude = claude;
    this.home = home;
    this.onRead = onRead;
  }

  async get(l: Locale): Promise<Account | null> {
    const fresh = !this.answers || Date.now() - this.time > CACHE_MS;
    if (fresh) {
      this.time = Date.now();
      this.answers = ask(this.claude, this.home);
    }
    const account = summarize(await this.answers!, l);
    if (!account) this.answers = null;
    else if (fresh) this.onRead(account);
    return account;
  }
}

/** Estimate: what 100% of the week would be worth at API prices, given the share taken by Claude Code. */
export function weeklyValue(account: Account | null, costs: { ts: string; cost: number }[]): number | null {
  if (!account?.weekStart) return null;
  const share = account.weekShares.find((s) => s.key === "claude_code")?.percent ?? 0;
  const since = Date.parse(account.weekStart);
  const spent = sum(costs, (c) => (Date.parse(c.ts) >= since ? c.cost : 0));
  return share >= 5 && spent ? (spent / share) * 100 : null;
}
