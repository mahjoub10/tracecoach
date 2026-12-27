import { appendFileSync, statSync, utimesSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { describe } from "../src/engine/describe";
import { parseUsage, parts, total, type Usage } from "../src/engine/pricing";
import { compactSummaries, sessionTitle } from "../src/engine/sessions";
import { parseRow, readable, readCall, SessionTail } from "../src/engine/transcripts";
import { home, lines, SECRET, write } from "./helpers";

const PROMPT = { type: "user", timestamp: "2026-01-01T00:00:00Z", message: { content: SECRET }, origin: { kind: "human" } };
const CALL = { type: "call-started", timestamp: "2026-01-01T00:00:02Z", toolUseId: "t1", name: "Agent", input: { prompt: SECRET } };
const REPLY = {
  type: "assistant",
  timestamp: "2026-01-01T00:00:01Z",
  message: {
    id: "m1",
    model: "claude-x",
    stop_reason: "tool_use",
    usage: { input_tokens: 1, cache_read_input_tokens: 9, output_tokens: 5 },
    content: [{ type: "tool_use", id: "t1", name: "Agent", input: { prompt: SECRET } }],
  },
};
const RESULT = {
  type: "user",
  timestamp: "2026-01-01T00:00:03Z",
  message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true, content: SECRET }] },
};
const cost = (model: string, usage: Partial<Usage>) => total(parts(model, { ...parseUsage({}), ...usage }));
const kinds = (list: { kind: string }[]) => list.map((e) => e.kind);

test("hides contents unless asked", () => {
  const all = (content: boolean) => JSON.stringify([CALL, REPLY, RESULT].map((r) => parseRow(r, "main", content)));
  expect(all(false)).not.toContain(SECRET);
  expect(all(true)).toContain(SECRET);
});

test("shortens and masks the excerpt of a prompt", () => {
  const [event] = parseRow({ ...PROMPT, message: { content: `token=${SECRET} ${"a".repeat(500)}` } });
  expect(event).toMatchObject({ kind: "prompt" });
  expect(JSON.stringify(event)).not.toContain(SECRET);
  expect((event as { detail: string }).detail).toHaveLength(160);
  expect(event).not.toHaveProperty("text");
});

test("reads usage and errors", () => {
  expect(parseRow(REPLY)[0]).toMatchObject({ context: 10, cached: 9, output: 5 });
  expect(parseRow(RESULT)[0]).toMatchObject({ error: true });
});

test("ignores unknown rows", () => {
  for (const row of [{}, [], null, { type: "new" }, { type: "user" }, { type: "assistant", message: null }])
    expect(parseRow(row)).toEqual([]);
});

test("waits for the end of a line", () => {
  const path = write(join(home().projects, "p/s.jsonl"), lines(PROMPT));
  const tail = new SessionTail(path);
  expect(kinds(tail.poll())).toEqual(["prompt"]);
  const text = lines({ ...CALL, name: "Bash", input: { command: "echo é" } });
  const bytes = Buffer.from(text);
  const middle = bytes.indexOf("é") + 1; // in the middle of a character
  appendFileSync(path, bytes.subarray(0, middle));
  expect(tail.poll()).toEqual([]);
  appendFileSync(path, bytes.subarray(middle));
  expect(tail.poll()).toMatchObject([{ kind: "tool_start", detail: "echo é" }]);
  expect(tail.poll()).toEqual([]);
});

test("follows a sub-agent live", () => {
  const folder = join(home().projects, "p");
  const tail = new SessionTail(write(join(folder, "s.jsonl"), lines(PROMPT, CALL)));
  tail.poll();
  const agent = { agentType: "Explore", toolUseId: "t1", description: SECRET };
  write(join(folder, "s/subagents/agent-z9.jsonl"), lines({ type: "api-request", timestamp: "x" }));
  write(join(folder, "s/subagents/agent-z9.meta.json"), agent);
  const found = tail.poll();
  expect(kinds(found)).toEqual(["llm_start", "agent"]);
  expect(found[1]).toMatchObject({ agent: "z9", parentTool: "t1" });
  expect(JSON.stringify(found)).not.toContain(SECRET);
  const meta = join(folder, "s/subagents/agent-z9.meta.json");
  const { atime, mtime } = statSync(meta);
  write(meta, { ...agent, finished: true });
  utimesSync(meta, atime, mtime); // a clock that has not moved, as on Windows
  expect(kinds(tail.poll())).toEqual(["agent", "turn_end"]);
});

test("reads compactions, and their summary without system notes", () => {
  const path = write(
    join(home().projects, "p/s.jsonl"),
    lines(
      { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 900, postTokens: 50 } },
      { type: "user", isCompactSummary: true, message: { content: "Kept.<system-reminder>noise</system-reminder> End" } },
    ),
  );
  expect(new SessionTail(path).poll()).toMatchObject([{ kind: "compact", trigger: "auto", before: 900, after: 50 }]);
  const [summary] = compactSummaries(path);
  expect(summary).toContain("Kept.");
  expect(summary).not.toContain("noise");
});

