/** State of a conversation, built from its events. Pure functions, no React. */
import type { TraceEvent } from "../../../src/shared/types";

export const MAIN = "main";

export interface Agent {
  id: string;
  type: string;
  parentTool: string | null;
  running: boolean;
  thinking: boolean;
  text?: string;
}

export interface Call {
  id: string;
  agent: string;
  name: string;
  detail: string;
  turn: number;
  llm?: string;
  start: string;
  end: string | null;
  running: boolean;
  error: boolean;
  text?: string;
  result?: string;
  /** Characters and images of the result. */
  size: number;
  images: number;
}

export interface Answer {
  id: string;
  agent: string;
  turn: number;
  model: string;
  context: number;
  cached: number;
  output: number;
  cost: number | null;
  ts: string;
  /** Minutes during which the cache stays warm. */
  ttl: number;
  /** Price of reading the conversation again once the cache is cold. */
  cold: number | null;
  text?: string;
}

/** The conversation was summarised to free some room. */
export interface Compact {
  ts: string;
  turn: number;
  trigger: string;
  before: number;
  after: number | null;
}

interface Turn {
  index: number;
  ts: string;
  detail: string;
}

export interface Session {
  agents: Map<string, Agent>;
  calls: Map<string, Call>;
  answers: Map<string, Answer>;
  turns: Turn[];
  compacts: Compact[];
}

export const emptySession = (): Session => ({ agents: new Map(), calls: new Map(), answers: new Map(), turns: [], compacts: [] });

const agentOf = (s: Session, id: string): Agent =>
  s.agents.get(id) ?? { id, type: id === MAIN ? "Claude" : "agent", parentTool: null, running: false, thinking: false };

const update = (s: Session, id: string, change: Partial<Agent>) => s.agents.set(id, { ...agentOf(s, id), ...change });

/** Its work is over: what still seemed to run was interrupted. */
function closeCalls(s: Session, agent: string): void {
  for (const c of s.calls.values()) if (c.agent === agent && c.running) s.calls.set(c.id, { ...c, running: false });
}

type EventOf<K extends TraceEvent["kind"]> = Extract<TraceEvent, { kind: K }>;

/** An answer takes several lines repeating the same tokens: the last one is right, but each brings its text. */
function addAnswer(s: Session, e: EventOf<"llm">): void {
  const old = s.answers.get(e.id);
  const { id, agent, model, context, cached, output, cost, ts, ttl, cold } = e;
  const text = [old?.text, e.text].filter(Boolean).join("\n") || undefined;
  s.answers.set(id, { id, agent, model, context, cached, output, cost, ts, ttl, cold, text, turn: old?.turn ?? s.turns.length });
  if (!s.agents.has(agent)) update(s, agent, {});
}

function startCall(s: Session, e: EventOf<"tool_start">): void {
  const { id, agent, name, detail, llm, text } = e;
  const old = s.calls.get(id);
  if (old) {
    s.calls.set(id, { ...old, llm: old.llm ?? llm, detail: old.detail || detail, text: old.text ?? text });
    return;
  }
  const fresh = { end: null, running: true, error: false, size: 0, images: 0 };
  s.calls.set(id, { ...fresh, id, agent, name, detail, llm, text, turn: s.turns.length, start: e.ts });
  update(s, agent, { running: true, thinking: false });
}

function endCall(s: Session, e: EventOf<"tool_end">): void {
  const call = s.calls.get(e.id);
  if (!call) return;
  s.calls.set(e.id, { ...call, running: false, end: e.ts, error: e.error, result: e.text, size: e.size, images: e.images ?? 0 });
  const busy = s.calls.values().some((c) => c.agent === e.agent && c.running);
  if (agentOf(s, e.agent).running && !busy) update(s, e.agent, { thinking: true });
}

