/**
 * What fills the context window, worked out from the events. Pure functions, no React.
 * The size at each answer is exact. Between two answers, the growth is shared between what was added: the answer itself (its tokens
 * are known) and the results of its tools (in proportion of their size). So the parts always add up to the real size.
 */
import { type Call, MAIN, type Session } from "./session";

/** Why a result probably no longer helps. */
export type Waste = "repeated" | "failed" | "old";

export interface ContextItem {
  call: Call;
  tokens: number;
  waste: Waste | null;
}

export const PARTS = ["start", "summary", "messages", "answers", "results"] as const;
export type Part = (typeof PARTS)[number];
export type Sizes = Record<Part, number>;

export interface ContextStep {
  ts: string;
  turn: number;
  total: number;
  sizes: Sizes;
  /** The conversation was summarised just before. */
  compacted: boolean;
}

export interface ContextState {
  total: number;
  sizes: Sizes;
  /** Results still in the window, the largest first. */
  items: ContextItem[];
  waste: number;
  steps: ContextStep[];
}

/** Rough sizes, only used to share a growth that is known. */
const CHARS_PER_TOKEN = 3.5;
const IMAGE_TOKENS = 1500;
const CALL_TOKENS = 20;
/** Beyond this, the growth comes from something else than the results: reminders, attached files. */
const MARGIN = 1.7;

/** A result this large, and this many messages old, was probably already used. */
const OLD_TOKENS = 4000;
const OLD_TURNS = 2;
const SMALL = 150;
/** Asking the same thing again makes the previous result useless. The detail of other tools does not say enough. */
const REPEATABLE = /^(Read|Bash|Grep|Glob|WebFetch|WebSearch|mcp__.+)$/;

const guess = (c: Call) => c.size / CHARS_PER_TOKEN + c.images * IMAGE_TOKENS + CALL_TOKENS;
const add = (values: Iterable<number>) => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

/** The window while the conversation is read again, answer after answer. */
class Window {
  readonly fixed: Omit<Sizes, "results"> = { start: 0, summary: 0, messages: 0, answers: 0 };
  results = new Map<Call, number>();

  get sizes(): Sizes {
    return { ...this.fixed, results: add(this.results.values()) };
  }

  /** Only what is always there and the summary are left. */
  summarise(size: number): void {
    const start = Math.min(this.fixed.start, size);
    Object.assign(this.fixed, { start, summary: size - start, messages: 0, answers: 0 });
    this.results = new Map();
  }

  /** The window got smaller without a summary: old results are cleared first. */
  shrink(tokens: number): void {
    const held = add(this.results.values());
    const kept = held ? Math.max(0, 1 - tokens / held) : 0;
    for (const [call, size] of this.results) this.results.set(call, size * kept);
    let left = Math.max(0, tokens - held);
    for (const part of ["answers", "messages", "summary", "start"] as const) {
      const taken = Math.min(left, this.fixed[part]);
      this.fixed[part] -= taken;
      left -= taken;
    }
  }

  /** Shares a growth between the last answer, the results of the tools it asked for, and the rest: messages, reminders. */
  grow(growth: number, output: number, asked: Call[]): void {
    const expected = add(asked.map(guess));
    const scale = Math.min(1, growth / Math.max(1, output + expected));
    const written = output * scale;
    const read = asked.length ? Math.min(growth - written, expected * MARGIN) : 0;
    for (const call of asked) this.results.set(call, (read * guess(call)) / expected);
    this.fixed.answers += written;
    this.fixed.messages += growth - written - read;
  }
}

/** Says, for each result still in the window, whether it probably no longer helps. */
function wasteFinder(results: Map<Call, number>, turns: number): (call: Call, tokens: number) => Waste | null {
  const name = (c: Call) => `${c.name} ${c.detail}`;
  const latest = new Map<string, Call>();
  for (const call of results.keys()) if (REPEATABLE.test(call.name) && call.detail) latest.set(name(call), call);
  return (call, tokens) => {
    if (tokens < SMALL) return null;
    if ((latest.get(name(call)) ?? call) !== call) return "repeated";
    if (call.error) return "failed";
    return tokens >= OLD_TOKENS && turns - call.turn >= OLD_TURNS ? "old" : null;
  };
}

export function contextState(s: Session): ContextState | null {
  const answers = [...s.answers.values()].filter((a) => a.agent === MAIN && a.context > 0);
  const last = answers.at(-1);
  if (!last) return null;
  const asked = Map.groupBy(
    [...s.calls.values()].filter((c) => c.agent === MAIN && c.llm),
    (c) => c.llm!,
  );
  const window = new Window();
  const steps = answers.map((answer, i): ContextStep => {
    const before = answers[i - 1];
    const compacted = before !== undefined && s.compacts.some((c) => c.ts > before.ts && c.ts <= answer.ts);
    if (!before) window.fixed.start = answer.context;
    else if (compacted) window.summarise(answer.context);
    else if (answer.context < before.context) window.shrink(before.context - answer.context);
    else window.grow(answer.context - before.context, before.output, asked.get(before.id) ?? []);
    return { ts: answer.ts, turn: answer.turn, total: answer.context, sizes: window.sizes, compacted };
  });

  const wasteOf = wasteFinder(window.results, s.turns.length);
  const items = [...window.results]
    .map(([call, tokens]): ContextItem => ({ call, tokens, waste: wasteOf(call, tokens) }))
    .sort((a, b) => b.tokens - a.tokens);
  return {
    total: last.context,
    sizes: steps.at(-1)!.sizes,
    items,
    waste: add(items.filter((i) => i.waste).map((i) => i.tokens)),
    steps,
  };
}

/** At most `count` steps, evenly spread. Those that follow a summary are kept: the fall must be seen. */
export function sampleSteps(steps: ContextStep[], count: number): ContextStep[] {
  if (steps.length <= count) return steps;
  const size = steps.length / count;
  return Array.from({ length: count }, (_, i) => {
    const group = steps.slice(Math.floor(i * size), Math.floor((i + 1) * size));
    return { ...group.at(-1)!, compacted: group.some((step) => step.compacted) };
  });
}
