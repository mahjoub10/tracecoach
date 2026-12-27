/** Was the code checked after it was last changed? Only says what the conversations show. */
import type { Json } from "./files.ts";
import { wordsOf } from "./shell.ts";
import type { Call, Stats } from "./stats.ts";

type Kind = "test" | "lint" | "types" | "build" | "all";
/** `unknown`: still running, stopped, refused, or hidden by what follows it on the same line. */
export type Proof = "none" | "unknown" | "failed" | "passed";
/** Scripts of package.json. */
export type Scripts = Record<string, string>;

const CODE = /\.(tsx?|jsx?|mjs|py|java|kt|go|rs|rb|php|cs|swift|scala|c|cpp|vue|svelte)$/;
export const isCodeChange = (c: Call): boolean => (c.name === "Edit" || c.name === "Write") && !c.error && CODE.test(c.detail);

const list = (text: string) => text.split(" ");
const PROGRAMS = new Map<string, Kind>([
  ...list("pytest vitest jest mocha ava phpunit pest rspec ctest tox nox").map((p): [string, Kind] => [p, "test"]),
  ...list("eslint oxlint stylelint pylint flake8 rubocop golangci-lint shellcheck ktlint swiftlint").map((p): [string, Kind] => [
    p,
    "lint",
  ]),
  ...list("tsc vue-tsc svelte-check mypy pyright").map((p): [string, Kind] => [p, "types"]),
  ...list("javac gcc g++ clang rustc").map((p): [string, Kind] => [p, "build"]),
]);
const NAMES: [Kind, RegExp][] = [
  ["test", /^(?:tests?|spec|e2e|unit|integration)$/],
  ["lint", /^(?:lint|eslint|biome)$/],
  ["types", /^(?:types?|typecheck|tsc)$/],
  ["all", /^(?:check|checks|verify|validate|ci)$/],
  ["build", /^(?:build|compile|assemble|package)$/],
];
/** "test:unit" and "run-tests.sh" say what they do. */
function named(name: string): Kind | null {
  const parts = name.toLowerCase().split(/[:._-]/);
  return NAMES.find(([, pattern]) => parts.some((part) => pattern.test(part)))?.[0] ?? null;
}

/** Programs that only do a check with one of these words. */
const WITH: Record<string, string> = {
  playwright: "test",
  cypress: "run",
  cargo: "test nextest check clippy build",
  go: "test vet build",
  dotnet: "test build",
  swift: "test build",
  deno: "test check lint",
  xcodebuild: "test build",
  mvn: "test verify compile package install",
  mvnw: "test verify compile package install",
  gradle: "test check build assemble",
  gradlew: "test check build assemble",
  vite: "build",
  next: "build lint",
  astro: "build check",
  webpack: "build",
  ng: "test lint build",
  nx: "test lint build",
  turbo: "test lint build check typecheck",
};
/** Style tools, with the words that check without rewriting. */
const STYLE: Record<string, string> = { prettier: "--check -c", biome: "check lint ci", ruff: "check" };
const KINDS: Record<string, Kind> = { run: "test", nextest: "test", clippy: "lint", vet: "lint", install: "build" };
const PACKAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const VALUED = new Set(["--prefix", "-C", "--dir", "--cwd", "--filter", "-F", "-w", "--workspace"]);
const SHELLS = new Set(["bash", "sh", "zsh", "python", "python3", "node", "tsx"]);
/** Words that only start another command. */
const BEFORE = new Set([
  "sudo",
  "time",
  "nice",
  "env",
  "command",
  "exec",
  "if",
  "then",
  "do",
  "else",
  "while",
  "until",
  "!",
  "npx",
  "bunx",
]);

