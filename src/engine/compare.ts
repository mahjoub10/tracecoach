/** Questions asked again after an improvement, and what each message used. */
import type { Model, TurnCost } from "../shared/types.ts";
import { isObject, join, type Paths, parseJson, readText, writeFile } from "./files.ts";
import { type Stats, sum } from "./stats.ts";
import { MAIN, SessionTail } from "./transcripts.ts";

/** A question asked again, in a new conversation. */
export interface Trial {
  source: string;
  turn: number;
  session: string;
}

const MAX_TRIALS = 100;
const file = (paths: Paths) => join(paths.data, "trials.json");

export function readTrials(paths: Paths): Trial[] {
  const data = parseJson(readText(file(paths)) ?? "");
  if (!Array.isArray(data)) return [];
  return data
    .filter(isObject)
    .map(({ source, turn, session, improved }) => ({ source, turn, session: session ?? improved }) as Trial) // `improved`: name used at first
    .filter((t) => typeof t.source === "string" && typeof t.session === "string");
}

export const saveTrial = (paths: Paths, trial: Trial): void =>
  writeFile(file(paths), `${JSON.stringify([...readTrials(paths), trial].slice(-MAX_TRIALS), null, 2)}\n`);

/** Forgets the tries of a question; their conversations stay. */
export const forgetTrials = (paths: Paths, source: string, turn: number): void =>
  writeFile(
    file(paths),
    `${JSON.stringify(
      readTrials(paths).filter((t) => t.source !== source || t.turn !== turn),
      null,
      2,
    )}\n`,
  );

/** The question as it was typed. A very long one is cut, and a command (/name) cannot be asked again: null. */
export function questionOf(path: string, turn: number): string | null {
  const asked = new SessionTail(path, true).poll().filter((e) => e.kind === "prompt" && e.agent === MAIN)[turn - 1];
  const text = asked?.text?.trim() ?? "";
  return !text || text.startsWith("/") || text.startsWith("<command") || text.endsWith("[…]") ? null : text;
}

export function modelOf(stats: Stats, turn: number): Model {
  const name = measure(stats, turn)?.models[0] ?? "";
  return (["haiku", "sonnet", "opus"] as const).find((m) => name.includes(m)) ?? "opus";
}

/** The last answer still waited for a tool: Claude was cut before its conclusion. */
export function interrupted(stats: Stats, turn: number): boolean {
  const key = [...stats.turns.keys()][turn - 1];
  const last = [...stats.answers.entries()].filter(([, a]) => a.turn === key && a.agent === MAIN).at(-1)?.[0];
  return !last || [...stats.calls.values()].some((c) => c.llm === last);
}

/** What one message used, sub-agents included. */
export function measure(stats: Stats, turn: number): TurnCost | null {
  const key = [...stats.turns.keys()][turn - 1];
  const asked = key ? stats.turns.get(key) : undefined;
  if (!key || !asked) return null;
  const answers = [...stats.answers.values()].filter((a) => a.turn === key);
  const main = answers.filter((a) => a.agent === MAIN);
  if (!main.length) return null;
  const helpers = new Map<string, string>();
  for (const a of answers)
    if (a.agent !== MAIN) helpers.set(a.agent, `${stats.agents.get(a.agent) ?? "agent"} (${a.model.replace(/^claude-/, "")})`);
  const own = [...asked.calls].flatMap((id) => stats.calls.get(id) ?? []);
  const last = Math.max(...answers.map((a) => Date.parse(a.ts)).filter(Number.isFinite), 0);
  const start = Date.parse(asked.at);
  return {
    at: asked.at,
    cost: sum(answers, (a) => a.cost ?? 0),
    seconds: start && last >= start ? (last - start) / 1000 : null,
    start: main[0]!.context,
    added: Math.max(0, main.at(-1)!.context - main[0]!.context),
    calls: own.filter((c) => c.name !== "Agent" && c.name !== "Task").length,
    models: [...new Set(main.map((a) => a.model.replace(/^claude-/, "")))],
    helpers: [...new Set(helpers.values())],
  };
}
