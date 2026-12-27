import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadConfig } from "../src/engine/config";
import { Improvements } from "../src/engine/improvements";
import { diagnose, identity } from "../src/engine/rules/index";
import type { Stats } from "../src/engine/stats";
import { en, events, fr, home, type Loose, stats, write } from "./helpers";

const skill = (description: string, body = "Do it.", more = "") => `---\ndescription: ${description}\n${more}---\n${body}\n`;
const GOOD = "Turns meeting notes into a short summary. Use it when the user gives raw notes.";

function place() {
  const paths = home();
  const cwd = join(paths.home, "app");
  const find = (s: Stats = stats()) => diagnose([[s, loadConfig(cwd, paths)]], paths, en);
  return { paths, cwd, find, rule: (id: string, s?: Stats) => find(s).find((f) => f.rule === id) };
}
/** Messages of one conversation, each with its calls. */
const talk = (...turns: [string, ...[string, string][]][]) =>
  events(
    ...turns.flatMap(([detail, ...calls], i): Loose[] => [
      { kind: "prompt", detail },
      ...calls.map(([name, what], j) => ({ kind: "tool_start" as const, id: `${i}-${j}`, name, detail: what })),
    ]),
  );

test("spots each kind of bad skill, leaves the good ones, and hides them in one click", async () => {
  const { paths, cwd, rule } = place();
  const add = (name: string, text: string) => write(join(cwd, ".claude/skills", name, "SKILL.md"), text);
  add("notes", skill(GOOD));
  add("release", skill("Cuts a new release of the project and publishes it.", "x", "disable-model-invocation: true\n"));
  expect(rule("heavy_project_skills")).toBeUndefined();
  add("audit", skill("Checks the whole project against the rules of the team.", "- check\n".repeat(600)));
  add("deploy", skill("Puts the current version of the site online."));
  add("helper", skill("Helps."));
  add("notes-2", skill(`${GOOD} Please.`));
  add("wordy", skill(`Formats tables. ${"Use it for a table of any kind. ".repeat(60)}`));
  const found = rule("heavy_project_skills")!;
  expect(found.level).toBe("tip");
  for (const text of [
    "audit : 604 lines",
    "deploy : sensitive",
    "helper : name or",
    "notes-2 : does the same as notes",
    "wordy : description of",
  ])
    expect(found.evidence).toContain(text);
  expect(found.evidence).not.toMatch(/release|notes :/);
  const used = talk(["go", ["Skill", "audit"]]);
  expect(rule("heavy_project_skills", used)!.level).toBe("high");

  const improvements = new Improvements(paths, "claude");
  const applied = await improvements.apply(found, en);
  const settings = join(cwd, ".claude/settings.local.json");
  expect(JSON.parse(readFileSync(settings, "utf8")).skillOverrides).toMatchObject({ audit: "user-invocable-only", wordy: "name-only" });
  expect(rule("heavy_project_skills")).toBeUndefined();
  await improvements.undo(applied.id, en);
  expect(rule("heavy_project_skills")).toBeDefined();
});

test("spots instructions that are too heavy, noisy or lost", () => {
  const { paths, cwd, rule } = place();
  const memory = join(cwd, "CLAUDE.md");
  write(memory, "Run `npm test`. See @docs/style.md\n");
  write(join(cwd, "docs/style.md"), "x");
  for (const id of ["long_memory", "noisy_memory", "long_notes"]) expect(rule(id)).toBeUndefined();
  write(memory, `${"x".repeat(300)}\n`.repeat(100));
  expect(rule("long_memory")!.evidence).toContain("100 lines");
  write(memory, `@docs/gone.md\n${"NEVER do it.\n".repeat(9)}\`\`\`\n${"├── a\n".repeat(6)}\`\`\``);
  expect(rule("noisy_memory")!.evidence).toMatch(/@docs\/gone\.md.*9 words in capitals.*tree/);
  write(join(cwd, ".claude/rules/all.md"), "line\n".repeat(201));
  write(join(cwd, ".claude/rules/api.md"), `---\npaths:\n  - "src/**"\n---\n${"line\n".repeat(201)}`);
  expect(rule("long_memory")!.evidence).toMatch(/^[^,]*all\.md[^,]*, [^,]*$/);
  write(join(paths.projects, cwd.replace(/[^A-Za-z0-9]/g, "-"), "memory/MEMORY.md"), "- note\n".repeat(201));
  expect(rule("long_notes")).toBeDefined();
});

test("spots wordy sub-agents, broken hooks, broad permissions and written keys", () => {
  const { paths, cwd, rule } = place();
  const ids = ["heavy_agents", "broken_hooks", "broad_permissions", "written_secrets"];
  const hook = (command: string) => ({ hooks: { Stop: [{ hooks: [{ type: "command", command }] }] } });
  write(join(paths.claude, "hooks/ok.sh"), "");
  write(join(paths.claude, "settings.json"), {
    ...hook("~/.claude/hooks/ok.sh"),
    permissions: { allow: ["Bash(npm test)", "Bash(git *)"] },
  });
  write(join(cwd, "CLAUDE.md"), "Never print the token: ask for it.");
  for (const id of ids) expect(rule(id)).toBeUndefined();
  write(join(cwd, ".claude/agents/big.md"), `---\nname: big\ndescription: ${"word ".repeat(400)}\n---\n`);
  write(join(cwd, ".claude/settings.json"), { ...hook('"$CLAUDE_PROJECT_DIR"/gone.sh'), permissions: { allow: ["Bash(*)"] } });
  const key = `sk-ant-${"a1".repeat(20)}`;
  write(join(cwd, "CLAUDE.md"), `key ${key}`);
  for (const id of ids) expect(rule(id)).toBeDefined();
  expect(rule("broken_hooks")!.evidence).toBe("~/app/gone.sh");
  expect(JSON.stringify(rule("written_secrets"))).not.toContain(key);
});

