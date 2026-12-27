import { expect, test } from "vitest";
import type { TraceEvent } from "../src/shared/types";
import { contextState, PARTS, sampleSteps } from "../web/src/logic/context";
import { applyEvents, emptySession } from "../web/src/logic/session";

let clock = 0;
const at = () => new Date(Date.UTC(2026, 0, 1) + clock++ * 1000).toISOString();
const run = (events: Record<string, unknown>[]) =>
  applyEvents(
    emptySession(),
    events.map((e) => ({ agent: "main", ts: at(), ...e }) as unknown as TraceEvent),
  );
const prompt = { kind: "prompt", detail: "hello" };
const llm = (id: string, context: number, output = 100, more = {}) => ({
  kind: "llm",
  id,
  model: "x",
  context,
  cached: 0,
  output,
  cost: 1,
  ...more,
});
const tool = (id: string, asked: string, detail: string, size: number, more = {}) => [
  { kind: "tool_start", id, name: "Read", detail, llm: asked },
  { kind: "tool_end", id, error: false, size, ...more },
];
const total = (state: NonNullable<ReturnType<typeof contextState>>) =>
  state.steps.every((s) => Math.abs(PARTS.reduce((n, p) => n + s.sizes[p], 0) - s.total) < 0.01);

test("shares the exact growth between answers and results", () => {
  const state = contextState(run([prompt, llm("a", 20_000), ...tool("r", "a", "x.ts", 35_000), llm("b", 30_100)]))!;
  expect(state).toMatchObject({ total: 30_100, sizes: { start: 20_000 } });
  expect(state.sizes.answers).toBeCloseTo(100, -1);
  expect(state.sizes.results).toBeCloseTo(10_000, -1);
  expect(total(state)).toBe(true);
});

test("a growth that the results cannot explain goes to the messages", () => {
  const state = contextState(run([prompt, llm("a", 20_000), ...tool("r", "a", "x.ts", 350), llm("b", 30_100), prompt, llm("c", 31_000)]))!;
  expect(state.sizes.results).toBeLessThan(300);
  expect(state.sizes.messages).toBeGreaterThan(9_700);
  expect(total(state)).toBe(true);
});

test("tells what no longer helps", () => {
  const state = contextState(
    run([
      prompt,
      llm("a", 20_000),
      ...tool("r1", "a", "x.ts", 35_000),
      llm("b", 30_100),
      ...tool("r2", "b", "x.ts", 35_000),
      llm("c", 40_200),
      ...tool("bad", "c", "y.ts", 3_500, { error: true }),
      llm("d", 41_300),
      prompt,
      prompt,
    ]),
  )!;
  const waste = Object.fromEntries(state.items.map((i) => [i.call.id, i.waste]));
  expect(waste).toEqual({ r1: "repeated", r2: "old", bad: "failed" });
  expect(state.waste).toBeCloseTo(21_000, -3);
});

test("starts again after a summary, and shrinks when old results are cleared", () => {
  const before = [prompt, llm("a", 20_000), ...tool("r", "a", "x.ts", 35_000), llm("b", 30_100)];
  const compacted = contextState(run([...before, { kind: "compact", trigger: "auto", before: 30_100, after: 25_000 }, llm("c", 25_000)]))!;
  expect(compacted).toMatchObject({ sizes: { start: 20_000, summary: 5_000, results: 0 }, items: [], waste: 0 });
  expect(sampleSteps(compacted.steps, 2).map((s) => s.compacted)).toEqual([false, true]);
  const cleared = contextState(run([...before, llm("c", 22_100)]))!;
  expect(cleared.sizes.start).toBe(20_000);
  expect(cleared.sizes.results).toBeCloseTo(2_000, -1);
  expect(total(cleared)).toBe(true);
});

test("ignores sub-agents, and an empty conversation", () => {
  expect(contextState(emptySession())).toBeNull();
  expect(contextState(run([prompt, llm("a", 10), llm("z", 999, 1, { agent: "z" })]))!.total).toBe(10);
});
