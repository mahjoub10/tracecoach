import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ClaudeConfig } from "../src/engine/config";
import { Paths } from "../src/engine/files";
import { envCoverage } from "../src/engine/permissions";
import { type Answer, type Call, collect, type Group, Stats } from "../src/engine/stats";
import { locale } from "../src/shared/locale";
import type { TraceEvent } from "../src/shared/types";

export const SECRET = "secret-word";
export const en = locale("en");
export const fr = locale("fr");

/** An empty home folder, never the real one. */
export function home(): Paths {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "tracecoach-")));
  return new Paths(folder, "");
}

export function write(path: string, content: unknown): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

export const lines = (...rows: unknown[]) => rows.map((r) => `${JSON.stringify(r)}\n`).join("");

/** A program that stands for `claude`; `body` is the source of a Node module. */
export function fakeClaude(folder: string, body: string): string {
  const script = write(join(folder, "fake-claude.mjs"), body);
  if (process.platform === "win32") return write(join(folder, "claude.cmd"), `@"${process.execPath}" "${script}" %*\r\n`);
  const command = write(join(folder, "claude"), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(command, 0o755);
  return command;
}

const config = (more: Partial<ClaudeConfig> = {}): ClaudeConfig => ({
  cwd: "/nowhere",
  claudeMd: {},
  agents: {},
  hooks: [],
  allow: 0,
  deny: [],
  env: envCoverage([{ deny: more.deny ?? [], root: "/nowhere" }], more.cwd ?? "/nowhere", "/home/me"),
  mode: "default",
  statusLine: false,
  retention: null,
  memories: 0,
  skills: [],
  mcp: [],
  ...more,
});

export const call = (name: string, detail = "", more: Partial<Call> = {}): Call => ({
  session: "s",
  name,
  detail,
  agent: "main",
  llm: null,
  start: "",
  seconds: null,
  error: false,
  size: 0,
  ...more,
});
export const bash = (command: string, more: Partial<Call> = {}) => call("Bash", command, more);

export const answer = (more: Partial<Answer> = {}): Answer => ({
  agent: "main",
  model: "claude-sonnet-5-6",
  context: 1000,
  cached: 950,
  output: 10,
  cost: 1,
  parts: null,
  ts: "2026-01-01T12:00:00Z",
  ttl: 5,
  session: "s",
  turn: "",
  compacted: false,
  alternatives: {},
  ...more,
});

let next = 0;
export function stats(answers: Answer[] = [], calls: Call[] = [], more: Partial<Stats> = {}): Stats {
  const result = Object.assign(new Stats(), more);
  for (const a of answers) result.answers.set(`a${next++}`, a);
  for (const c of calls) result.calls.set(`c${next++}`, c);
  return result;
}

/** Calls made with a powerful model. */
export const working = (...calls: Call[]) => stats([answer({ model: "claude-opus-5-6", cached: 0, cost: 0.01 })], calls);
export const group = (s: Stats, more: Partial<ClaudeConfig> = {}): Group => [s, config(more)];

export type Loose = { kind: TraceEvent["kind"]; agent?: string; ts?: string } & Record<string, unknown>;
export const events = (...list: Loose[]) =>
  collect(
    list.map((e) => ({ agent: "main", ts: "2026-01-01T00:00:00Z", ...e }) as unknown as TraceEvent),
    "s",
  );
