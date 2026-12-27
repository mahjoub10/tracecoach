import { join } from "node:path";
import { expect, test } from "vitest";
import { interrupted, measure, readTrials, saveTrial } from "../src/engine/compare";
import type { Comparison, Try, TurnCost } from "../src/shared/types";
import { verdictOf } from "../web/src/logic/comparison";
import { events, home, write } from "./helpers";

const llm = (id: string, ts: string, context: number, cost: number, more = {}) => ({
  kind: "llm" as const,
  id,
  ts,
  model: "claude-sonnet-5-6",
  context,
  cached: 0,
  output: 1,
  cost,
  parts: null,
  ttl: 5,
  alternatives: {},
  ...more,
});

test("measures one message, with its sub-agents, and not the next one", () => {
  const s = events(
    { kind: "prompt", detail: "a", ts: "2026-01-01T10:00:00Z" },
    llm("1", "2026-01-01T10:00:02Z", 1000, 0.1),
    { kind: "tool_start", id: "t1", name: "Agent", detail: "explorer", llm: "1" },
    { kind: "tool_start", id: "t2", name: "Read", detail: "f", llm: "1" },
    { kind: "agent", agent: "x", type: "explorer", parentTool: "t1" },
    llm("2", "2026-01-01T10:00:05Z", 9000, 0.02, { agent: "x", model: "claude-haiku-5-5" }),
    llm("3", "2026-01-01T10:00:09Z", 1500, 0.1),
    { kind: "prompt", detail: "b", ts: "2026-01-01T11:00:00Z" },
    llm("4", "2026-01-01T11:00:01Z", 2000, 5),
  );
  const used = measure(s, 1)!;
  expect(used.cost).toBeCloseTo(0.22);
  expect(used).toMatchObject({ seconds: 9, start: 1000, added: 500, calls: 1, models: ["sonnet-5-6"], helpers: ["explorer (haiku-5-5)"] });
  expect(measure(s, 9)).toBeNull();
  expect([interrupted(s, 1), interrupted(s, 9)]).toEqual([false, true]);
  s.calls.set("t3", { ...s.calls.get("t2")!, llm: "3" });
  expect(interrupted(s, 1)).toBe(true);
});

test("compares the latest finished try with the first time", () => {
  const used = (cost: number, helpers: string[] = []): TurnCost => ({
    at: "",
    cost,
    seconds: 1,
    start: 0,
    added: 0,
    calls: 0,
    models: [],
    helpers,
  });
  const one = (u: TurnCost | null, more: Partial<Try> = {}): Try => ({
    session: "s",
    running: false,
    error: null,
    used: u,
    actions: [],
    ...more,
  });
  const base: Comparison = { source: "a", turn: 1, question: "", original: used(10), tries: [one(used(8)), one(used(5, ["explorer"]))] };
  expect(verdictOf(base)).toEqual({ change: -0.5, helped: true });
  expect(verdictOf({ ...base, tries: [...base.tries, one(used(1), { running: true })] })!.change).toBe(-0.5);
  expect(verdictOf({ ...base, tries: [one(used(1), { error: "failed" })] })).toBeNull();
  expect(verdictOf({ ...base, original: null })).toBeNull();
});

test("keeps every try, and reads those of the first format", () => {
  const paths = home();
  write(join(paths.data, "trials.json"), JSON.stringify([{ source: "a", turn: 1, improved: "b", without: "c" }, { turn: 2 }]));
  saveTrial(paths, { source: "a", turn: 1, session: "d" });
  expect(readTrials(paths).map((t) => t.session)).toEqual(["b", "d"]);
});
