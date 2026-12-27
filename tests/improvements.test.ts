import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Paths } from "../src/engine/files";
import * as io from "../src/engine/files";
import { walk } from "../src/engine/files";
import { Improvements, type Installable, merge, solutionId, unmerge } from "../src/engine/improvements";
import type { FixMode } from "../src/shared/types";
import { en, fakeClaude, home, write } from "./helpers";

let paths: Paths;
let tool: Improvements;
const read = (path: string) => readFileSync(path, "utf8");
const settings = () => join(paths.claude, "settings.json");
const DENY = JSON.stringify({ permissions: { deny: ["Read(~/**/.env)"] } });

const finding = (mode: FixMode | null, code: string, path: string | null = null, more: Partial<Installable> = {}): Installable => ({
  rule: "rule",
  action: "Act",
  kind: "setting",
  solution: { label: "", mode, code, path },
  ...more,
});

/** Writing this file fails, until the mocks are restored. */
function breakWrite(broken: string) {
  const original = io.writeFile;
  vi.spyOn(io, "writeFile").mockImplementation((path, ...rest) => {
    if (path === broken) throw Error("disk failure");
    original(path, ...rest);
  });
}
const journal = () => join(paths.data, "journal.json");

afterEach(() => void vi.restoreAllMocks());
beforeEach(() => {
  paths = home();
  // Stands for `claude mcp add|remove`.
  const claude = fakeClaude(
    paths.home,
    `
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
const file = ${JSON.stringify(paths.state)};
const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { mcpServers: {} };
const [, , , action, name] = process.argv;
if (action === "add") data.mcpServers[name] = {}; else delete data.mcpServers[name];
writeFileSync(file, JSON.stringify(data));`,
  );
  write(join(paths.home, "bundle/statusline.mjs"), "script v1");
  tool = new Improvements(paths, claude, join(paths.home, "bundle"));
});

test("creates a file, then removes it", async () => {
  const agent = finding("create", "---\nname: reader\n---\n", "~/.claude/agents/reader.md", { kind: "subagent" });
  const file = join(paths.claude, "agents/reader.md");
  const { id } = await tool.apply(agent, en);
  expect(read(file)).toBe(agent.solution!.code);
  expect(tool.list(en)).toMatchObject([{ status: "active", agent: "reader" }]);
  expect(tool.pending([agent as never], en)).toEqual([]);
  await expect(tool.apply(agent, en)).rejects.toThrow("already in place");
  writeFileSync(file, "mine");
  await expect(tool.undo(id, en)).rejects.toThrow("changed");
  expect(read(file)).toBe("mine");
  writeFileSync(file, agent.solution!.code);
  await tool.undo(id, en);
  expect(existsSync(file)).toBe(false);
  expect(tool.list(en)).toEqual([]);
  expect(tool.pending([agent as never], en)).toHaveLength(1);
});

test("never overwrites a file nor leaves the home folder", async () => {
  const file = write(join(paths.home, "CLAUDE.md"), "important");
  await expect(tool.apply(finding("create", "x", "~/CLAUDE.md"), en)).rejects.toThrow("already exists");
  expect(read(file)).toBe("important");
  for (const path of ["/etc/tracecoach-test", "~/../elsewhere"])
    await expect(tool.apply(finding("create", "x", path), en)).rejects.toThrow("outside");
  await expect(tool.apply(finding(null, "/clear"), en)).rejects.toThrow("habit");
  expect(tool.list(en)).toEqual([]);
});

test("adds a file to a project outside the home folder, once Claude was used there", async () => {
  const project = home().home; // another folder, next to this home
  const file = finding("create", "x", join(project, "CLAUDE.md"));
  await expect(tool.apply(file, en)).rejects.toThrow("outside");
  write(join(paths.projects, "p/s.jsonl"), `${JSON.stringify({ type: "user", cwd: project })}\n`);
  await tool.apply(file, en);
  expect(read(join(project, "CLAUDE.md"))).toBe("x");
});

test("keeps the other settings, and what changed since", async () => {
  write(settings(), { theme: "dark", permissions: { deny: ["Bash(x)"] } });
  // Both at once: they must not erase each other.
  const [first, second] = await Promise.all([
    tool.apply(finding("merge", DENY, "~/.claude/settings.json", { rule: "deny" }), en),
    tool.apply(finding("merge", '{"model":"sonnet"}', "~/.claude/settings.json", { rule: "model" }), en),
  ]);
  const data = JSON.parse(read(settings()));
  expect(data).toEqual({ theme: "dark", permissions: { deny: ["Bash(x)", "Read(~/**/.env)"] }, model: "sonnet" });
  write(settings(), { ...data, theme: "light" });
  await tool.undo(first.id, en);
  await tool.undo(second.id, en);
  expect(JSON.parse(read(settings()))).toEqual({ theme: "light", permissions: { deny: ["Bash(x)"] } });
});

