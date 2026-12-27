/** Statistics of one or several sessions, computed from the events of `transcripts`. */
import type { Parts, TraceEvent } from "../shared/types.ts";
import { type ClaudeConfig, mergeConfigs } from "./config.ts";
import { basename } from "./files.ts";
import { memo } from "./jsonl.ts";
import { EXPLORE_COMMANDS, splitCommands, wordsOf } from "./shell.ts";
import { MAIN, SessionTail, sessionStamp } from "./transcripts.ts";

const EXPLORE_TOOLS = new Set(["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch"]);
export const LARGE_CONTEXT = 150_000;
export const POWERFUL = /opus|fable|mythos/;

/** Without news for this long, a conversation is considered over. */
const QUIET_MS = 30 * 60_000;

export interface Call {
  session: string;
  name: string;
  detail: string;
  agent: string;
  llm: string | null;
  start: string;
  seconds: number | null;
  error: boolean;
  /** The result does not say how the command ended. */
  unsettled?: boolean;
  size: number;
}

export interface Answer {
  agent: string;
  model: string;
  context: number;
  cached: number;
  output: number;
  cost: number | null;
  parts: Parts | null;
  ts: string;
  ttl: number;
  session: string;
  turn: string;
  /** The conversation was compacted just before. */
  compacted: boolean;
  alternatives: Record<string, number>;
}

/** A message of the user and everything it triggered. */
export interface Turn {
  text: string;
  /** When it was sent. */
  at: string;
  calls: Set<string>;
}

export class Stats {
  prompts = 0;
  firstPrompt = "";
  started = "";
  calls = new Map<string, Call>();
  answers = new Map<string, Answer>();
  agents = new Map<string, string>();
  turns = new Map<string, Turn>();
  /** Sizes at which Claude Code summarised by itself, with the model used. */
  autoCompacts: { model: string; before: number }[] = [];
  /** Seconds between the request to the model and its answer. */
  waits: number[] = [];
  /** Conversations whose last message is not finished, with the time of their last event. */
  open = new Map<string, string>();

  /** Claude is still working there: too early to judge the result. */
  isBusy(session: string, now = Date.now()): boolean {
    return now - Date.parse(this.open.get(session) ?? "") < QUIET_MS;
  }

  get cost(): number {
    return sum(this.answers.values(), (a) => a.cost ?? 0);
  }

  get cacheRate(): number {
    return (
      sum(this.answers.values(), (a) => a.cached) /
      Math.max(
        1,
        sum(this.answers.values(), (a) => a.context),
      )
    );
  }

  main(): Answer[] {
    return [...this.answers.values()].filter((a) => a.agent === MAIN);
  }

  /** Every simple command run with Bash. */
  commands(): string[] {
    return [...this.calls.values()].filter((c) => c.name === "Bash").flatMap((c) => splitCommands(c.detail));
  }

  merge(other: Stats): void {
    this.prompts += other.prompts;
    for (const key of ["calls", "answers", "agents", "turns", "open"] as const) {
      for (const [id, value] of other[key]) (this[key] as Map<string, unknown>).set(id, value);
    }
    for (const wait of other.waits) this.waits.push(wait);
    this.autoCompacts.push(...other.autoCompacts);
  }
}

/** A session (or a folder) with the configuration that applies to it. */
export type Group = [Stats, ClaudeConfig];

export function sum<V>(items: Iterable<V>, value: (item: V) => number): number {
  let total = 0;
  for (const item of items) total += value(item);
  return total;
}

export function count<V>(items: Iterable<V>, test: (item: V) => boolean): number {
  return sum(items, (item) => (test(item) ? 1 : 0));
}

/** Number of times each value appears, most frequent first. */
export function tally(values: Iterable<string>): [string, number][] {
  const found = new Map<string, number>();
  for (const value of values) found.set(value, (found.get(value) ?? 0) + 1);
  return [...found].sort((a, b) => b[1] - a[1]);
}

