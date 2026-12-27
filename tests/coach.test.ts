import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { coach, searches } from "../src/engine/coach";
import { loadConfig } from "../src/engine/config";
import { Improvements } from "../src/engine/improvements";
import { report } from "../src/engine/report";
import { en, events, home, write } from "./helpers";

const search = (model: string, n = 6) =>
  events(
    { kind: "prompt", detail: "where is the price?" },
    ...Array.from({ length: n }, (_, i) => [
      {
        kind: "llm" as const,
        id: `m${i}`,
        model,
        context: 1000,
        cached: 0,
        output: 1,
        cost: 0.1,
        alternatives: { haiku: 0.002 },
        parts: null,
        ttl: 5,
      },
      { kind: "tool_start" as const, id: `t${i}`, name: "Read", detail: `f${i}.ts`, llm: `m${i}` },
      { kind: "tool_end" as const, id: `t${i}`, error: false, size: 7000 },
    ]).flat(),
  );

test("prices a search, and the same one with a sub-agent", () => {
  const [found] = searches(search("claude-sonnet-5-6"));
  expect(found).toMatchObject({ turn: 1, calls: 6, size: 42_000, model: "claude-sonnet-5-6" });
  expect(found!.cost).toBeCloseTo(0.6);
  expect(found!.estimate).toBeCloseTo(0.112);
  expect(searches(search("claude-haiku-5-5"))).toEqual([]);
  expect(searches(search("claude-opus-5-6", 1))).toEqual([]);
});

test("leaves out the files changed afterwards", () => {
  const s = search("claude-opus-5-6");
  s.calls.set("e", { ...s.calls.get("t0")!, name: "Edit", detail: "f0.ts" });
  s.turns.get("s:1")!.calls.add("e");
  expect(searches(s)[0]).toMatchObject({ calls: 5 });
});

test("one acceptance installs the sub-agent and the line of memory, one undo removes both", async () => {
  const paths = home();
  const memory = write(join(paths.claude, "CLAUDE.md"), "# Mine\n");
  const stats = search("claude-opus-5-6");
  const improvements = new Improvements(paths, "claude");
  const now = () => {
    const config = loadConfig(paths.home, paths);
    return coach(stats, config, improvements.pending(report([[stats, config]], paths, en).findings, en), [stats], paths);
  };
  const first = now();
  expect(first).toMatchObject({ agent: null, delegated: false, delegate: null });
  const { id } = await improvements.accept([first.create!], first.create!.id, en);
  expect(now()).toMatchObject({ agent: "explorer", delegated: true, create: null, delegate: null });
  expect(readFileSync(memory, "utf8")).toMatch(/^# Mine\n- To search several files.*explorer/);
  expect(improvements.list(en).map((e) => e.status)).toEqual(["active", "active"]);
  await improvements.undo(id, en);
  expect(readFileSync(memory, "utf8")).toBe("# Mine\n");
  expect(improvements.list(en)).toEqual([]);
  expect(now()).toMatchObject({ agent: null, delegated: false });
});

test("the line alone is proposed when the sub-agent already exists", () => {
  const paths = home();
  write(join(paths.claude, "agents/explorer.md"), "---\nname: explorer\nmodel: haiku\n---\n");
  const [stats, config] = [search("claude-opus-5-6"), loadConfig(paths.home, paths)];
  const found = coach(stats, config, report([[stats, config]], paths, en).findings, [stats], paths);
  expect(found).toMatchObject({ agent: "explorer", create: null, delegate: { rule: "delegate_search" } });
});

test("knows where Claude Code summarises by itself", () => {
  const s = events(
    { kind: "llm", id: "a", model: "claude-opus-5-6", context: 5, cached: 0, output: 1, cost: 1, alternatives: {} },
    { kind: "compact", trigger: "auto", before: 370_000, after: 1 },
    { kind: "compact", trigger: "manual", before: 90_000, after: 1 },
  );
  const paths = home();
  expect(coach(s, loadConfig(paths.home, paths), [], [s], paths).compactsAt).toBe(370_000);
});

test("says when a sub-agent already did part of the work, and does not advise it again", () => {
  const paths = home();
  write(join(paths.claude, "agents/explorer.md"), "---\nname: explorer\nmodel: haiku\n---\n");
  const s = search("claude-opus-5-6");
  s.calls.set("a", { ...s.calls.get("t0")!, name: "Agent", detail: "explorer · Read the project", llm: "m0" });
  s.turns.get("s:1")!.calls.add("a");
  expect(searches(s)[0]!.helper).toBe("explorer");
  const config = loadConfig(paths.home, paths);
  expect(report([[s, config]], paths, en).findings.map((f) => f.rule)).not.toContain("delegate_search");
  // Another sub-agent helped, but there is none made for searching.
  const bare = home();
  expect(report([[s, loadConfig(bare.home, bare)]], bare, en).findings.map((f) => f.rule)).toContain("explorer_agent");
});

test("proposes the missing line when only the files were given to the sub-agent", async () => {
  const paths = home();
  write(join(paths.claude, "agents/explorer.md"), "---\nname: explorer\nmodel: haiku\n---\n");
  write(join(paths.claude, "CLAUDE.md"), "- To search several files, start the explorer sub-agent.\n");
  const s = search("claude-opus-5-6");
  const improvements = new Improvements(paths, "claude");
  const now = () => {
    const config = loadConfig(paths.home, paths);
    return coach(s, config, improvements.pending(report([[s, config]], paths, en).findings, en), [s], paths);
  };
  expect(now()).toMatchObject({ delegated: true, delegate: null });
  for (const id of ["t0", "t1", "t2"]) s.calls.get(id)!.name = "WebSearch";
  const { delegate, delegated, tips } = now();
  expect([delegate!.rule, delegated, searches(s)[0]!.web]).toEqual(["delegate_web", false, 3]);
  expect(tips.map((f) => f.rule)).not.toContain("delegate_web");
  await improvements.accept([delegate!], delegate!.id, en);
  expect(now()).toMatchObject({ delegated: true, delegate: null });
});
