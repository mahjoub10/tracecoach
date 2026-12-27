import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { commands } from "../src/commands";
import type { Paths } from "../src/engine/files";
import { isLasting } from "../src/engine/remember";
import { memoryReminder } from "../src/engine/reminder";
import { en, home, lines, write } from "./helpers";

let paths: Paths;
let project: string;
const run = (name: string, words: string[] = [], folder = project) =>
  commands({ paths, l: en, claude: "none", session: "", words, folder })[name]!();
const idOf = (text: string | Promise<string>) => /- (\w{16}) \|/.exec(String(text))![1]!;
const global = () => join(paths.claude, "CLAUDE.md");

beforeEach(() => {
  paths = home();
  project = join(paths.home, "shop");
  mkdirSync(join(project, ".git"), { recursive: true });
  mkdirSync(join(project, "api"));
});

test("writes nothing before the user accepts, then can be undone", async () => {
  const id = idOf(run("remember", ["global", "Answer", "in", "French"]));
  expect(existsSync(global())).toBe(false);
  expect(await run("fix")).toContain("Answer in French");
  expect(await run("accept", [id])).toBe("Installed: Remember for all your projects (~/.claude/CLAUDE.md)");
  expect(readFileSync(global(), "utf8")).toBe("- Answer in French\n");
  expect(run("remember")).toBe("Nothing waiting.");
  await run("undo", [id]);
  expect(existsSync(global())).toBe(false);
});

test("completes the CLAUDE.md of the project, from any of its folders", async () => {
  const file = write(join(project, "CLAUDE.md"), "# Shop\n");
  await run("accept", [idOf(run("remember", ["project", "Run make test"], join(project, "api")))]);
  expect(readFileSync(file, "utf8")).toBe("# Shop\n- Run make test\n");
  expect(() => run("remember", ["project", "Run make test"])).toThrow("Already in ~/shop/CLAUDE.md");
});

test("changes the scope, or forgets", () => {
  const first = idOf(run("remember", ["project", "Use pnpm"]));
  const second = String(run("remember", ["global", "Use pnpm"]));
  expect(second.match(/Use pnpm/g)).toHaveLength(1);
  expect(idOf(second)).not.toBe(first);
  expect(run("forget", [idOf(second)])).toBe("Suggestion removed.");
  expect(run("remember")).toBe("Nothing waiting.");
});

test("keeps the same sentence for two projects, until it becomes global", () => {
  mkdirSync(join(paths.home, "blog/.git"), { recursive: true });
  run("remember", ["project", "Use pnpm"]);
  run("remember", ["project", "Use pnpm"], join(paths.home, "blog"));
  const ids = [...String(run("remember")).matchAll(/- (\w{16}) \|/g)].map((m) => m[1]!);
  expect(new Set(ids).size).toBe(2);
  run("forget", [ids[1]!]);
  expect(idOf(run("remember"))).toBe(ids[0]);
  run("remember", ["project", "Use pnpm"], join(paths.home, "blog"));
  expect(String(run("remember", ["global", "Use pnpm"])).match(/Use pnpm/g)).toHaveLength(1);
});

test("refuses secrets, long texts, unknown scopes and folders that are not a project", () => {
  expect(() => run("remember", ["global", "The password=hunter22"])).toThrow("secret");
  expect(() => run("remember", ["global", "x".repeat(301)])).toThrow("Too long");
  expect(() => run("remember", ["team", "Hello"])).toThrow("Unknown scope");
  expect(() => run("remember", ["global"])).toThrow("Write the sentence");
  expect(() => run("remember", ["project", "Hello"], paths.home)).toThrow("not a project");
  expect(() => run("remember", ["project", "Hello"], join(paths.home, "none"))).toThrow("not found");
});

test("keeps one line, whatever the text holds", () => {
  expect(run("remember", ["global", "# Title\n\n- second"])).toContain("| Title - second");
});

test("recognises lasting instructions only", () => {
  for (const yes of [
    "à partir de maintenant réponds en français",
    "Utilise toujours pnpm",
    "ok, ne fais plus jamais de commit",
    "From now on use tabs",
    "Always run the tests",
  ])
    expect(isLasting(yes), yes).toBe(true);
  for (const no of ["ça marche toujours pas", "je n'ai jamais vu ça", "it never works", "corrige le bug", "is it always slow?"])
    expect(isLasting(no), no).toBe(false);
});

test("reminds once, and not when Claude has already suggested it", () => {
  const user = { type: "user", uuid: "u1", message: { content: "From now on use tabs" } };
  const path = write(join(paths.projects, "p/s.jsonl"), lines(user));
  const event = { transcript_path: path, session_id: "s" };
  const memory = join(paths.data, "reminders");
  expect(memoryReminder(event, memory, en)).toContain("/coach:remember");
  expect(memoryReminder(event, memory, en)).toBeNull();
  const call = { type: "tool_use", name: "Bash", input: { command: "node coach.mjs remember global 'Use tabs'" } };
  write(path, lines({ ...user, uuid: "u2" }, { type: "assistant", message: { content: [call] } }));
  expect(memoryReminder(event, memory, en)).toBeNull();
});
