import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { commands } from "../src/commands";
import { adviceLines } from "../src/commands/review";
import type { Paths } from "../src/engine/files";
import type { PlannedFinding } from "../src/shared/types";
import { en, fr, home, lines, write } from "./helpers";

const run = (paths: Paths, name: string, words: string[] = [], l = en) =>
  commands({ paths, l, claude: join(paths.home, "no-claude"), session: "now", words, folder: paths.home })[name]!();

/** A conversation of three heavy answers, and the current one. */
function used(): Paths {
  const paths = home();
  const timestamp = new Date(Date.now() - 60_000).toISOString();
  const answers = Array.from({ length: 3 }, (_, i) => ({
    type: "assistant",
    timestamp,
    message: {
      id: `m${i}`,
      model: "claude-opus-5-6",
      usage: { input_tokens: 200_000 },
      content: [{ type: "tool_use", id: `t${i}`, name: "Bash", input: { command: "npm test" } }],
    },
  }));
  write(
    join(paths.projects, "p/old.jsonl"),
    lines({ type: "user", cwd: paths.home, timestamp, message: { content: "Fix the login page" } }, ...answers),
  );
  write(join(paths.projects, "p/now.jsonl"), lines({ type: "user", cwd: paths.home, timestamp, message: { content: "find login" } }));
  return paths;
}

test("answers calmly when there is nothing yet", async () => {
  const paths = home();
  expect(await run(paths, "review")).toBe("No conversation to analyse yet.");
  expect(await run(paths, "replay")).toBe("No message to replay in this conversation.");
  expect(await run(paths, "limits")).toContain("$0.00");
  expect(await run(paths, "find", ["x"])).toBe('Nothing found for "x".');
});

test("reviews and splits the usage", async () => {
  const paths = used();
  expect(await run(paths, "review")).toMatch(/^Level: .+\nSpending: \$2\.40[\s\S]+First advice: /);
  expect(await run(paths, "review", [], fr)).toMatch(/^Niveau : /);
  expect(await run(paths, "limits", ["day"])).toContain("Fix the login page");
});

test("finds other conversations, not the current one", async () => {
  const text = await run(used(), "find", ["login"]);
  expect(text).toContain("claude --resume old");
  expect(text).not.toContain("--resume now");
});

test("installs a fix only with its identifier, then undoes it", async () => {
  const paths = used();
  const file = join(paths.claude, "settings.json");
  const id = /Forbid reading \.env files \(identifier (\w+)\)/.exec(await run(paths, "fix"))![1]!;
  await expect(async () => run(paths, "accept", ["wrong"])).rejects.toThrow("changed");
  expect(existsSync(file)).toBe(false);
  expect(await run(paths, "accept", [id])).toBe("Installed: Forbid reading .env files");
  expect(await run(paths, "fix")).toContain(`Already installed: Forbid reading .env files (${id})`);
  expect(await run(paths, "undo", [id])).toBe("Undone.");
  await expect(async () => run(paths, "undo", [id])).rejects.toThrow("Unknown improvement");
});

test("follows a challenge and changes the settings", async () => {
  const paths = home();
  expect(await run(paths, "challenge", ["plan"])).toContain("Make a plan before coding, 0/3");
  await expect(async () => run(paths, "challenge", ["other"])).rejects.toThrow("Unknown challenge");
  expect(await run(paths, "settings", ["budget", "2,5"])).toContain("budget : 2.5 $");
  expect(await run(paths, "settings", ["lang", "en"])).toContain("lang: en");
  await expect(async () => run(paths, "settings", ["other", "1"])).rejects.toThrow("Unknown setting");
});

test("says that the first advice can be installed only when that one can", () => {
  const advice = (id: string | null) => ({ id, action: "a", title: "b", evidence: "c", advice: "d" }) as PlannedFinding;
  const [habit, fix] = [advice(null), advice("x")];
  expect(adviceLines([], en)).toEqual([]);
  expect(adviceLines([habit, fix], en).slice(3)).toEqual(["Can be installed with /coach:fix: no", "Other advice that can be installed: 1"]);
  expect(adviceLines([fix, habit], en).slice(3)).toEqual(["Can be installed with /coach:fix: yes"]);
  expect(adviceLines([habit, fix], fr).slice(3)).toEqual(["Installable avec /coach:fix : non", "Autres conseils installables : 1"]);
});