test("spots bad habits in a conversation, not normal work", () => {
  const { rule } = place();
  const read: [string, string] = ["Read", "/a.ts"];
  expect(rule("repeated_reads", talk(["go", read, read, read, read]))!.evidence).toContain("/a.ts ×4");
  expect(rule("repeated_reads", talk(["go", read, read, ["Edit", "/a.ts"], read, read]))).toBeUndefined();
  expect(rule("corrections", talk(["fix it"], ["no, the other one"], ["still not good"], ["it doesn't work"]))).toBeDefined();
  expect(rule("corrections", talk(["fix it"], ["no, the other one"], ["thanks, now the menu"], ["it doesn't work"]))).toBeUndefined();
  const edits = ["/a.ts", "/b.ts", "/c.ts"].map((f): [string, string] => ["Edit", f]);
  expect(rule("no_check", talk(["go", ...edits]))).toBeDefined();
  expect(rule("no_check", talk(["go", ...edits, ["Bash", "npm test"]]))).toBeUndefined();
  expect(rule("no_check", talk(["go", ["Bash", "npm test"], ...edits]))).toMatchObject({ level: "tip" });
  expect(rule("no_check", talk(["go", ...edits, ["Bash", "echo test"]]))).toBeDefined();
  expect(rule("no_check", talk(["go", edits[0]!]))).toMatchObject({ level: "info" }); // small change: a reminder
  expect(rule("no_check", talk(["go", read]))).toBeUndefined();
  const llm = (id: string, model: string) => ({
    kind: "llm" as const,
    id,
    model,
    context: 60_000,
    cached: 0,
    output: 1,
    cost: 1,
    alternatives: {},
  });
  expect(rule("model_switches", events(llm("1", "opus"), llm("2", "sonnet"), llm("3", "opus")))).toBeDefined();
  expect(rule("model_switches", events(llm("1", "opus"), llm("2", "opus"), llm("3", "opus")))).toBeUndefined();
});

test("shortens a wordy sub-agent in one click, and gives the file back", async () => {
  const { paths, rule } = place();
  const file = join(paths.claude, "agents/wordy.md");
  const more = "It knows every convention of the team: names, dates. ";
  const text = `---\nname: wordy\ndescription: Reads the logs. ${more.repeat(40)}Use it when a build fails.\ntools: Read\n---\nAnswer briefly.\n`;
  write(file, text);
  const improvements = new Improvements(paths, "claude");
  const applied = await improvements.apply(rule("heavy_agents")!, en);
  const now = readFileSync(file, "utf8");
  expect(now).toContain('name: wordy\ndescription: "Reads the logs. Use it when a build fails."\ntools: Read\n---\nAnswer briefly.\n');
  expect(now.split(more.trim())).toHaveLength(2); // kept once, in the body
  expect(rule("heavy_agents")).toBeUndefined();
  await improvements.undo(applied.id, en);
  expect(readFileSync(file, "utf8")).toBe(text);

  write(file, `---\nname: wordy\ndescription: "Reads \\"raw\\" logs. ${more.repeat(40)}"\n---\nAnswer.\n`);
  expect(rule("heavy_agents")!.solution!.code).toContain('description: "Reads \\"raw\\" logs. It knows');

  // Written on several lines: explained, not touched.
  write(file, `---\nname: wordy\ndescription: >\n  ${more.repeat(40)}\n---\nAnswer.\n`);
  expect(rule("heavy_agents")?.solution ?? null).toBeNull();
});

test("keeps the same advice for two projects, and says once what comes from the user's own folder", () => {
  const { paths } = place();
  const folders = ["a", "b"].map((name) => join(paths.home, name));
  for (const cwd of folders) write(join(cwd, ".claude/skills/helper/SKILL.md"), skill("Helps."));
  const find = (l = en) =>
    diagnose(
      folders.map((cwd) => [stats(), loadConfig(cwd, paths)]),
      paths,
      l,
    );
  for (const l of [en, fr]) {
    const same = find(l).filter((f) => f.rule === "heavy_project_skills");
    expect(same.map((f) => f.evidence)).toEqual([same[0]!.evidence, same[0]!.evidence]);
    expect(same.map((f) => f.solution!.path)).toEqual(["~/a/.claude/settings.local.json", "~/b/.claude/settings.local.json"]);
  }
  expect(find().map(identity)).toEqual(find(fr).map(identity));
  write(join(paths.claude, "settings.json"), { permissions: { allow: ["Bash(*)"] } });
  expect(find().filter((f) => f.rule === "broad_permissions")).toHaveLength(1);
});
