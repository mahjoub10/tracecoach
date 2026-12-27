import { expect, test } from "vitest";
import { locale } from "../src/shared/locale";
import type { TraceEvent } from "../src/shared/types";
import { price } from "../web/src/format";
import { buildGraph, locateCall } from "../web/src/logic/graph";
import { applyEvents, callCosts, costSplit, elapsed, emptySession, type Session, summarizeTurns, totals } from "../web/src/logic/session";

type Loose = { kind: TraceEvent["kind"]; agent?: string; ts?: string } & Record<string, unknown>;
const run = (events: Loose[], from: Session = emptySession()) =>
  applyEvents(
    from,
    events.map((e) => ({ agent: "main", ts: "2026-01-01T00:00:00Z", ...e }) as TraceEvent),
  );

const prompt = { kind: "prompt", detail: "hello" } as const;
const llm = (id: string, cost: number | null = 1, extra = {}): Loose => ({
  kind: "llm",
  id,
  model: "claude-x",
  context: 10,
  cached: 5,
  output: 1,
  cost,
  ...extra,
});
const start = (id: string, name = "Bash", extra = {}): Loose => ({ kind: "tool_start", id, name, detail: id, ...extra });
const end = (id: string, extra = {}): Loose => ({ kind: "tool_end", id, error: false, size: 1, ...extra });
const node = (s: Session, id: string) => buildGraph(s).nodes.find((n) => n.id === id);
const edge = (s: Session, id: string) => buildGraph(s).edges.find((e) => e.id === id);

test("does not count repeated lines twice", () => {
  const s = run([prompt, start("a"), llm("m"), llm("m"), start("a", "Bash", { llm: "m" }), end("a", { ts: "2026-01-01T00:00:02Z" })]);
  expect(totals(s)).toMatchObject({ cost: 1, calls: 1, answers: 1, cacheRate: 0.5 });
  expect(elapsed(s.calls.get("a")!)).toBe(2000);
  expect(edge(s, "llm:main:claude-x>tool:main:Bash")).toMatchObject({ loop: true, count: 1 });
});

test("leaves the previous state alone", () => {
  const before = run([prompt, start("a")]);
  run([end("a"), { kind: "turn_end" }], before);
  expect(before.calls.get("a")!.running).toBe(true);
  expect(before.agents.get("main")!.running).toBe(true);
});

test("shares the price of an answer between its tools", () => {
  const s = run([prompt, llm("m", 1), start("a", "Bash", { llm: "m" }), start("b", "Read", { llm: "m" })]);
  expect([...callCosts(s).values()]).toEqual([0.5, 0.5]);
});

test("charges a sub-agent, even a late one, to the message that started it", () => {
  const s = run([
    prompt,
    llm("m1", 1),
    start("t", "Agent", { llm: "m1" }),
    { kind: "agent", agent: "z", type: "Explore", parentTool: "t" },
    prompt,
    llm("m2", 2),
    llm("s1", 0.5, { agent: "z" }),
  ]);
  const turns = summarizeTurns(s);
  expect(turns.map((t) => t.cost)).toEqual([1.5, 2]);
  expect(turns.reduce((n, t) => n + t.cost!, 0)).toBe(totals(s).cost);
  expect(callCosts(s).get("t")).toBe(1.5);
  expect(edge(s, "llm:main:claude-x>agent:z")).toBeDefined();
  expect(node(s, "tool:main:Agent")).toBeUndefined();
});

test("adds up the steps of a message to its total", () => {
  const s = run([prompt, llm("m1", 1), start("a", "Bash", { llm: "m1" }), end("a"), llm("m2", 0.25)]);
  const [turn] = summarizeTurns(s);
  const steps = turn!.calls.reduce((n, c) => n + callCosts(s).get(c.id)!, 0);
  expect(steps + turn!.writing).toBe(turn!.cost);
});

test("lights the model after the tool, and nothing at the end", () => {
  let s = run([prompt, llm("m"), start("a")]);
  expect(node(s, "tool:main:Bash")!.active).toBe(true);
  expect(node(s, "llm:main:claude-x")!.active).toBe(false);
  s = run([end("a")], s);
  expect(node(s, "llm:main:claude-x")!.active).toBe(true);
  s = run([{ kind: "turn_end" }], s);
  expect(buildGraph(s).nodes.every((n) => !n.active)).toBe(true);
});

test("groups MCP tools by server without overlap", () => {
  const s = run([start("a", "mcp__docs__search"), start("b", "mcp__docs__get"), start("c")]);
  expect(node(s, "mcp:main:docs")!.count).toBe(2);
  const { nodes } = buildGraph(s);
  expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBe(nodes.length);
});

test("keeps an unknown price unknown", () => {
  const s = run([prompt, llm("m", null)]);
  expect(totals(s)).toMatchObject({ cost: null, unpriced: true });
  expect(price(null, locale("en"))).toMatch(/unknown/);
});

const names = (n: number) => Array.from({ length: n }, (_, i) => start(`c${i}`, `Tool${i}`));
const overlaps = ({ nodes }: ReturnType<typeof buildGraph>) =>
  nodes.some((a, i) => nodes.slice(i + 1).some((b) => Math.abs(a.y - b.y) < 62 && a.x < b.x + b.width && b.x < a.x + a.width));

