/** `review`: the level of the user, their limits, and one piece of advice. */
import { progress } from "../engine/challenges.ts";
import { guide } from "../engine/guide.ts";
import { entries, habits } from "../engine/history.ts";
import { spending } from "../engine/report.ts";
import type { Group } from "../engine/stats.ts";
import type { Locale } from "../shared/locale.ts";
import type { Account, Guide, PlannedFinding } from "../shared/types.ts";
import { challengeLine } from "./challenge.ts";
import { type Desk, limitLine, pendingFixes, RECENT, readAccount, say } from "./context.ts";

function levelLine({ level, score, total }: Guide, l: Locale): string {
  const { t } = l;
  const text = t(`${level}, ${score}/${total} bonnes pratiques évaluées`, `${level}, ${score}/${total} good practices judged`);
  return say(l, t("Niveau", "Level"), text);
}

function spendingLine(groups: Group[], l: Locale): string {
  const { t } = l;
  const total = l.usd(spending(groups).total);
  const text = t(
    `${total} au tarif API, sur ${groups.length} conversations récentes`,
    `${total} at API prices, over ${groups.length} recent conversations`,
  );
  return say(l, t("Dépense", "Spending"), text);
}

function accountLines(account: Account | null, l: Locale): string[] {
  const { t } = l;
  if (!account?.limits.length) return [say(l, t("Limites", "Limits"), t("indisponibles", "unavailable"))];
  return [say(l, t("Abonnement", "Subscription"), account.plan ?? "?"), ...account.limits.map((row) => limitLine(row, l))];
}

export function adviceLines(findings: PlannedFinding[], l: Locale): string[] {
  const { t } = l;
  const [top] = findings;
  if (!top) return [];
  const others = findings.slice(1).filter((f) => f.id).length;
  return [
    say(l, t("Conseil prioritaire", "First advice"), top.action),
    say(l, t("Pourquoi", "Why"), `${top.title}. ${top.evidence}`),
    say(l, t("Comment", "How"), top.advice),
    say(l, t("Installable avec /coach:fix", "Can be installed with /coach:fix"), top.id ? t("oui", "yes") : t("non", "no")),
    ...(others ? [say(l, t("Autres conseils installables", "Other advice that can be installed"), others)] : []),
  ];
}

export async function review(desk: Desk): Promise<string> {
  const { paths, l } = desk;
  const { t } = l;
  const groups = habits(await entries(paths, RECENT), paths).map((e) => e.group);
  const level = guide(paths, groups, l);
  if (!level) return t("Pas encore de conversation à analyser.", "No conversation to analyse yet.");
  const account = await readAccount(desk);
  const findings = await pendingFixes(desk);
  return [
    levelLine(level, l),
    spendingLine(groups, l),
    ...accountLines(account, l),
    challengeLine(progress(paths, groups, l), l),
    ...adviceLines(findings, l),
    say(l, t("Pratiques manquantes", "Missing practices"), ""),
    ...level.practices.filter((p) => p.done === false).map((p) => `- ${p.title} (${p.proof})`),
  ].join("\n");
}
