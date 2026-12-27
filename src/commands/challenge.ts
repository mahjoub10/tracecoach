/** `challenge [NAME]`: choose a challenge, or see where the current one stands. */
import { challenges, choose, type Progress, progress } from "../engine/challenges.ts";
import { entries } from "../engine/history.ts";
import { Refused } from "../engine/improvements.ts";
import type { Locale } from "../shared/locale.ts";
import { type Desk, RECENT, say } from "./context.ts";

export function challengeLine(state: Progress | null, l: Locale): string {
  const { t } = l;
  const label = t("Défi en cours", "Current challenge");
  if (!state) return say(l, label, t("aucun", "none"));
  const text = t(
    `${state.title}, ${state.won}/${state.goal} conversations réussies (${state.played} jouées).`,
    `${state.title}, ${state.won}/${state.goal} conversations won (${state.played} played).`,
  );
  return `${say(l, label, text)} ${state.done ? t("GAGNÉ", "WON") : state.how}`;
}

export async function challenge({ paths, l, words: [name] }: Desk): Promise<string> {
  const { t } = l;
  const known = challenges(l);
  if (name) {
    if (!known.some((c) => c.name === name)) throw new Refused(t(`Défi inconnu : ${name}`, `Unknown challenge: ${name}`));
    choose(paths, name);
  }
  const groups = (await entries(paths, RECENT)).map((e) => e.group);
  return [
    challengeLine(progress(paths, groups, l), l),
    say(l, t("Défis possibles", "Possible challenges"), ""),
    ...known.map((c) => say(l, `- ${c.name}`, `${c.title}. ${c.how}`)),
  ].join("\n");
}
