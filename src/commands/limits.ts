/** `limits [PERIOD]`: where the usage went. */
import { entries } from "../engine/history.ts";
import { PERIODS, usageReport } from "../engine/usage.ts";
import type { Locale } from "../shared/locale.ts";
import type { Jump, UsageReport } from "../shared/types.ts";
import { type Desk, limitLine, readAccount, say } from "./context.ts";

const SHOWN_SESSIONS = 5;

/** Part of the total, as a percentage. */
const shareOf = (cost: number, { total }: UsageReport, l: Locale) => l.percent(total ? cost / total : 0);

function totalLine(data: UsageReport, { t, usd, tag }: Locale): string {
  const since = new Date(data.since).toLocaleString(tag, { dateStyle: "medium", timeStyle: "short" });
  return t(
    `Depuis ${since} : ${usd(data.total)} au tarif API, ${data.answers} étapes`,
    `Since ${since}: ${usd(data.total)} at API prices, ${data.answers} steps`,
  );
}

function causeLines(data: UsageReport, l: Locale): string[] {
  if (!data.total) return [];
  const causes = data.causes.filter((c) => c.cost > 0).sort((a, b) => b.cost - a.cost);
  return [say(l, l.t("Causes", "Causes"), ""), ...causes.map((c) => `- ${shareOf(c.cost, data, l)} ${c.label}. ${c.advice}`)];
}

function jumpLine({ limit, before, after, titles }: Jump, { t }: Locale): string {
  const running =
    titles.join(", ") ||
    t("rien sur cet ordinateur (claude.ai, téléphone ou autre machine)", "nothing on this computer (claude.ai, phone or another machine)");
  return `- ${limit === "week" ? t("semaine", "week") : "5 h"} ${before} → ${after} % : ${running}`;
}

function jumpLines({ jumps }: UsageReport, l: Locale): string[] {
  if (!jumps.length) return [];
  return [say(l, l.t("Hausses de la limite", "Rises of the limit"), ""), ...jumps.map((jump) => jumpLine(jump, l))];
}

export async function limits(desk: Desk): Promise<string> {
  const { paths, l, words } = desk;
  const { t } = l;
  const period = PERIODS.find((p) => p === words[0]) ?? "week";
  const account = await readAccount(desk);
  const data = usageReport(await entries(paths), paths, period, account, l);
  return [
    ...(account?.limits.map((row) => limitLine(row, l)) ?? [say(l, t("Limites", "Limits"), t("indisponibles", "unavailable"))]),
    totalLine(data, l),
    ...causeLines(data, l),
    say(l, t("Part des sous-agents", "Share of sub-agents"), shareOf(data.subagents, data, l)),
    say(l, t("Conversations les plus chères", "Most expensive conversations"), ""),
    ...data.sessions.slice(0, SHOWN_SESSIONS).map((s) => `- ${shareOf(s.cost, data, l)} ${s.title}`),
    ...jumpLines(data, l),
  ].join("\n");
}