test("leaves unreadable settings alone", async () => {
  write(settings(), "{ // comment");
  await expect(tool.apply(finding("merge", DENY, "~/.claude/settings.json"), en)).rejects.toThrow("unreadable");
  expect(read(settings())).toBe("{ // comment");
});

test("changes nothing when the journal cannot be written", async () => {
  breakWrite(journal());
  const file = join(paths.claude, "agents/new.md");
  const solution = { label: "", code: "text", path: "~/.claude/agents/new.md", mode: "create" as const };
  const finding = { rule: "r", action: "a", kind: "subagent" as const, solution };
  await expect(tool.apply(finding, en)).rejects.toThrow("disk failure");
  expect(existsSync(file)).toBe(false);
});

test("takes everything back when a later step fails", async () => {
  const paths = home();
  const agent = join(paths.claude, "agents/new.md");
  mkdirSync(join(paths.claude, "CLAUDE.md"), { recursive: true }); // the line of memory cannot be added
  const also = { rule: "m", action: "b", path: "~/.claude/CLAUDE.md", code: "- line" };
  const solution = { label: "", code: "text", path: "~/.claude/agents/new.md", mode: "create" as const, also };
  const improvements = new Improvements(paths, "claude");
  await expect(improvements.apply({ rule: "r", action: "a", kind: "subagent", solution }, en)).rejects.toThrow();
  expect(existsSync(agent)).toBe(false);

  // The script and the settings are written, then the journal cannot be.
  const bundle = join(paths.home, "bundle");
  write(join(bundle, "statusline.mjs"), "new");
  const copy = write(join(paths.data, "statusline.mjs"), "old");
  const settings = write(join(paths.claude, "settings.json"), { model: "opus" });
  breakWrite(join(paths.data, "journal.json"));
  const merge = { label: "", code: '{"a":1}', path: "~/.claude/settings.json", mode: "merge" as const, script: "statusline.mjs" };
  await expect(
    new Improvements(paths, "claude", bundle).apply({ rule: "s", action: "a", kind: "setting", solution: merge }, en),
  ).rejects.toThrow("disk failure");
  expect(readFileSync(copy, "utf8")).toBe("old");
  expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual({ model: "opus" });
});

test.skipIf(process.platform === "win32")("walks through a folder that links to itself once", () => {
  const { home: folder } = home();
  write(join(folder, "a/one.md"), "");
  symlinkSync(folder, join(folder, "a/loop"));
  expect(walk(folder)).toEqual([join(folder, "a/one.md")]);
});

test("adds a line, then removes only that line", async () => {
  const line = finding("append", "No sleep.", "~/.claude/CLAUDE.md");
  const file = join(paths.claude, "CLAUDE.md");
  await tool.undo((await tool.apply(line, en)).id, en);
  expect(existsSync(file)).toBe(false);
  writeFileSync(file, "Rule");
  const { id } = await tool.apply(line, en);
  expect(read(file)).toBe("Rule\nNo sleep.\n");
  await tool.undo(id, en);
  expect(read(file)).toBe("Rule\n");
});

test("adds and removes an MCP server", async () => {
  const { id } = await tool.apply(finding("mcp", "claude mcp add playwright --scope user -- npx x", null, { kind: "mcp" }), en);
  expect(tool.list(en)).toMatchObject([{ status: "active" }]);
  await tool.undo(id, en);
  expect(JSON.parse(read(paths.state)).mcpServers).toEqual({});
});

test("installs the status line script, updates it and removes it", async () => {
  const copy = join(paths.data, "statusline.mjs");
  const line = finding("merge", '{"statusLine":{"type":"command"}}', "~/.claude/settings.json");
  line.solution!.script = "statusline.mjs";
  const { id } = await tool.apply(line, en);
  expect(read(copy)).toBe("script v1");
  write(join(paths.home, "bundle/statusline.mjs"), "script v2");
  tool.refresh(en);
  expect(read(copy)).toBe("script v2");
  await tool.undo(id, en);
  expect(existsSync(copy)).toBe(false);
  expect(JSON.parse(read(settings()))).toEqual({});
});

test("removes the script even when the settings are gone", async () => {
  const paths = home();
  const bundle = join(paths.home, "bundle");
  write(join(bundle, "statusline.mjs"), "x");
  const solution = { label: "", code: '{"a":1}', path: "~/.claude/settings.json", mode: "merge" as const, script: "statusline.mjs" };
  const improvements = new Improvements(paths, "claude", bundle);
  const { id } = await improvements.apply({ rule: "s", action: "a", kind: "setting", solution }, en);
  rmSync(join(paths.claude, "settings.json"));
  await improvements.undo(id, en);
  expect(existsSync(join(paths.data, "statusline.mjs"))).toBe(false);
});