test("folds the least used tools, and unfolds them on demand", () => {
  const s = run([prompt, llm("m"), ...names(9), start("again", "Tool8"), end("c7", { error: true })]);
  const more = node(s, "more:main:tools")!;
  expect(more).toMatchObject({ open: false, folded: { what: "tools", size: 4 }, count: 4, errors: 1, active: true });
  expect(node(s, "tool:main:Tool8")).toBeDefined();
  const unfolded = buildGraph(s, new Set([more.id]));
  expect(unfolded.nodes.filter((n) => n.kind === "tool")).toHaveLength(9);
  expect(unfolded.nodes.find((n) => n.id === more.id)).toMatchObject({ open: true, count: 0 });
  expect(overlaps(unfolded)).toBe(false);
  expect(buildGraph(run([prompt, llm("m"), ...names(6)])).nodes.some((n) => n.kind === "more")).toBe(false);
});

test("a folded sub-agent speaks for those it started", () => {
  const s = run([
    prompt,
    llm("m", 1),
    start("t", "Agent", { llm: "m" }),
    { kind: "agent", agent: "a", type: "Plan", parentTool: "t" },
    llm("a1", 1, { agent: "a" }),
    start("u", "Agent", { agent: "a", llm: "a1" }),
    { kind: "agent", agent: "b", type: "Explore", parentTool: "u" },
    llm("b1", 2, { agent: "b" }),
    start("r", "Read", { agent: "b", llm: "b1" }),
  ]);
  expect(node(s, "agent:a")).toMatchObject({ open: false, cost: 3, share: 0.75, active: true, last: "r" });
  expect(node(s, "llm:a:claude-x")).toMatchObject({ label: "x", count: 1 });
  expect(node(s, "agent:b")).toBeUndefined();
  const one = buildGraph(s, new Set(["agent:a"]));
  expect(one.nodes.find((n) => n.id === "agent:a")).toMatchObject({ open: true, cost: 1 });
  expect(one.nodes.find((n) => n.id === "agent:b")).toMatchObject({ open: false, cost: 2 });
  const all = buildGraph(s, new Set(["agent:a", "agent:b"]));
  expect(all.nodes.some((n) => n.id === "tool:b:Read")).toBe(true);
  for (const graph of [buildGraph(s), one, all]) {
    const ids = new Set(graph.nodes.map((n) => n.id));
    expect(ids.size).toBe(graph.nodes.length);
    expect(graph.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
    expect(overlaps(graph)).toBe(false);
  }
});

test("folds a crowd of sub-agents", () => {
  const crowd = Array.from({ length: 12 }, (_, i): Loose[] => [
    start(`t${i}`, "Agent", { llm: "m" }),
    { kind: "agent", agent: `a${i}`, type: "Explore", parentTool: `t${i}` },
    llm(`l${i}`, i, { agent: `a${i}` }),
  ]).flat();
  const s = run([prompt, llm("m"), ...crowd]);
  expect(node(s, "more:main:agents")).toMatchObject({ folded: { what: "agents", size: 7 }, cost: 21 });
  const unfolded = buildGraph(s, new Set(["more:main:agents", "agent:a3"]));
  expect(unfolded.nodes.filter((n) => n.kind === "agent")).toHaveLength(13);
  expect(overlaps(unfolded)).toBe(false);
});

test("shares the cost between the conversation and its sub-agents, without losing any", () => {
  const s = run([
    prompt,
    llm("m1", 1),
    llm("m2", 2),
    start("t", "Agent", { llm: "m1" }),
    { kind: "agent", agent: "z", type: "Explore", parentTool: "t" },
    llm("s1", 5, { agent: "z", model: "claude-y" }),
    llm("s2", null, { agent: "z", model: "unknown" }),
  ]);
  const parts = costSplit(s);
  expect(parts).toEqual([
    { main: false, model: "claude-y", answers: 1, cost: 5 },
    { main: true, model: "claude-x", answers: 2, cost: 3 },
    { main: false, model: "unknown", answers: 1, cost: null },
  ]);
  expect(parts.reduce((n, p) => n + (p.cost ?? 0), 0)).toBe(totals(s).cost);
  expect(costSplit(emptySession())).toEqual([]);
});

test("finds the card of a call, even when it is folded", () => {
  const tools = ["A", "B", "C", "D", "E", "F", "G"].flatMap((name) => [start(`${name}1`, name), start(`${name}2`, name)]);
  const s = run([
    prompt,
    ...tools,
    start("rare", "mcp__db__query"),
    start("t", "Agent"),
    { kind: "agent", agent: "z", type: "Explore", parentTool: "t" },
    start("deep", "Bash", { agent: "z" }),
    start("t2", "Agent", { agent: "z" }),
    { kind: "agent", agent: "y", type: "Plan", parentTool: "t2" },
    start("deeper", "Read", { agent: "y" }),
    { kind: "agent", agent: "lost", type: "Lost" },
    start("alone", "Read", { agent: "lost" }),
  ]);
  const none = new Set<string>();
  const find = (id: string) => {
    const found = locateCall(s, none, id)!;
    expect(
      buildGraph(s, found.open).nodes.map((n) => n.id),
      id,
    ).toContain(found.id);
    return { id: found.id, open: [...found.open] };
  };
  expect(find("A1")).toEqual({ id: "tool:main:A", open: [] }); // already there: nothing else unfolds
  expect(find("rare")).toMatchObject({ id: "mcp:main:db" });
  expect(find("deep")).toEqual({ id: "tool:z:Bash", open: ["agent:z"] });
  expect(find("deeper").id).toBe("tool:y:Read");
  expect(find("t").id).toBe("agent:z"); // the call that started a sub-agent is its card
  expect(find("alone").id).toBe("tool:lost:Read");
  expect(locateCall(s, none, "unknown")).toBeNull();
});
