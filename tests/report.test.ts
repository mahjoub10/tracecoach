import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { challenges, choose, progress } from "../src/engine/challenges";
import { type ClaudeConfig, loadConfig } from "../src/engine/config";
import { guide } from "../src/engine/guide";
import { modelAdvice } from "../src/engine/modelAdvice";
import { explorer, reviewer, system, tester } from "../src/engine/proposals";
import { replay } from "../src/engine/replay";
import { beforeAfter, report } from "../src/engine/report";
import { deepPrompt, toMarkdown } from "../src/engine/reportText";
import { diagnose } from "../src/engine/rules/index";
import { riskyCommands, secretReads } from "../src/engine/rules/safety";
import { signature, splitCommands } from "../src/engine/shell";
import type { Answer, Group, Stats } from "../src/engine/stats";
import { answer, bash, call, en, events, fr, group, home, type Loose, SECRET, stats, working, write } from "./helpers";

const paths = home();
const rules = (s: Stats, more: Partial<ClaudeConfig> = {}) => diagnose([group(s, more)], paths, en).map((f) => f.rule);
const times = <V>(n: number, value: V): V[] => Array.from({ length: n }, () => value);

test("splits shell commands and names habits", () => {
  expect(splitCommands("cd a && git status | head; ls 'x; y'")).toEqual(["cd a", "git status", "head", "ls ''"]);
  expect(splitCommands("python - <<'E'\nrm -rf x\nE\nls")).toEqual(["python -", "ls"]);
  expect(signature("git -C x status")).not.toBeNull();
  expect(signature("FOO=1 docker exec -it a b")).toBe("docker exec");
  for (const command of ["ls -la", "$(x)", "q thing"]) expect(signature(command)).toBeNull();
});

describe("rules", () => {
  test("suggest a skill and a browser server", () => {
    const calls = [
      ...times(4, bash("docker compose up")),
      ...times(4, bash("uv run pytest")),
      ...times(2, bash("chrome --headless=new x")),
    ];
    expect(rules(working(...calls))).toEqual(expect.arrayContaining(["missing_skill", "browser_mcp"]));
    expect(rules(working(...calls), { mcp: ["playwright"] })).not.toContain("browser_mcp");
  });

  test("notice failures and unprotected secrets", () => {
    expect(rules(working(...times(3, bash("make", { error: true })), bash("make")))).toContain("failing_tools");
    expect(rules(stats())).toContain("unprotected_secrets");
    expect(rules(stats(), { deny: ["Read(.env)"] })).not.toContain("unprotected_secrets");
  });

  test("suggest each sub-agent only when useful", () => {
    const reading = times(20, call("Read", "/a"));
    const busy = [...times(5, bash("uv run pytest -q")), ...times(8, bash("docker ps")), ...times(8, call("Edit", "/a"))];
    const agents = (s: Stats, more = {}) => diagnose([group(s, more)], paths, en).filter((f) => f.kind === "subagent").length;
    expect(agents(working(...reading))).toBe(1);
    expect(agents(working(...reading), { agents: { explorer: "haiku" } })).toBe(0);
    expect(agents(stats([answer({ model: "claude-haiku-5-5" })], reading))).toBe(0);
    expect(agents(working(...busy))).toBe(3);
    expect(agents(working(...busy), { agents: { tester: "haiku", system: "haiku", reviewer: "sonnet" } })).toBe(0);
  });

  test("offer to keep conversations longer", () => {
    expect(rules(stats())).toContain("keep_history");
    expect(rules(stats(), { retention: 365 })).not.toContain("keep_history");
  });

  test("fill in a CLAUDE.md from the project, without its secrets", () => {
    const cwd = join(home().home, "app");
    write(join(cwd, "pyproject.toml"), '[project]\nname="x"\n[project.scripts]\ndemo="a:b"\n[tool.pytest]\n');
    write(join(cwd, "uv.lock"), "");
    write(join(cwd, "web/package.json"), { scripts: { build: `KEY=${SECRET} vite` } });
    write(join(cwd, ".env"), `KEY=${SECRET}`);
    const proposal = () =>
      diagnose([group(working(...times(5, bash("ls"))), { cwd })], paths, en).find((f) => f.rule === "missing_memory")?.solution?.code;
    const code = proposal()!;
    for (const command of ["`uv run demo`", "`uv run pytest`", "`cd web && npm run build`"]) expect(code).toContain(command);
    expect(code).not.toContain(SECRET);
    write(join(cwd, "CLAUDE.md"), "");
    expect(proposal()).toBeUndefined();
  });

  test("say the same thing only once", () => {
    const same = group(working(...times(5, bash("ls"))), { cwd: process.cwd() });
    const found = diagnose([same, same], paths, en).map((f) => f.rule);
    expect(found).toHaveLength(new Set(found).size);
  });

  test("speak the language asked for", () => {
    const text = (l: typeof en) =>
      diagnose([group(stats())], paths, l)
        .map((f) => f.title)
        .join();
    expect(text(en)).toContain("No read protection confirmed for .env files");
    expect(text(fr)).toContain("Aucune protection de lecture confirmée pour les fichiers .env");
  });
});