test("identifies a proposal by its content", () => {
  expect(solutionId(finding("create", "a", "p"))).not.toBe(solutionId(finding("create", "b", "p")));
});

test("merges and unmerges settings", () => {
  const before = { a: 1, l: ["x"] };
  const patch = { a: 2, l: ["x", "y"], n: { m: ["z"] } };
  expect(unmerge(merge(before, patch), patch, before)).toEqual(before);
  const hooks = { hooks: { Stop: [{ hooks: [1] }] } };
  const more = { hooks: { Notification: [{ matcher: "", hooks: [2] }] } };
  const merged = merge(hooks, more);
  expect(Object.keys(merged.hooks)).toEqual(["Stop", "Notification"]);
  expect(merge(merged, more)).toEqual(merged);
  expect(unmerge(merged, more, { hooks: {} })).toEqual(hooks);
});

test.each(["memory", "journal"])("an undo that fails on the %s changes nothing, and can be tried again", async (step) => {
  const [agent, memory] = [join(paths.claude, "agents/reader.md"), write(join(paths.claude, "CLAUDE.md"), "Rule\n")];
  const helper = finding("create", "text", "~/.claude/agents/reader.md", { kind: "subagent" });
  helper.solution!.also = { rule: "m", action: "b", path: "~/.claude/CLAUDE.md", code: "- line" };
  const { id } = await tool.apply(helper, en);
  const files = [agent, memory, journal()];
  chmodSync(agent, 0o640);
  const state = () => files.map((file) => [read(file), statSync(file).mode]);
  const before = state();
  breakWrite(step === "memory" ? memory : journal());
  await expect(tool.undo(id, en)).rejects.toThrow("disk failure");
  expect(state()).toEqual(before);
  expect(tool.list(en).map((i) => i.status)).toEqual(["active", "active"]);
  vi.restoreAllMocks();
  await tool.undo(id, en);
  expect(existsSync(agent)).toBe(false);
  expect(read(memory)).toBe("Rule\n");
  expect(tool.list(en)).toEqual([]);
});

test("an undo that fails puts back the settings and their script", async () => {
  const line = finding("merge", '{"statusLine":{"type":"command"}}', "~/.claude/settings.json");
  line.solution!.script = "statusline.mjs";
  const { id } = await tool.apply(line, en);
  const before = read(settings());
  breakWrite(journal());
  await expect(tool.undo(id, en)).rejects.toThrow("disk failure");
  expect(read(settings())).toBe(before);
  expect(read(join(paths.data, "statusline.mjs"))).toBe("script v1");
});

test("an undo that fails adds the MCP server again", async () => {
  const { id } = await tool.apply(finding("mcp", "claude mcp add playwright --scope user -- npx x", null, { kind: "mcp" }), en);
  breakWrite(journal());
  await expect(tool.undo(id, en)).rejects.toThrow("disk failure");
  expect(tool.list(en)).toMatchObject([{ status: "active" }]);
  vi.restoreAllMocks();
  await tool.undo(id, en);
  expect(JSON.parse(read(paths.state)).mcpServers).toEqual({});
});

test("puts back a setting of another type, unless the user completed it", async () => {
  const line = finding("merge", '{"statusLine":{"type":"command"}}', "~/.claude/settings.json");
  write(settings(), { statusLine: null });
  await tool.undo((await tool.apply(line, en)).id, en);
  expect(JSON.parse(read(settings()))).toEqual({ statusLine: null });
  const { id } = await tool.apply(line, en);
  const mine = { statusLine: { type: "command", color: "red" } };
  write(settings(), mine);
  await expect(tool.undo(id, en)).rejects.toThrow('changed "statusLine"');
  expect(JSON.parse(read(settings()))).toEqual(mine);
  expect(tool.list(en)).toHaveLength(1);
});

test.skipIf(process.platform === "win32" || process.getuid?.() === 0)("changes nothing when a file cannot be read", async () => {
  const memory = write(join(paths.claude, "CLAUDE.md"), "Rule\n");
  const line = finding("append", "No sleep.", "~/.claude/CLAUDE.md");
  chmodSync(memory, 0o000);
  await expect(tool.apply(line, en)).rejects.toThrow("EACCES");
  chmodSync(memory, 0o600);
  expect(read(memory)).toBe("Rule\n");
  const { id } = await tool.apply(line, en);

  chmodSync(memory, 0o000);
  await expect(tool.undo(id, en)).rejects.toThrow("unreadable");
  chmodSync(memory, 0o600);
  expect(tool.list(en)).toMatchObject([{ status: "active" }]);

  const known = read(journal());
  chmodSync(journal(), 0o000);
  await expect(tool.apply(finding("create", "x", "~/.claude/new.md"), en)).rejects.toThrow("Unreadable journal");
  chmodSync(journal(), 0o600);
  expect(read(journal())).toBe(known);
});
