/**
 * Personal guide: where the tokens go, and which good practices are already in place.
 * The level is the share of the practices in place, among those that there was an occasion to judge:
 * it is a progress marker chosen for this project, not an official grade.
 */
import type { Locale } from "../shared/locale.ts";
import type { Guide } from "../shared/types.ts";
import type { Paths } from "./files.ts";
import { practices } from "./practices.ts";
import { combine, count, type Group, LARGE_CONTEXT, median, type Stats, sum } from "./stats.ts";
import { MAIN } from "./transcripts.ts";

/** Share of the judged practices needed to reach each level. */
const STEPS = [0, 1 / 3, 7 / 12, 5 / 6];
/** Below this, a level would mean nothing. */
const MIN_JUDGED = 5;
const MIN_ANSWERS = 10;

/** Average price of an answer, by size of the conversation. */
function bucket(stats: Stats, test: (context: number) => boolean): Guide["short"] {
  const found = stats.main().filter((a) => a.cost && test(a.context));
  return { answers: found.length, average: found.length ? sum(found, (a) => a.cost!) / found.length : null };
}

export function guide(paths: Paths, groups: Group[], l: Locale): Guide | null {
  if (!groups.length) return null;
  const [stats] = combine(groups);
  const all = practices(paths, groups, l);
  const judged = all.filter((p) => p.done !== null);
  const score = count(judged, (p) => p.done === true);
  const needs = STEPS.map((share) => Math.ceil(share * judged.length - 1e-9));
  const enough = judged.length >= MIN_JUDGED && stats.main().length >= MIN_ANSWERS;
  const levels = [
    l.t("Débutant", "Beginner"),
    l.t("Intermédiaire", "Intermediate"),
    l.t("Avancé", "Advanced"),
    l.t("Super utilisateur", "Power user"),
  ];
  const starts = groups.flatMap(([part]) => [...part.answers.values()].find((a) => a.agent === MAIN)?.context ?? []);
  return {
    level: enough ? levels[needs.findLastIndex((need) => score >= need)]! : l.t("Pas encore assez de données", "Not enough data yet"),
    score,
    total: judged.length,
    next: enough ? (needs.find((need) => need > score) ?? score) - score : null,
    practices: all,
    startTokens: starts.length ? Math.round(median(starts)) : null,
    short: bucket(stats, (c) => c < 50_000),
    long: bucket(stats, (c) => c > LARGE_CONTEXT),
  };
}