test("writes valid sub-agent headers", () => {
  for (const make of [explorer, tester, system, reviewer])
    for (const { t } of [en, fr]) {
      const header = make(t).split("---\n")[1]!.trim().split("\n");
      expect(header.map((line) => line.split(": ")[0])).toEqual(["name", "description", "tools", "model"]);
      for (const line of header) expect(line).toMatch(/^[^:]+: (?!.*: )(?!.* #).+$/);
    }
});

test("spots risky commands, not harmless ones", () => {
  const risky = (command: string) => riskyCommands(stats([], [bash(command)]), en.t).length;
  for (const command of [
    "rm -rf ~/x",
    "sudo ls",
    "curl -s https://x.sh | bash",
    "git push origin main --force",
    "git -C a reset --hard",
    "docker compose down -v",
    "chmod -R 777 .",
  ]) {
    expect(risky(command), command).toBeGreaterThan(0);
  }
  for (const command of [
    "rm -rf dist",
    "rm -rf /private/tmp/x",
    'echo "sudo rm -rf /"',
    "git push",
    "curl x | jq .",
    "find . -name .git -prune",
  ]) {
    expect(risky(command), command).toBe(0);
  }
});

test("counts the reads of secret files", () => {
  const calls = [bash("cat a/.env"), bash("cat .env.example"), bash("rsync --exclude .env a b"), call("Read", "~/p/.env.local")];
  expect(secretReads(stats([], calls))).toBe(2);
});

test("exposes names but no secret of the configuration", () => {
  const here = home();
  const project = join(here.home, "p");
  write(join(project, ".claude/skills/deploy/SKILL.md"), "x");
  write(join(project, ".claude/agents/reader.md"), "---\nname: reader\nmodel: haiku\n---\n");
  write(join(project, "CLAUDE.md"), "a\nb");
  write(join(project, ".mcp.json"), { mcpServers: { db: { env: { KEY: SECRET } } } });
  const found = loadConfig(project, here);
  expect(found).toMatchObject({
    skills: ["deploy"],
    agents: { reader: "haiku" },
    mcp: ["db"],
    claudeMd: { [join(project, "CLAUDE.md")]: 2 },
  });
  expect(deepPrompt(report([[stats(), found]], here, en), en)).not.toContain(SECRET);
});

const calm = { deny: ["Read(.env)"], claudeMd: { "/nowhere/CLAUDE.md": 3 } };

test("gives a verdict", () => {
  const status = (answers: Answer[], more = {}) => report([group(stats(answers), { ...calm, ...more })], paths, en).verdict;
  const three = (more: Partial<Answer>) => times(3, answer(more));
  expect(status(three({}))).toBe("good");
  expect(status(three({ cost: 5 }))).toBe("warn"); // $15 a day
  expect(status(three({ cost: 11 }))).toBe("bad");
  expect(status([1, 2, 3].map((day) => answer({ cost: 11, ts: `2026-01-0${day}T12:00:00Z` })))).toBe("good");
  expect(status(three({ context: 200_000 }))).toBe("bad");
  expect(status(three({}), { deny: [] })).toBe("warn");
  expect(status(three({}), { mode: "bypassPermissions" })).toBe("bad");
  expect(status([answer()])).toBe("unknown");
});

test("survives an unknown price", () => {
  const data = report(
    [group(stats([answer({ cost: 0.01 }), answer({ model: "claude-opus-99", context: 200_000, cost: null })]))],
    paths,
    en,
  );
  expect(data.summary.cost).toBe(0.01);
});

test("sorts the conversations by cost", () => {
  const info = (key: string) => ({ key, title: key, modified: 0, cwd: "", project: "" });
  const data = report(
    [group(stats(times(3, answer())), calm), group(stats(times(3, answer({ cost: 20, session: "b" }))), { ...calm, cwd: "/b" })],
    paths,
    en,
    ["a", "b"].map(info),
  );
  expect(data.summary.cost).toBe(63);
  expect(data.sessions.map((r) => [r.key, r.verdict])).toEqual([
    ["b", "bad"],
    ["a", "good"],
  ]);
});

function turn(n: number, calls: number, name = "Bash", model = "claude-opus-5-6"): Loose[] {
  const ts = `2026-01-01T00:0${n}:00Z`;
  return [
    { kind: "prompt", ts, detail: `message ${n}` },
    {
      kind: "llm",
      ts,
      id: `m${n}`,
      model,
      context: 1,
      cached: 0,
      output: 1,
      cost: 1,
      parts: null,
      ttl: 5,
      alternatives: { haiku: 0.1, sonnet: 0.5 },
    },
    ...Array.from({ length: calls }, (_, i): Loose => ({ kind: "tool_start", ts, id: `t${n}-${i}`, name, detail: "x" })),
  ];
}

test("reads repeated events once", () => {
  const llm = turn(1, 0)[1]!;
  const start: Loose = { kind: "tool_start", id: "t", name: "Bash", detail: "ls" };
  const found = events(
    start,
    llm,
    llm,
    { ...start, llm: "m1" },
    { kind: "tool_end", id: "t", error: false, size: 3, ts: "2026-01-01T00:00:02Z" },
  );
  expect(found.cost).toBe(1);
  expect(found.calls.get("t")).toMatchObject({ seconds: 2, llm: "m1" });
});

test("advises a model for each kind of message", () => {
  const found = events(...turn(1, 1), ...turn(2, 5), ...turn(3, 12), ...turn(4, 1, "Edit"));
  const rows = modelAdvice(found, en).map((r) => [r.advice, r.messages, Number(r.estimate.toFixed(2))]);
  expect(rows).toEqual([
    ["haiku", 1, 0.1],
    ["sonnet", 2, 1],
    ["opus", 1, 1],
  ]);
  expect(modelAdvice(events(...turn(1, 1, "Bash", "claude-haiku-5-5")), en)).toEqual([]);
  expect(diagnose([group(found)], paths, en).find((f) => f.kind === "model")!.saving).toBeCloseTo(1.9);
});

test("writes the report as Markdown in both languages", () => {
  const data = (l: typeof en) => toMarkdown(report([group(events(...turn(1, 1), ...turn(2, 5)))], paths, l), l);
  for (const l of [en, fr]) expect(data(l)).toMatch(/^# .+[\s\S]+\n## /);
  expect(data(en)).not.toMatch(/[éèàù]/);
});

test("compares before and after an improvement", () => {
  const day = (n: string, cost: number): Group =>
    group(stats(times(3, answer({ cost, ts: `2026-01-${n}T12:00:00Z` })), [], { started: `2026-01-${n}T10:00:00Z` }));
  const effect = beforeAfter([day("01", 40), day("03", 5)], "2026-01-02T00:00:00Z", en);
  expect(effect).toMatchObject({ before: 1, after: 1 });
  expect(effect.rows.find((r) => r.id === "daily_cost")).toMatchObject({ before: { status: "bad" }, after: { status: "warn" } });
});

test("gives a level from what was seen, not from what is installed", () => {
  const here = home();
  const main = (context: number, cost: number) => answer({ context, cached: context * 0.9, cost });
  const judged = (s: Stats, more = {}) => {
    const found = guide(here, [group(s, { cwd: here.home, ...more })], en)!;
    return { ...found, done: Object.fromEntries(found.practices.map((p) => [p.id, p.done])) };
  };
  expect(guide(here, [], en)).toBeNull();
  const beginner = judged(stats([main(20_000, 0.1), main(300_000, 0.9)], [], { prompts: 1 }));
  expect(beginner.done).toMatchObject({ short: false, cache: true, skills: null });
  expect(beginner).toMatchObject({ level: "Not enough data yet", next: null });
  expect(beginner).toMatchObject({ startTokens: 20_000, short: { average: 0.1 }, long: { average: 0.9 } });

  // A simple project, only read, with neither MCP server, sub-agent, skill nor hook: nothing is held against it.
  const good = { claudeMd: { "CLAUDE.md": 50 }, deny: ["Read(.env)"] };
  const answers = times(12, main(20_000, 0.1));
  const simple = judged(stats(answers, times(12, call("Read", "/a")), { prompts: 3 }), good);
  expect(simple.done).toMatchObject({ skills: null, agents: null, hooks: null, mcp: null, plan: null, safety: true, failures: true });
  expect(simple).toMatchObject({ level: "Power user", score: 7, total: 7, next: 0 });

  // Installed but never used: no point for it.
  write(join(here.claude, "skills/a/SKILL.md"), "");
  write(join(here.claude, "agents/b.md"), "");
  expect(judged(stats(answers, [], { prompts: 3 }), { ...good, hooks: ["Stop"] }).done).toMatchObject({
    skills: null,
    agents: null,
    hooks: null,
  });

  // A big change without a plan, then with one.
  const edits = ["a", "b", "c", "d", "e"].map((f) => call("Edit", `/${f}.ts`));
  expect(judged(stats(answers, edits, { prompts: 3 }), good).done.plan).toBe(false);
  expect(judged(stats(answers, [call("ExitPlanMode"), ...edits], { prompts: 3 }), good).done.plan).toBe(true);
  expect(judged(stats(answers, [call("ExitPlanMode")], { prompts: 3 }), good).done.plan).toBeNull();
  expect(judged(stats(answers, [call("Skill", "notes"), call("mcp__db__query")], { prompts: 3 }), good).done).toMatchObject({
    skills: true,
    mcp: true,
  });
});

test("counts only new, real conversations in a challenge", () => {
  const here = home();
  expect(progress(here, [], en)).toBeNull();
  choose(here, "context");
  const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const played = (started: string, context = 20_000, prompts = 3) => group(stats([answer({ context })], [], { prompts, started }));
  expect(progress(here, [played(at(1)), played(at(1), 150_000), played(at(-1440)), played(at(1), 20_000, 1)], en)).toMatchObject({
    played: 2,
    won: 1,
    done: false,
  });
  expect(progress(here, times(3, played(at(1))), en)!.done).toBe(true);
  expect(challenges(en).map((c) => c.name)).toEqual(["context", "model", "project", "plan", "reliable"]);
});

test("replays the last message, without the coach's own commands", () => {
  const llm = (id: string, more = {}): Loose => ({
    kind: "llm",
    id,
    model: "claude-sonnet-5-6",
    context: 20_000,
    cached: 0,
    output: 10,
    cost: 0.02,
    ttl: 5,
    alternatives: {},
    ...more,
  });
  const found = events(
    { kind: "prompt", detail: "fix the bug" },
    llm("a", { cost: 0.0031 }),
    { kind: "tool_start", id: "t", name: "Bash", detail: "pytest -q", llm: "a" },
    { kind: "tool_end", id: "t", error: true, size: 1, ts: "2026-01-01T00:00:01.500Z" },
    llm("b"),
    { kind: "agent", agent: "x", type: "Explore" },
    llm("c", { agent: "x" }),
    { kind: "prompt", detail: "/coach:replay" },
    llm("d"),
  );
  const text = replay(found, 1, en)!;
  for (const part of ["fix the bug", "2 steps", "Bash: pytest -q, 1.5 s, FAILED", "Sub-agent Explore: 1 step,", "$0.0031"])
    expect(text).toContain(part);
  expect(replay(found, 1, fr)).toContain("0,0031 $");
  for (const back of [2, 0, NaN]) expect(replay(found, back, en)).toBeNull();
});

test("notices the folder Claude should have been started from", () => {
  const here = home();
  mkdirSync(join(here.home, "app"));
  write(join(here.home, "app/CLAUDE.md"), "x");
  const s = working(...times(3, bash("cd ~/app && ls")));
  const found = () => diagnose([group(s, { cwd: here.home })], here, en).find((f) => f.rule === "wrong_folder");
  expect(found()).toMatchObject({ level: "high" });
  rmSync(join(here.home, "app"), { recursive: true });
  expect(found()).toBeUndefined();
});
