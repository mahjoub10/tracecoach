import { expect, test } from "vitest";
import type { TraceEvent } from "../src/shared/types";
import { type Filter, findCards, pathTo } from "../web/src/logic/filter";
import { buildGraph } from "../web/src/logic/graph";
import { applyEvents, emptySession } from "../web/src/logic/session";

type Loose = { kind: TraceEvent["kind"]; agent?: string } & Record<string, unknown>;
const llm = (id: string, cost: number, agent = "main"): Loose => ({
  kind: "llm",
  id,
  agent,
  model: "claude-x",
  context: 1,
  cached: 0,
  output: 1,
  cost,
});
const uses = (id: string, name: string, detail: string, more: { llm?: string; agent?: string; error?: boolean } = {}): Loose[] => [
  { kind: "tool_start", id, name, detail, llm: more.llm, agent: more.agent ?? "main" },
  { kind: "tool_end", id, error: more.error ?? false, size: 1, agent: more.agent ?? "main" },
];
const session = applyEvents(
  emptySession(),
  [
    { kind: "prompt", detail: "go" },
    llm("m1", 9),
    llm("m2", 0.1),
    ...uses("dear", "Bash", "npm run build", { llm: "m1" }),
    ...["A", "B", "C", "D", "E"].flatMap((name) => [...uses(`${name}1`, name, "x", { llm: "m2" }), ...uses(`${name}2`, name, "x")]),
    ...uses("bash2", "Bash", "Déployer"),
    ...uses("rare", "mcp__db__query", "select 1", { error: true }),
    ...uses("spawn", "Agent", "look"),
    { kind: "agent", agent: "z", type: "Explore", parentTool: "spawn" },
    ...uses("deep", "Read", "/x/secret-place.ts", { agent: "z", error: true }),
  ].map((e) => ({ agent: "main", ts: "2026-01-01T00:00:00Z", ...e }) as TraceEvent),
);
const find = (filter: Partial<Filter>, open: string[] = []) => {
  const found = findCards(session, buildGraph(session, new Set(open)).nodes, { words: "", only: "all", ...filter });
  return found && { cards: [...found.cards], calls: found.calls };
};

test("asks for nothing: the whole graph", () => {
  expect(find({})).toBeNull();
  expect(find({ words: "  " })).toBeNull();
});

test("finds calls by their words, without accents, even behind a folded card", () => {
  expect(find({ words: "deployer" })).toEqual({ cards: ["tool:main:Bash"], calls: 1 });
  expect(find({ words: "secret-place" })).toEqual({ cards: ["agent:z"], calls: 1 });
  expect(find({ words: "secret-place" }, ["agent:z"])).toEqual({ cards: ["tool:z:Read"], calls: 1 });
  expect(find({ words: "select 1" })).toEqual({ cards: ["more:main:tools"], calls: 1 });
  expect(find({ words: "nowhere" })).toEqual({ cards: [], calls: 0 });
});

test("finds a card by its name", () => {
  expect(find({ words: "explore" })!.cards).toEqual(["agent:z"]);
  expect(find({ words: "claude" })!.cards).toContain("agent:main");
});

test("keeps the failures, or what costs a lot", () => {
  expect(find({ only: "errors" })).toEqual({ cards: ["more:main:tools", "agent:z"], calls: 2 });
  expect(find({ only: "errors", words: "select" })).toEqual({ cards: ["more:main:tools"], calls: 1 });
  expect(find({ only: "costly" })).toEqual({ cards: ["tool:main:Bash"], calls: null });
});

test("follows the links back to the start", () => {
  const { edges } = buildGraph(session, new Set(["agent:z"]));
  expect([...pathTo(edges, "tool:z:Read")].reverse()).toEqual([
    "user>agent:main",
    "agent:main>llm:main:claude-x",
    "llm:main:claude-x>agent:z",
    "agent:z>llm:z:?",
    "llm:z:?>tool:z:Read",
  ]);
  expect(pathTo(edges, null).size).toBe(0);
  expect(
    pathTo(
      [
        { source: "a", target: "b" },
        { source: "b", target: "a" },
      ].map((e, i) => ({ ...edges[0]!, ...e, id: `${i}` })),
      "a",
    ).size,
  ).toBe(2);
});