/** Changes `s`, a copy made by `applyEvents`. */
function applyEvent(s: Session, e: TraceEvent): void {
  switch (e.kind) {
    case "agent":
      update(s, e.agent, { type: e.type, parentTool: e.parentTool, text: e.text });
      break;
    case "prompt":
      closeCalls(s, e.agent);
      update(s, e.agent, { running: true, thinking: true, ...(e.text && { text: e.text }) });
      if (e.agent === MAIN) s.turns.push({ index: s.turns.length + 1, ts: e.ts, detail: e.detail });
      break;
    case "llm_start":
      update(s, e.agent, { running: true, thinking: true });
      break;
    case "llm":
      addAnswer(s, e);
      break;
    case "tool_start":
      startCall(s, e);
      break;
    case "tool_end":
      endCall(s, e);
      break;
    case "compact":
      s.compacts.push({ ts: e.ts, turn: s.turns.length, trigger: e.trigger, before: e.before, after: e.after });
      break;
    case "turn_end":
      closeCalls(s, e.agent);
      update(s, e.agent, { running: false, thinking: false });
      break;
  }
}

/** The conversation once these events have happened; the previous one is not changed. */
export function applyEvents(previous: Session, events: TraceEvent[]): Session {
  const s: Session = {
    agents: new Map(previous.agents),
    calls: new Map(previous.calls),
    answers: new Map(previous.answers),
    turns: [...previous.turns],
    compacts: [...previous.compacts],
  };
  for (const e of events) applyEvent(s, e);
  return s;
}

export const elapsed = (call: Call): number | null =>
  call.start && call.end ? Math.max(0, Date.parse(call.end) - Date.parse(call.start)) : null;

/** Sum of the known prices; null only when none is known. */
export function sumCost(items: Iterable<{ cost: number | null }>): number | null {
  let total: number | null = null;
  let empty = true;
  for (const { cost } of items) {
    empty = false;
    if (cost !== null) total = (total ?? 0) + cost;
  }
  return empty ? 0 : total;
}

/** The tool call that created each sub-agent. */
export function spawnCalls(s: Session): Map<string, Agent> {
  const spawned = new Map<string, Agent>();
  for (const a of s.agents.values()) {
    const call = a.parentTool ? s.calls.get(a.parentTool) : undefined;
    if (call && call.agent !== a.id) spawned.set(call.id, a);
  }
  return spawned;
}

/**
 * Price of each tool call. A tool is free in itself: it gets the model answer that asked for it,
 * shared between the tools of that answer. A sub-agent adds its whole cost.
 */
export function callCosts(s: Session): Map<string, number | null> {
  const shared = new Map<string, number>();
  for (const c of s.calls.values()) if (c.llm) shared.set(c.llm, (shared.get(c.llm) ?? 0) + 1);
  const spawned = spawnCalls(s);
  const children = Map.groupBy(spawned, ([callId]) => s.calls.get(callId)!.agent);

  const agentCost = (id: string, seen: Set<string>): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    let total = 0;
    for (const a of s.answers.values()) if (a.agent === id) total += a.cost ?? 0;
    for (const [, child] of children.get(id) ?? []) total += agentCost(child.id, seen);
    return total;
  };

  const costs = new Map<string, number | null>();
  for (const c of s.calls.values()) {
    const answer = c.llm ? s.answers.get(c.llm) : undefined;
    const own = answer?.cost == null ? null : answer.cost / shared.get(c.llm!)!;
    const child = spawned.get(c.id);
    costs.set(c.id, child ? (own ?? 0) + agentCost(child.id, new Set()) : own);
  }
  return costs;
}

export interface TurnSummary extends Turn {
  calls: Call[];
  cost: number | null;
  /** Share of the model answers that asked for no tool. */
  writing: number;
  errors: number;
  /** The conversation was compacted during this message. */
  compacts: Compact[];
}

