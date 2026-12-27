/** Where did my limit go? Splits the price of a period by cause, conversation and model. */
import type { Locale } from "../shared/locale.ts";
import type { Account, CauseId, Jump, Period, Retention, UsageReport } from "../shared/types.ts";
import { causesOf, describeCauses } from "./causes.ts";
import { DEFAULT_RETENTION, userRetention } from "./config.ts";
import { cut, type Paths } from "./files.ts";
import type { Entry } from "./history.ts";
import { mtime } from "./jsonl.ts";
import { jumps, readMeasures } from "./limits.ts";
import { sessionPaths } from "./sessions.ts";
import { type Answer, coldAnswers, count, localDay, sum, totals } from "./stats.ts";
import { MAIN } from "./transcripts.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MAX_SESSIONS = 12;
const MAX_TITLES = 3;
export const PERIODS: Period[] = ["session", "day", "week", "month"];

/** Start of the period: the real one when Claude Code gives it. */
function startOf(period: Period, account: Account | null, now: number): { since: number; exact: boolean } {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (period === "day") return { since: midnight, exact: true };
  if (period === "month") return { since: new Date(midnight).setDate(new Date(midnight).getDate() - 29), exact: true };
  const reset = Date.parse(account?.limits.find((l) => l.kind === "session")?.resetsAt ?? "");
  const known = period === "session" ? reset - 5 * HOUR : Date.parse(account?.weekStart ?? "");
  const valid = Number.isFinite(known) && known <= now;
  return valid ? { since: known, exact: true } : { since: now - (period === "session" ? 5 * HOUR : 7 * DAY), exact: false };
}

/** An answer of the period, with where it comes from and why it cost that much. */
interface Used {
  answer: Answer;
  key: string;
  title: string;
  causes: Record<CauseId, number>;
  /** The cache was lost, maybe after a pause. */
  cold: boolean;
  pause: boolean;
}

const costOf = (a: Answer) => a.cost ?? 0;
const cost = (items: Used[]) => sum(items, (u) => costOf(u.answer));
const causeCost = (items: Used[], id: CauseId) => sum(items, (u) => u.causes[id]);

/** Answers given during the period, each counted once. */
function answersBetween(all: Entry[], since: number, now: number, l: Locale): Used[] {
  const seen = new Set<string>(); // a copied conversation repeats the answers of the original
  const found: Used[] = [];
  const oldestFirst = [...all].sort((x, y) => (x.group[0].started < y.group[0].started ? -1 : 1));
  for (const { info, group } of oldestFirst) {
    const [stats] = group;
    const pauses = new Map(coldAnswers(stats.answers.values()).map((c) => [c.answer, c.pause]));
    const title = info.title || cut(stats.firstPrompt, 60) || l.t("Sans titre", "Untitled");
    for (const [id, answer] of stats.answers) {
      if (seen.has(id)) continue;
      seen.add(id);
      const time = Date.parse(answer.ts);
      if (time < since || time > now || Number.isNaN(time)) continue;
      const cold = pauses.has(answer);
      found.push({ answer, key: info.key, title, causes: causesOf(answer, cold), cold, pause: pauses.get(answer) ?? false });
    }
  }
  return found;
}

/** Conversations of the period, the most expensive first. */
function bySession(used: Used[], ids: CauseId[]): UsageReport["sessions"] {
  return [...Map.groupBy(used, (u) => u.key)]
    .map(([key, items]) => ({
      key,
      title: items[0]!.title,
      cost: cost(items),
      answers: items.length,
      top: ids.reduce((best, id) => (causeCost(items, id) > causeCost(items, best) ? id : best)),
    }))
    .sort((a, b) => b.cost - a.cost);
}

const byModel = (used: Used[]): UsageReport["models"] =>
  totals(
    used,
    (u) => u.answer.model,
    (u) => costOf(u.answer),
  ).map(([model, value]) => ({ model, cost: value }));

