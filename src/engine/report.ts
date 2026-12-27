/** Report on one or several conversations: measures, verdict, advice, spending, and what improvements changed. */
import type { Locale } from "../shared/locale.ts";
import type { ImprovementList, Report, SessionInfo, SessionRow, Spending } from "../shared/types.ts";
import { loadConfig, publicConfig } from "./config.ts";
import { cut, type Paths } from "./files.ts";
import type { Entry } from "./history.ts";
import { setupMetrics, usageMetrics, verdict } from "./metrics.ts";
import { modelAdvice } from "./modelAdvice.ts";
import { plan } from "./plan.ts";
import { diagnose } from "./rules/index.ts";
import { signature } from "./shell.ts";
import { combine, type Group, localDay, Stats, sum, tally, totals } from "./stats.ts";

function byFolder(groups: Group[]): Group[] {
  const folders = new Map<string, Group>();
  for (const [stats, config] of groups) {
    if (!folders.has(config.cwd)) folders.set(config.cwd, [new Stats(), config]);
    folders.get(config.cwd)![0].merge(stats);
  }
  return [...folders.values()];
}

/** Measures of the conversations started before, then after the first improvement (`since`, ISO 8601). */
export function beforeAfter(groups: Group[], since: string, l: Locale): NonNullable<ImprovementList["effect"]> {
  const limit = Date.parse(since);
  const started = groups.filter(([s]) => s.started);
  const sides = [started.filter(([s]) => Date.parse(s.started) < limit), started.filter(([s]) => Date.parse(s.started) >= limit)];
  const [before, after] = sides.map((side) => new Map((side.length ? usageMetrics(combine(side)[0], l) : []).map((m) => [m.id, m])));
  const ids = new Set([...before!.keys(), ...after!.keys()]);
  return {
    before: sides[0]!.length,
    after: sides[1]!.length,
    rows: [...ids].map((id) => ({
      id,
      label: (before!.get(id) ?? after!.get(id))!.label,
      before: before!.get(id) ?? null,
      after: after!.get(id) ?? null,
    })),
  };
}

/** Spending at API prices over all transcripts: total, per day and per model. */
export function spending(groups: Group[], now = Date.now()): Spending {
  const answers = groups.length ? [...combine(groups)[0].answers.values()] : [];
  const cost = (a: { cost: number | null }) => a.cost ?? 0;
  const days = totals(answers, (a) => localDay(a.ts), cost)
    .filter(([day]) => day)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return {
    total: sum(answers, cost),
    today: days.find(([day]) => day === localDay(now))?.[1] ?? 0,
    days: days.slice(-30).map(([day, value]) => ({ day, cost: value })),
    models: totals(answers, (a) => a.model, cost).map(([model, value]) => ({ model, cost: value })),
  };
}

function sessionRow(info: SessionInfo, stats: Stats, l: Locale): SessionRow {
  const metrics = usageMetrics(stats, l);
  return {
    key: info.key,
    title: info.title || cut(stats.firstPrompt, 60),
    modified: info.modified,
    cost: stats.cost,
    verdict: verdict(stats, metrics),
    problems: metrics.filter((m) => m.status !== "good").map((m) => l.t(`${m.label} : ${m.value}`, `${m.label}: ${m.value}`)),
  };
}

/** Report on one session (one group) or several (one group per session, described by `infos`). */
export function report(groups: Group[], paths: Paths, l: Locale, infos: SessionInfo[] = []): Report {
  const [stats, config] = combine(groups);
  const metrics = [...usageMetrics(stats, l), ...setupMetrics(groups, l)];
  return {
    verdict: verdict(stats, metrics),
    metrics,
    sessions: infos.map((info, i) => sessionRow(info, groups[i]![0], l)).sort((a, b) => b.cost - a.cost),
    summary: {
      sessions: groups.length,
      cost: stats.cost,
      prompts: stats.prompts,
      answers: stats.answers.size,
      calls: stats.calls.size,
      cacheRate: stats.cacheRate,
      costByModel: Object.fromEntries(
        totals(
          stats.answers.values(),
          (a) => a.model,
          (a) => a.cost ?? 0,
        ),
      ),
      tools: tally([...stats.calls.values()].map((c) => c.name)).slice(0, 15),
      commands: tally(stats.commands().flatMap((c) => signature(c) ?? [])).slice(0, 15),
    },
    config: publicConfig(config),
    models: modelAdvice(stats, l),
    findings: plan(diagnose(byFolder(groups), paths, l), l),
  };
}

/** Report on everything; the folder of session `first` is the reference. */
export function fullReport(all: Entry[], paths: Paths, l: Locale, first?: string | null): Report {
  // A new computer: nothing was said yet, but the configuration can already be checked.
  if (!all.length) return report([[new Stats(), loadConfig(paths.home, paths)]], paths, l);
  const ordered = [...all].sort((a, b) => Number(b.info.key === first) - Number(a.info.key === first));
  const answered = ordered.filter((e) => e.group[0].answers.size);
  const kept = answered.length ? answered : ordered.slice(0, 1);
  return report(
    kept.map((e) => e.group),
    paths,
    l,
    kept.map((e) => e.info),
  );
}
