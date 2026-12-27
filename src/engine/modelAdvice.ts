/** Which model for which task, judging by the messages already sent. */

import type { Locale } from "../shared/locale.ts";
import type { Model, ModelAdvice } from "../shared/types.ts";
import { cut } from "./files.ts";
import { type Answer, POWERFUL, type Stats, sum } from "./stats.ts";

/** Tool calls from which a powerful model is worth it. */
const LONG_TASK = 12;
const QUICK_TASK = 2;
const EDITS = new Set(["Edit", "Write", "NotebookEdit"]);

/** Sorts the messages handled by a powerful model and prices the same tokens with another one. */
export function modelAdvice(stats: Stats, { t }: Locale): ModelAdvice[] {
  const byTurn = new Map<string, Answer[]>();
  for (const a of stats.answers.values()) {
    if (a.turn && a.cost && POWERFUL.test(a.model)) byTurn.set(a.turn, [...(byTurn.get(a.turn) ?? []), a]);
  }
  const row = (advice: Model, task: string, reason: string): ModelAdvice => ({
    task,
    advice,
    reason,
    messages: 0,
    cost: 0,
    estimate: 0,
    examples: [],
  });
  const rows: Record<Model, ModelAdvice> = {
    haiku: row(
      "haiku",
      t("Question ou vérification rapide", "Quick question or check"),
      t(`au plus ${QUICK_TASK} appels d'outils, aucun fichier modifié`, `at most ${QUICK_TASK} tool calls, no file changed`),
    ),
    sonnet: row(
      "sonnet",
      t("Tâche courante", "Everyday task"),
      t(`moins de ${LONG_TASK} appels d'outils`, `fewer than ${LONG_TASK} tool calls`),
    ),
    opus: row(
      "opus",
      t("Tâche longue ou complexe", "Long or complex task"),
      t(
        `${LONG_TASK} appels d'outils ou plus : le modèle puissant se justifie`,
        `${LONG_TASK} tool calls or more: the powerful model is worth it`,
      ),
    ),
  };
  for (const [key, answers] of byTurn) {
    const turn = stats.turns.get(key)!;
    const calls = [...turn.calls].map((id) => stats.calls.get(id)!);
    const advice: Model =
      calls.length >= LONG_TASK ? "opus" : calls.length <= QUICK_TASK && !calls.some((c) => EDITS.has(c.name)) ? "haiku" : "sonnet";
    const cost = sum(answers, (a) => a.cost ?? 0);
    const estimate = advice === "opus" ? cost : sum(answers, (a) => a.alternatives[advice] ?? 0);
    const found = rows[advice];
    found.messages += 1;
    found.cost += cost;
    found.estimate += estimate;
    found.examples.push({ text: cut(turn.text, 80), cost, estimate });
  }
  const used = Object.values(rows).filter((r) => r.messages);
  for (const r of used) r.examples = r.examples.sort((a, b) => b.cost - a.cost).slice(0, 5);
  return used;
}