/** What was running here while the limit rose. */
function explainJump(jump: ReturnType<typeof jumps>[number], used: Used[]): Jump {
  const during = used.filter(({ answer }) => answer.ts > jump.from && answer.ts <= jump.to);
  const titles = totals(
    during,
    (u) => u.title,
    (u) => costOf(u.answer),
  ).map(([title]) => title);
  return { ...jump, cost: cost(during), titles: titles.slice(0, MAX_TITLES) };
}

export function usageReport(all: Entry[], paths: Paths, period: Period, account: Account | null, l: Locale, now = Date.now()): UsageReport {
  const { since, exact } = startOf(period, account, now);
  const used = answersBetween(all, since, now, l);
  const causes = describeCauses(l).map(([id, label, advice]) => ({ id, label, advice, cost: causeCost(used, id) }));
  const lost = used.filter((u) => u.cold);
  const measures = readMeasures(paths);
  const answers = used.map((u) => u.answer);
  return {
    period,
    since: new Date(since).toISOString(),
    exact,
    total: cost(used),
    answers: used.length,
    causes,
    subagents: cost(used.filter((u) => u.answer.agent !== MAIN)),
    cold: { count: lost.length, pauses: count(lost, (u) => u.pause), cost: causeCost(lost, "cold") },
    sessions: bySession(
      used,
      causes.map((c) => c.id),
    ).slice(0, MAX_SESSIONS),
    models: byModel(used),
    timeline: period === "week" || period === "month" ? dailyCosts(answers, since, now) : hourlyCosts(answers, period, since),
    jumps: jumps(measures, since).map((jump) => explainJump(jump, used)),
    measures: measures.length,
  };
}

/** Price of each day, empty ones included. */
function dailyCosts(answers: Answer[], since: number, now: number): UsageReport["timeline"] {
  const byDay = new Map(totals(answers, (a) => localDay(a.ts), costOf));
  const days: UsageReport["timeline"] = [];
  // At noon, a change to summer time cannot move to another day.
  const day = new Date(new Date(since).setHours(12, 0, 0, 0));
  while (localDay(day.getTime()) <= localDay(now)) {
    days.push({ at: day.toISOString(), cost: byDay.get(localDay(day.getTime())) ?? 0 });
    day.setDate(day.getDate() + 1);
  }
  return days;
}

/** Price of each quarter of an hour of a session, or of each hour of a day. */
function hourlyCosts(answers: Answer[], period: "session" | "day", since: number): UsageReport["timeline"] {
  const [step, slots] = period === "session" ? [HOUR / 4, 20] : [HOUR, 24];
  const buckets = Array.from({ length: slots }, (_, i) => ({ at: new Date(since + i * step).toISOString(), cost: 0 }));
  for (const a of answers) {
    const bucket = buckets[Math.floor((Date.parse(a.ts) - since) / step)];
    if (bucket) bucket.cost += costOf(a);
  }
  return buckets;
}

/** Spent today at API prices. Only the files changed today are read. */
export function spentToday(paths: Paths, statsOf: (path: string) => Iterable<[string, Answer]>, now = Date.now()): number {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const answers = new Map<string, Answer>();
  for (const path of sessionPaths(paths.projects).values()) {
    if (mtime(path) < midnight) break; // most recent first
    for (const [id, a] of statsOf(path)) if (Date.parse(a.ts) >= midnight) answers.set(id, a);
  }
  return sum(answers.values(), (a) => a.cost ?? 0);
}

/** How long conversations are kept, and how many are about to disappear. */
export function retention(paths: Paths, now = Date.now()): Retention {
  const chosen = userRetention(paths);
  const days = chosen ?? DEFAULT_RETENTION;
  const times = [...sessionPaths(paths.projects).values()].map(mtime);
  return { days, chosen: chosen !== null, total: times.length, soon: count(times, (time) => time + (days - 7) * DAY < now) };
}