test("describes a tool call without its contents", () => {
  expect(describe("Bash", { command: "git status", description: "x" })).toBe("git status");
  expect(describe("Read", { file_path: join(homedir(), "a.py") })).toMatch(/^~[\\/]a\.py/);
  expect(describe("Write", { file_path: "/a", content: SECRET })).toBe("/a");
  expect(describe("mcp__docs__search", { query: "price", limit: 5 })).toBe("query: price · limit: 5");
  expect(describe("Agent", { subagent_type: "Explore", prompt: SECRET })).not.toContain(SECRET);
  expect(describe("Unknown", { field: SECRET })).not.toContain(SECRET);
  expect(describe("Bash", null)).toBe("");
});

test("masks secrets", () => {
  for (const command of [
    `export API_KEY=${SECRET}`,
    `DB_PASSWORD="${SECRET} x" run`,
    `curl -H 'Authorization: Bearer ${SECRET}'`,
    `psql postgres://u:${SECRET}@localhost/db`,
    `echo sk-ant-${SECRET}`,
    `run --token=${SECRET}`,
  ])
    expect(describe("Bash", { command })).not.toContain(SECRET);
  expect(describe("Bash", { command: "ls -la src && grep token a.py" })).toBe("ls -la src && grep token a.py");
});

test("shows a slash command the way it was typed", () => {
  expect(readable("<command-name>/model</command-name><command-args>haiku</command-args>")).toBe("/model haiku");
  expect(readable("hello")).toBe("hello");
});

test("reads the title of a session", () => {
  expect(sessionTitle(write(join(home().projects, "p/s.jsonl"), lines(PROMPT, { type: "ai-title", aiTitle: "Trial" })))).toBe("Trial");
});

test.each([
  // Example of the documentation: 10k input, 40k cache read, 15k output.
  ["claude-opus-5-6", { input: 10_000, cacheRead: 40_000, output: 15_000 }, 0.04 + 0.008 + 0.3],
  ["claude-sonnet-5-6", { write5m: 1_000_000 }, 2.5],
  ["claude-sonnet-5-6", { write1h: 1_000_000 }, 4],
  ["claude-haiku-5-5", { input: 100_000 }, 0.01],
  ["claude-haiku-5-5", { cacheRead: 100_001 }, (100_001 * 0.05) / 1e6],
  ["claude-haiku-4-5-20251001", { output: 1_000_000 }, 5],
  ["claude-opus-5-6[1m]", { input: 1_000_000, fast: true, usOnly: true }, 8.8],
  ["claude-opus-5-6", { searches: 3 }, 0.03],
])("prices %s %o", (model, usage, expected) => {
  expect(cost(model, usage)).toBeCloseTo(expected, 8);
});

test("knows no price for an unknown model", () => {
  expect(cost("other", { input: 1 })).toBeNull();
});

test("splits cache writes by duration", () => {
  const raw = {
    input_tokens: 1,
    cache_read_input_tokens: 2,
    cache_creation_input_tokens: 10,
    cache_creation: { ephemeral_1h_input_tokens: 7 },
    output_tokens: null,
  };
  expect(parseUsage(raw)).toMatchObject({ input: 1, cacheRead: 2, write5m: 3, write1h: 7, output: 0 });
});

test("reads the input and output of one call, with recognisable secrets hidden", () => {
  const folder = join(home().projects, "p");
  const uses = (id: string, name: string, input: object) => ({
    type: "assistant",
    message: { content: [{ type: "tool_use", id, name, input }] },
  });
  const gives = (id: string, content: unknown, is_error = false) => ({
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: id, is_error, content }] },
  });
  const picture = { type: "image", source: {} };
  const path = write(
    join(folder, "s.jsonl"),
    lines(
      uses("a", "Bash", { command: `curl -H "token: ${SECRET}"`, description: "" }),
      uses("a2", "Bash", { command: "ls" }),
      gives("a", `line 1\nAPI_KEY=${SECRET}`, true),
      uses("b", "mcp__db__open", { password: `${SECRET} in two words`, options: { deep: [1] } }),
      gives("b", [{ type: "text", text: "one" }, picture, { type: "text", text: "two" }]),
      uses("c", "Write", { content: "x".repeat(500_000) }),
      { type: "user", message: { content: 'talks about "z"' } },
    ),
  );
  write(join(folder, "s/subagents/agent-z9.jsonl"), lines(uses("deep", "Read", { file_path: "/x" }), gives("deep", "found")));

  expect(readCall(path, "a")).toEqual({
    name: "Bash",
    input: [{ name: "command", text: 'curl -H "token: ***"' }],
    output: "line 1\nAPI_KEY=***",
    error: true,
    images: 0,
  });
  expect(readCall(path, "a2")).toMatchObject({ output: null }); // still running
  const b = readCall(path, "b")!;
  expect(b).toMatchObject({ output: "one\ntwo", images: 1 });
  expect(b.input).toEqual([
    { name: "password", text: "***" },
    { name: "options", text: JSON.stringify({ deep: [1] }, null, 2) },
  ]);
  expect(JSON.stringify(readCall(path, "a", false))).toContain(SECRET);
  expect(readCall(path, "c")!.input[0]!.text.length).toBeLessThan(401_000);
  expect(readCall(path, "deep")).toMatchObject({ name: "Read", output: "found" });
  expect(readCall(path, "z")).toBeNull();
});