export function summarizeTurns(s: Session): TurnSummary[] {
  const spawned = spawnCalls(s);
  const origin = new Map([...spawned].map(([callId, agent]) => [agent.id, s.calls.get(callId)!]));
  // A sub-agent belongs to the message that started it, even if it ends later.
  const turnOf = (item: { agent: string; turn: number }): number => {
    let current = item;
    for (let depth = 0; depth < 10; depth++) {
      const parent = origin.get(current.agent);
      if (!parent) break;
      current = parent;
    }
    return current.turn;
  };
  const withTools = new Set([...s.calls.values()].map((c) => c.llm));
  const calls = Map.groupBy(s.calls.values(), turnOf);
  const answers = Map.groupBy(s.answers.values(), turnOf);
  const before: Turn[] = calls.has(0) || answers.has(0) ? [{ index: 0, ts: "", detail: "" }] : [];
  return [...before, ...s.turns].map((turn) => {
    const mine = answers.get(turn.index) ?? [];
    const own = calls.get(turn.index) ?? [];
    return {
      ...turn,
      calls: own,
      cost: sumCost(mine),
      writing: sumCost(mine.filter((a) => !withTools.has(a.id))) ?? 0,
      errors: own.filter((c) => c.error).length,
      compacts: s.compacts.filter((c) => c.turn === turn.index),
    };
  });
}

export function totals(s: Session) {
  const answers = [...s.answers.values()];
  const sum = (key: "context" | "cached" | "output") => answers.reduce((n, a) => n + a[key], 0);
  const context = sum("context");
  return {
    cost: sumCost(answers),
    unpriced: answers.some((a) => a.cost === null),
    turns: s.turns.length,
    answers: answers.length,
    calls: s.calls.size,
    errors: [...s.calls.values()].filter((c) => c.error).length,
    agents: [...s.agents.keys()].filter((id) => id !== MAIN).length,
    lastContext: answers.findLast((a) => a.agent === MAIN)?.context ?? 0,
    cacheRate: context ? sum("cached") / context : 0,
    output: sum("output"),
    running: [...s.agents.values()].some((a) => a.running),
  };
}

/** The cost shared between the conversation and its sub-agents, model by model, the highest first. */
export function costSplit(s: Session): { main: boolean; model: string; answers: number; cost: number | null }[] {
  const groups = Map.groupBy(s.answers.values(), (a) => JSON.stringify([a.agent === MAIN, a.model]));
  return [...groups.values()]
    .map((all) => ({ main: all[0]!.agent === MAIN, model: all[0]!.model, answers: all.length, cost: sumCost(all) }))
    .sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0));
}

/** Files read or changed in the conversation, the most used first. */
export interface FileUse {
  path: string;
  reads: number;
  edits: number;
  cost: number;
  callIds: string[];
}

const READS = new Set(["Read"]);
const EDITS = new Set(["Edit", "Write", "NotebookEdit"]);

export function filesOf(s: Session, costs: Map<string, number | null>): FileUse[] {
  const files = new Map<string, FileUse>();
  for (const c of s.calls.values()) {
    if (!READS.has(c.name) && !EDITS.has(c.name)) continue;
    const path = c.detail.replace(/ \(@\d+\)$/, "");
    if (!path) continue;
    const file = files.get(path) ?? { path, reads: 0, edits: 0, cost: 0, callIds: [] };
    if (READS.has(c.name)) file.reads++;
    else file.edits++;
    file.cost += costs.get(c.id) ?? 0;
    file.callIds.push(c.id);
    files.set(path, file);
  }
  return [...files.values()].sort((a, b) => b.callIds.length - a.callIds.length || b.cost - a.cost);
}

/** Is the next message cheap? The cache lives a few minutes after the last answer. */
export function cacheState(s: Session, now: number): { left: number; cold: number | null; context: number } | null {
  const last = [...s.answers.values()].findLast((a) => a.agent === MAIN);
  if (!last?.ts) return null;
  return { left: Date.parse(last.ts) + last.ttl * 60_000 - now, cold: last.cold, context: last.context };
}