/** Adds `value` under each key, largest first. */
export function totals<V>(items: Iterable<V>, key: (item: V) => string, value: (item: V) => number): [string, number][] {
  const found = new Map<string, number>();
  for (const item of items) found.set(key(item), (found.get(key(item)) ?? 0) + value(item));
  return [...found].sort((a, b) => b[1] - a[1]);
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Day on this computer's clock, as 2026-12-26. */
export function localDay(ts: string | number): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function isExploration(call: Call): boolean {
  if (EXPLORE_TOOLS.has(call.name)) return true;
  if (call.name !== "Bash") return false;
  const parts = splitCommands(call.detail);
  return (
    parts.length > 0 &&
    parts.every((p) => {
      const name = wordsOf(p)[0]!;
      return EXPLORE_COMMANDS.has(name) || name === "cd" || name === "echo";
    })
  );
}

const secondsBetween = (start: string | undefined, end: string): number | null =>
  start && end ? Math.max(0, (Date.parse(end) - Date.parse(start)) / 1000) : null;

export function collect(events: Iterable<TraceEvent>, session = ""): Stats {
  const stats = new Stats();
  const asked = new Map<string, string>(); // agent -> time of the pending request to the model
  let turn = "";
  let compacted = false;
  for (const e of events) {
    if (e.agent === MAIN) {
      if (e.kind === "turn_end") stats.open.delete(session);
      else if (e.kind !== "title" && e.kind !== "compact") stats.open.set(session, e.ts);
    }
    switch (e.kind) {
      case "prompt":
        if (e.agent !== MAIN) break;
        stats.prompts += 1;
        stats.started ||= e.ts;
        stats.firstPrompt ||= e.detail;
        turn = `${session}:${stats.prompts}`;
        stats.turns.set(turn, { text: e.detail, at: e.ts, calls: new Set() });
        break;
      case "agent":
        stats.agents.set(e.agent, e.type);
        break;
      case "compact":
        compacted = true;
        if (e.trigger === "auto" && e.before) stats.autoCompacts.push({ model: stats.main().at(-1)?.model ?? "", before: e.before });
        break;
      case "llm_start":
        asked.set(e.agent, e.ts);
        break;
      case "llm": {
        const wait = secondsBetween(asked.get(e.agent), e.ts);
        asked.delete(e.agent);
        if (wait !== null) stats.waits.push(wait);
        const { agent, model, context, cached, output, cost, parts, ts, ttl, alternatives } = e;
        const after = stats.answers.get(e.id)?.compacted ?? (compacted && agent === MAIN);
        if (agent === MAIN) compacted = false;
        stats.answers.set(e.id, {
          agent,
          model,
          context,
          cached,
          output,
          cost,
          parts,
          ts,
          ttl,
          alternatives,
          session,
          turn,
          compacted: after,
        });
        break;
      }
      case "tool_start": {
        let call = stats.calls.get(e.id);
        if (!call) {
          call = { session, name: e.name, detail: e.detail, agent: e.agent, llm: null, start: e.ts, seconds: null, error: false, size: 0 };
          stats.calls.set(e.id, call);
        }
        call.llm ??= e.llm ?? null;
        if (turn && call.agent === MAIN) stats.turns.get(turn)!.calls.add(e.id);
        break;
      }
      case "tool_end": {
        const call = stats.calls.get(e.id);
        if (call) Object.assign(call, { error: e.error, unsettled: e.unsettled, size: e.size, seconds: secondsBetween(call.start, e.ts) });
        break;
      }
    }
  }
  return stats;
}

export const sessionStats = memo((path) => collect(new SessionTail(path).poll(), basename(path, ".jsonl")), sessionStamp);

export function combine(groups: Group[]): Group {
  const stats = new Stats();
  for (const [part] of groups) stats.merge(part);
  return [stats, mergeConfigs(groups.map(([, config]) => config))];
}

/** Answers whose cache had been lost: most of the conversation was sent again at full price. */
export function coldAnswers(answers: Iterable<Answer>): { answer: Answer; pause: boolean }[] {
  const found: { answer: Answer; pause: boolean }[] = [];
  const last = new Map<string, Answer>();
  for (const a of answers) {
    if (a.agent !== MAIN) continue;
    const before = last.get(a.session);
    if (before && before.context > 20_000 && a.cached < before.context * 0.5) {
      found.push({ answer: a, pause: !a.compacted && Date.parse(a.ts) - Date.parse(before.ts) > before.ttl * 60_000 });
    }
    last.set(a.session, a);
  }
  return found;
}

/** Part of the cost spent in very long conversations. */
export function longShare(stats: Stats): number {
  const long = stats.main().filter((a) => a.context > LARGE_CONTEXT);
  return sum(long, (a) => a.cost ?? 0) / (stats.cost || 1);
}
