import { join } from "node:path";
import { expect, test } from "vitest";
import { loadConfig } from "../src/engine/config";
import { envCoverage } from "../src/engine/permissions";
import { diagnose } from "../src/engine/rules/index";
import { en, fr, group, home, stats, write } from "./helpers";

const CWD = "/home/me/app";
const of = (deny: string[], root = CWD, cwd = CWD) => envCoverage([{ deny, root }], cwd, "/home/me");

test.each([
  ["Read", "full"],
  ["Read(.env)", "full"],
  ["Read(**/.env)", "full"],
  ["Read(.env*)", "full"],
  ["Read(*)", "full"],
  ["Read(**)", "full"],
  ["Read(~/**/.env)", "full"],
  ["Read(//**/.env)", "full"],
  ["Read(/**/.env)", "full"],
  ["Read(~/app/**)", "full"],
  ["Read(./.env)", "partial"],
  ["Read(/.env)", "partial"],
  ["Read(config/prod/.env)", "partial"],
  ["Read(packages/**/.env)", "partial"],
  ["Edit(.env)", "unconfirmed"],
  ["Write(.env)", "unconfirmed"],
  ["Grep(.env)", "unconfirmed"],
  ["Bash(cat .env)", "unconfirmed"],
  ["Read(.env.example)", "unconfirmed"],
  ["Read(my.env)", "unconfirmed"],
  ["Read(/home/me/app/.env)", "unconfirmed"], // a single "/" starts from the project
  ["Read(~/other/**/.env)", "unconfirmed"],
  ["Read(//home/me/other/.env)", "unconfirmed"],
])("%s protects: %s", (rule, coverage) => expect(of([rule])).toBe(coverage));

test("a pattern in the user settings does not reach the projects when it starts with a single /", () => {
  expect(of(["Read(/**/.env)"], "/home/me/.claude")).toBe("unconfirmed");
  expect(of(["Read(.env)"], "/home/me/.claude")).toBe("full");
});

test("a later exception gives back what the same file refused, and only that", () => {
  expect(of(["Read(.env)", "Read(!.env)"])).toBe("unconfirmed");
  expect(of(["Read(!.env)", "Read(.env)"])).toBe("full");
  expect(of(["Read(*.env)", "Read(!sample.env)"])).toBe("full");
  expect(of(["Read(~/**/.env)", "Read(!.env)"])).toBe("full");
  const two = [["Read(.env)"], ["Read(!.env)"]].map((deny) => ({ deny, root: CWD }));
  expect(envCoverage(two, CWD, "/home/me")).toBe("full");
});

test("reads Windows paths", () => {
  expect(envCoverage([{ deny: ["Read(//c/**/.env)"], root: "C:\\app" }], "C:\\app", "C:\\Users\\me")).toBe("full");
  expect(envCoverage([{ deny: ["Read(~/**/.env)"], root: "C:\\app" }], "C:\\app", "C:\\Users\\me")).toBe("unconfirmed");
});

test("a refusal in one project says nothing of another", () => {
  const paths = home();
  const [a, b] = [join(paths.home, "a"), join(paths.home, "b")];
  write(join(a, ".claude/settings.json"), { permissions: { deny: ["Read(.env)"] } });
  write(join(b, ".env"), "KEY=hidden-value");
  const find = (l = en) =>
    diagnose(
      [a, b].map((cwd) => [stats(), loadConfig(cwd, paths)]),
      paths,
      l,
    ).find((f) => f.rule === "unprotected_secrets");
  expect(find()!.evidence).toBe("No refusal found that covers every .env of: ~/b.");
  expect(find(fr)!.evidence).toContain("~/b.");
  expect(JSON.stringify(find())).not.toContain("hidden-value");
  write(join(b, ".claude/settings.json"), { permissions: { deny: ["Read(./.env)"] } });
  expect(find()!.evidence).toContain("~/b (in part)");
  write(join(paths.claude, "settings.json"), { permissions: { deny: ["Read(~/**/.env)"] } });
  expect(find()).toBeUndefined();
});

test("offers a refusal that reaches a project outside the home folder", () => {
  const paths = home();
  const code = (cwd: string) =>
    diagnose([group(stats(), { cwd })], paths, en).find((f) => f.rule === "unprotected_secrets")!.solution!.code;
  expect(code(join(paths.home, "a"))).toContain("Read(~/**/.env)");
  const [rule] = JSON.parse(code("/srv/app")).permissions.deny;
  expect(envCoverage([{ deny: [rule], root: paths.claude }], "/srv/app", paths.home)).toBe("full");
});