/** Leaves the command itself: "CI=1 timeout 60 npx vitest" -> "vitest". */
function unwrap(words: string[]): string[] {
  const [first = "", second = ""] = words;
  if (/^[({]+$/.test(first) || /^\w+=/.test(first) || BEFORE.has(first))
    return unwrap(words.slice(1).filter((w, i) => i > 0 || !/^-/.test(w)));
  if (/^[({]/.test(first)) return unwrap([first.slice(1), ...words.slice(1)]);
  if (first === "timeout") return unwrap(words.slice(words.findIndex((w, i) => i > 0 && /^\d/.test(w)) + 1 || words.length));
  if (/^(?:uv|poetry|pipenv|hatch|pdm|rye)$/.test(first) && second === "run") return unwrap(words.slice(2));
  if ((PACKAGERS.has(first) || first === "bundle") && second === "exec") return unwrap(words.slice(2).filter((w) => w !== "--"));
  if (/^python3?$/.test(first) && second === "-m") return unwrap(words.slice(2));
  return words;
}

/** What a script of package.json checks. One that only prints something checks nothing, whatever its name. */
function scriptKind(name: string, scripts: Scripts, depth: number): Kind | null {
  const body = Object.hasOwn(scripts, name) ? scripts[name] : undefined;
  if (typeof body !== "string") return named(name);
  const parts = steps(body).map((s) => unwrap(wordsOf(s.text)));
  const found = new Set(depth < 3 ? parts.flatMap((words) => kindOf(words, scripts, depth + 1) ?? []) : []);
  if (found.size) return named(name) ?? (found.size > 1 ? "all" : [...found][0]!);
  return parts.every(([program = ""]) => /^(?:echo|printf|true|exit|:)?$/.test(program)) ? null : named(name);
}

function kindOf(given: string[], scripts: Scripts, depth = 0): Kind | null {
  const words = unwrap(given);
  if (!words.length || words.some((w) => w === "--help" || w === "--version")) return null;
  const program = words[0]!.split("/").at(-1)!;
  const rest = words.slice(1).filter((w, i, all) => !VALUED.has(w) && !VALUED.has(all[i - 1] ?? ""));
  const plain = rest.filter((w) => !w.startsWith("-"));
  const known = PROGRAMS.get(program);
  if (known) return known;
  if (Object.hasOwn(STYLE, program)) return rest.some((w) => STYLE[program]!.split(" ").includes(w)) ? "lint" : null;
  if (Object.hasOwn(WITH, program)) {
    const goal = rest.map((w) => w.split(":").at(-1)!).find((w) => WITH[program]!.split(" ").includes(w));
    return goal ? (KINDS[goal] ?? named(goal)) : null;
  }
  if (PACKAGERS.has(program)) {
    const [verb = "", name = ""] = plain;
    if (verb === "run" || verb === "run-script") return scriptKind(name, scripts, depth);
    if (/^(?:t|tst|test)$/.test(verb)) return scriptKind("test", scripts, depth);
    // Only npm asks for "run".
    return program === "npm" ? null : scriptKind(verb, scripts, depth);
  }
  if (/^(?:make|gmake|just|task)$/.test(program)) return plain.map(named).find(Boolean) ?? (plain.length ? null : "build");
  if (/^docker(?:-compose)?$/.test(program)) {
    const inside = plain.findIndex((w) => w === "exec" || w === "run");
    if (inside < 0) return null;
    const after = plain.slice(inside + 1);
    return after.map((_, i) => (i ? kindOf(after.slice(i), scripts, depth + 1) : null)).find(Boolean) ?? null;
  }
  if (program === "node" && rest.includes("--test")) return "test";
  if (SHELLS.has(program)) {
    const [file = "", verb = ""] = plain;
    return file.endsWith("manage.py") ? (verb === "test" ? "test" : null) : /\.\w+$/.test(file) ? named(file.split("/").at(-1)!) : null;
  }
  return words[0]!.includes("/") ? named(program) : null;
}

/** Simple commands of a line; `clear` when the exit code of the line also speaks for this one. */
function steps(line: string): { text: string; clear: boolean }[] {
  const text = line
    .replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?(?:\n\1\b|$(?![\s\S]))/g, "")
    .replace(/'[^']*'|"[^"]*"/g, "''")
    .replace(/\\\n/g, " ")
    .replace(/\d*>&\d|&>>?/g, " ");
  const parts = text.trim().split(/(&&|\|\||[;|\n&])/);
  const pipes = /\bpipefail\b/.test(text);
  const kept = (sign: string) => sign === "&&" || (sign === "|" && pipes);
  return parts.flatMap((part, i) => {
    if (i % 2 || !part.trim()) return [];
    const after = parts.slice(i + 1).filter((_, j) => j % 2 === 0);
    // A separator at the very end of the line changes nothing, except "&".
    const last = parts.slice(i + 1).every((p) => !p.trim() || p === ";" || p === "\n");
    return [{ text: part.trim(), clear: (last || after.every(kept)) && parts[i - 1] !== "||" }];
  });
}

/** The checks a call does, and whether its result says something about them. */
export function checksOf(call: Call, scripts: Scripts = {}): { kind: Kind; proof: Proof }[] {
  if (call.name !== "Bash") return [];
  return steps(call.detail).flatMap(({ text, clear }) => {
    const kind = kindOf(wordsOf(text), scripts);
    if (!kind) return [];
    const known = clear && call.seconds !== null && !call.unsettled;
    return [{ kind, proof: known ? (call.error ? "failed" : "passed") : "unknown" }];
  });
}

export interface Work {
  /** Code files changed since the last check. */
  files: number;
  proof: Proof;
}

/** What the end of a conversation shows, from its calls in order. A test that failed before the last change is normal. */
function workOf(calls: Call[], scripts: Scripts): Work {
  let files = new Set<string>();
  let results = new Map<Kind, Proof>();
  const proof = (): Proof => {
    const all = [...results.values()];
    return (["failed", "unknown", "passed"] as const).find((p) => all.includes(p)) ?? "none";
  };
  for (const call of calls) {
    if (isCodeChange(call)) {
      if (proof() === "passed" || proof() === "unknown") files = new Set();
      results = new Map();
      files.add(call.detail);
    }
    if (!files.size) continue;
    for (const { kind, proof } of checksOf(call, scripts)) {
      if (kind === "all" && proof === "passed") results = new Map();
      results.set(kind, proof);
    }
  }
  return { files: files.size, proof: proof() };
}

/** Conversations where code was changed; those where Claude is still working are left out. */
export function works(stats: Stats, scripts: Scripts, now = Date.now()): Work[] {
  return [...Map.groupBy(stats.calls.values(), (c) => c.session)]
    .filter(([session]) => !stats.isBusy(session, now))
    .map(([, calls]) => workOf(calls, scripts))
    .filter((work) => work.files > 0);
}

export const scriptsOf = (pack: Json): Scripts => (typeof pack.scripts === "object" && pack.scripts ? pack.scripts : {});
