/** Replays a message: each step of the model, the tools it asked for, their duration and price. */
import type { Locale } from "../shared/locale.ts";
import { oneLine } from "./describe.ts";
import { cut } from "./files.ts";
import { type Stats, sum } from "./stats.ts";
import { MAIN } from "./transcripts.ts";

const MAX_STEPS = 40;

/** `back` = 1 for the last message, 2 for the one before… Commands of the coach itself are skipped. */
export function replay(stats: Stats, back: number, l: Locale): string | null {
  const { t, tokens, number } = l;
  const steps = (n: number) => t(`${n} étape${n > 1 ? "s" : ""}`, `${n} step${n > 1 ? "s" : ""}`);
  // A step often costs less than a cent: four decimals then.
  const usd = (value: number) => (value >= 0.01 || !value ? l.usd(value) : t(`${number(value, 4)} $`, `$${number(value, 4)}`));
  const answered = new Set([...stats.answers.values()].map((a) => a.turn));
  const turns = [...stats.turns].filter(([key, turn]) => answered.has(key) && !turn.text.includes("coach:"));
  const chosen = back >= 1 ? turns.at(-back) : undefined;
  if (!chosen) return null;
  const [key, turn] = chosen;
  const answers = [...stats.answers].filter(([, a]) => a.turn === key);
  const main = answers.filter(([, a]) => a.agent === MAIN);
  const total = usd(sum(answers, ([, a]) => a.cost ?? 0));
  const lines = [
    t(`Message : « ${turn.text} »`, `Message: "${turn.text}"`),
    t(
      `Total : ${steps(main.length)} du modèle principal, ${total} au tarif API`,
      `Total: ${steps(main.length)} of the main model, ${total} at API prices`,
    ),
  ];
  main.slice(0, MAX_STEPS).forEach(([id, a], index) => {
    lines.push(`${index + 1}. ${a.model.replace(/^claude-/, "")}, ${tokens(a.context)} ${t("lus", "read")}, ${usd(a.cost ?? 0)}`);
    const calls = [...stats.calls.values()].filter((c) => c.llm === id);
    for (const c of calls) {
      const time = c.seconds === null ? "" : `, ${number(c.seconds, 1)} s`;
      lines.push(`   - ${c.name}${t(" :", ":")} ${cut(oneLine(c.detail), 160)}${time}${c.error ? t(", ÉCHEC", ", FAILED") : ""}`);
    }
    if (!calls.length) lines.push(t("   - réponse écrite, sans outil", "   - written answer, no tool"));
  });
  if (main.length > MAX_STEPS) lines.push(t(`… ${main.length - MAX_STEPS} étapes de plus`, `… ${main.length - MAX_STEPS} more steps`));
  for (const agent of new Set(answers.map(([, a]) => a.agent).filter((a) => a !== MAIN))) {
    const own = answers.filter(([, a]) => a.agent === agent);
    const name = stats.agents.get(agent) ?? "agent";
    const cost = usd(sum(own, ([, a]) => a.cost ?? 0));
    lines.push(t(`Sous-agent ${name} : ${steps(own.length)}, ${cost}`, `Sub-agent ${name}: ${steps(own.length)}, ${cost}`));
  }
  return lines.join("\n");
}
