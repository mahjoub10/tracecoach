import { existsSync, readFileSync, statSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Paths } from "../src/engine/files";
import { KEY_HEADER, proofOf, readKey } from "../src/server/access";
import { Run } from "../src/server/runner";
import { serve } from "../src/server/serve";
import type { ImprovementList, Report } from "../src/shared/types";
import { fakeClaude, home, lines, SECRET, write } from "./helpers";

/** Behaves like `claude -p`: reads the request, writes a session, answers. */
const FAKE = `
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
const args = process.argv.slice(2);
const input = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const { type, message } = JSON.parse((await input.next()).value);
if (type === "control_request") process.exit(0); // account: not tested here
const prompt = message.content;
const id = args[args.indexOf(args.includes("--session-id") ? "--session-id" : "--resume") + 1];
if (prompt === "fail") { console.error("simulated failure"); process.exit(1); }
const folder = join(process.env.FAKE_HOME, ".claude/projects/p");
mkdirSync(folder, { recursive: true });
appendFileSync(join(process.env.FAKE_HOME, "log.jsonl"), JSON.stringify({ args, prompt, cwd: process.cwd(), nested: "CLAUDECODE" in process.env }) + "\\n");
appendFileSync(join(folder, id + ".jsonl"), JSON.stringify({ type: "user", cwd: process.cwd(), message: { content: prompt } }) + "\\n");
if (prompt === "long") await new Promise((done) => setTimeout(done, 60_000));
if (prompt === "ask") {
  console.log(JSON.stringify({ type: "control_request", request_id: "r1", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "rm a" } } }));
  writeFileSync(join(process.env.FAKE_HOME, "reply.json"), (await input.next()).value);
}
console.log(JSON.stringify({ type: "result", result: "done", permission_denials: [{ tool_name: "Bash" }] }));
process.exit(0);`;

let paths: Paths;
let base: string;
let key: string;
let close: (() => Promise<void>) | undefined;

beforeEach(async () => {
  close = undefined;
  paths = home();
  Object.assign(process.env, { CLAUDECODE: "1", FAKE_HOME: paths.home });
  write(join(paths.data, "settings.json"), { lang: "en" });
  const web = join(paths.home, "web");
  write(join(web, "index.html"), "<title>page</title>");
  const server = await serve(paths, { port: 0, claude: fakeClaude(paths.home, FAKE), web });
  close = server.close;
  base = `http://127.0.0.1:${server.port}`;
  key = readKey(paths);
});
afterEach(() => close?.());

type Reply = { status: number; data: any };
async function api(path: string, body?: object, headers: Record<string, string> = { Origin: base }): Promise<Reply> {
  const own = { [KEY_HEADER]: key };
  const answer = await fetch(
    `${base}/api/${path}`,
    body ? { method: "POST", headers: { ...own, ...headers }, body: JSON.stringify(body) } : { headers: own },
  );
  return { status: answer.status, data: await answer.json().catch(() => null) };
}
const send = (prompt: string, more = {}) => api("run", { prompt, cwd: paths.home, mode: "read", model: "haiku", ...more });
const log = () =>
  readFileSync(join(paths.home, "log.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
const after = (args: string[], name: string) => args[args.indexOf(name) + 1];

async function until<V>(check: () => V | Promise<V>): Promise<NonNullable<V>> {
  for (let i = 0; i < 100; i++) {
    const found = await check();
    if (found) return found;
    await wait(50);
  }
  throw new Error("too long");
}

test("runs a request, then carries on", async () => {
  const {
    data: { session },
  } = await send("--dangerous");
  const second = await until(async () => {
    const reply = await send("more", { session });
    return reply.status === 409 ? null : reply;
  });
  expect(second.data.session).toBe(session);
  await until(() => log().length === 2);
  const [one, two] = log();
  expect(one).toMatchObject({ prompt: "--dangerous", cwd: paths.home, nested: false });
  expect(one.args).not.toContain("--dangerous");
  expect(after(one.args, "--permission-mode")).toBe("dontAsk");
  // Even with "Write" or "Bash" already allowed in the settings of the user.
  expect(after(one.args, "--tools")).not.toMatch(/Bash|Write|Edit/);
  expect(one.args).toContain("--strict-mcp-config");
  expect(two.args).toContain("--resume");
});

test.each([true, false])("passes on the user's decision (%s)", async (allow) => {
  const {
    data: { session },
  } = await send("ask", { mode: "ask" });
  const body = { session, id: "r1", allow };
  expect((await api("answer", body, { Origin: "http://other.site" })).status).toBe(403);
  expect((await api("answer", { ...body, id: "wrong" })).status).toBe(409);
  await until(async () => (await api("answer", body)).status === 200);
  expect((await api("answer", body)).status).toBe(409);
  const file = join(paths.home, "reply.json");
  const { response } = JSON.parse((await until(() => existsSync(file) && readFileSync(file, "utf8"))) as string);
  expect(response.request_id).toBe("r1");
  if (allow) expect(response.response).toEqual({ behavior: "allow", updatedInput: { command: "rm a" } });
  else expect(response.response.behavior).toBe("deny");
  expect(after(log()[0].args, "--permission-prompt-tool")).toBe("stdio");
});

test("carries on with a copy of a conversation of the terminal", async () => {
  const text = lines({ type: "user", cwd: paths.home });
  const original = write(join(paths.projects, "p/terminal.jsonl"), text);
  const { data } = await send("more", { session: "p/terminal" });
  expect(data.session).not.toBe("p/terminal");
  expect(readFileSync(original, "utf8")).toBe(text);
  expect(after(log()[0].args, "--resume")).toBe("terminal");
  expect(log()[0].args).toContain("--fork-session");
});

test("stops a request", async () => {
  const {
    data: { session },
  } = await send("long");
  expect((await send("x", { session })).status).toBe(409);
  const begin = Date.now();
  expect((await api("stop", { session })).status).toBe(200);
  expect(Date.now() - begin).toBeLessThan(4000);
});

test("refuses invalid requests", async () => {
  for (const wrong of [{ mode: "bypassPermissions" }, { mode: "toString" }, { model: "--other" }, { cwd: "/" }, { prompt: " " }])
    expect((await send("x", wrong)).status).toBe(422);
  expect((await send("x", { session: "p/unknown" })).status).toBe(404);
  expect((await api("stream?session=../../etc/passwd")).status).toBe(404);
  expect(existsSync(join(paths.home, "log.jsonl"))).toBe(false);
});

test("reports a failure", async () => {
  expect(await send("fail")).toMatchObject({ status: 502, data: { error: expect.stringContaining("simulated failure") } });
});

test("refuses every action coming from another site", async () => {
  for (const path of [
    "run",
    "stop",
    "answer",
    "quit",
    "settings",
    "report/deep",
    "improvements/accept",
    "improvements/undo",
    "improvements/try",
  ]) {
    for (const headers of [{ Origin: "http://evil.example" }, { Origin: "null" }, {}])
      expect((await api(path, {}, headers as Record<string, string>)).status, path).toBe(403);
  }
  const status = await new Promise((done) =>
    request(`${base}/api/sessions`, { headers: { Host: "evil.example" } }, (r) => done(r.statusCode)).end(),
  );
  expect(status).toBe(400);
  expect((await fetch(`${base}/api/health`)).ok).toBe(true); // still there
});

test("answers only to the owner of the key", async () => {
  if (process.platform !== "win32") expect(statSync(join(paths.data, "key")).mode & 0o077).toBe(0);
  const post = (path: string, body: object, more = {}) =>
    fetch(`${base}/api/${path}`, { method: "POST", headers: { Origin: base, ...more }, body: JSON.stringify(body) });
  for (const path of ["sessions", "stream?session=p/s", "report.md", `sessions?key=${key}`, `stream?session=p/s&key=${key}`])
    expect((await fetch(`${base}/api/${path}`)).status, path).toBe(401);
  for (const path of ["run", "improvements/accept", "ticket", "quit", `quit?key=${key}`])
    expect((await post(path, {})).status, path).toBe(401);
  expect((await fetch(`${base}/api/health`)).ok).toBe(true);

  const { ticket } = (await api("ticket", {})).data;
  expect((await post("enter", { ticket: "wrong", key: "wrong" })).status).toBe(401);
  expect(await (await post("enter", { ticket })).json()).toEqual({ key });
  expect((await post("enter", { ticket })).status).toBe(401); // good for one use
  expect((await post("enter", { ticket: null, key })).status).toBe(200);
  const { proof } = (await api("health?nonce=abc")).data;
  expect(proof).toBe(proofOf(key, "abc"));
});

test("serves the page and nothing else", async () => {
  const page = await fetch(base);
  expect(await page.text()).toContain("page");
  expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
  const raw = (path: string) =>
    new Promise((done) => request({ host: "127.0.0.1", port: new URL(base).port, path }, (r) => done(r.statusCode)).end());
  for (const path of ["/../log.jsonl", "/%2e%2e/.claude.json", "/assets/../../x.js", "/missing.js"])
    expect(await raw(path), path).toBe(404);
});

test("refuses a body that is too large", async () => {
  expect((await api("settings", { x: "a".repeat(1_100_000) }).catch(() => ({ status: 413 }))).status).toBe(413);
});

test("streams a session, contents only when asked", async () => {
  write(join(paths.projects, "p/s.jsonl"), lines({ type: "user", message: { content: `password=${SECRET} hello` } }));
  const read = async () => {
    const stop = new AbortController();
    const reader = (
      await fetch(`${base}/api/stream?session=p/s`, { signal: stop.signal, headers: { [KEY_HEADER]: key } })
    ).body!.getReader();
    let text = "";
    while (!text.includes("event: batch")) text += new TextDecoder().decode((await reader.read()).value);
    stop.abort();
    return text;
  };
  expect(await read()).toContain("hello");
  expect(await read()).not.toContain(SECRET);
  await api("settings", { content: true });
  expect(await read()).toContain('"text"');
});

test("works on a computer where Claude Code was never used", async () => {
  const { status, data } = await api("report?everything=true");
  expect(status).toBe(200);
  expect(data).toMatchObject({ sessions: [], summary: { calls: 0, cost: 0 } });
  for (const path of ["sessions", "overview", "guide", "improvements", "comparisons", "usage?period=week", "search?q=a"])
    expect((await api(path)).status, path).toBe(200);
});

test("reports on one conversation or all of them", async () => {
  const {
    data: { session },
  } = await send("hello");
  const { data } = await api(`report?session=${session}`);
  expect(data).toMatchObject({ summary: { calls: 0 } });
  expect(data.findings.length).toBeGreaterThan(0);
  const file = await fetch(`${base}/api/report.md?session=${session}`, { headers: { [KEY_HEADER]: key } });
  expect(file.headers.get("content-disposition")).toContain("attachment");
  expect(await file.text()).toMatch(/^# /);
  expect((await api(`report?session=${session}&everything=true`)).data.sessions.map((r: { key: string }) => r.key)).toEqual([session]);
  expect((await api("report?session=x/y")).status).toBe(404);
  for (const path of ["guide", "overview", "usage?period=day", "improvements", "search?q=hello", "sessions"])
    expect((await api(path)).status, path).toBe(200);
  expect((await api("report/deep", { session, model: "haiku" })).status).toBe(200);
  const deep = log().at(-1);
  expect(after(deep.args, "--permission-mode")).toBe("dontAsk");
  expect(deep.prompt).toContain('"verdict"');
});

test("accepts an improvement, checks it and undoes it", async () => {
  const {
    data: { session },
  } = await send("hello");
  const report = async (): Promise<Report> => (await api(`report?session=${session}`)).data;
  const secrets = async () => (await report()).findings.find((f) => f.rule === "unprotected_secrets");
  const body = { session, id: (await secrets())!.id };
  expect((await api("improvements/accept", { ...body, id: "wrong" })).status).toBe(409);
  expect(existsSync(join(paths.claude, "settings.json"))).toBe(false);
  expect((await api("improvements/accept", body)).status).toBe(200);
  expect(await secrets()).toBeUndefined();
  expect((await report()).metrics.find((m) => m.id === "env")!.status).toBe("good");
  const view: ImprovementList = (await api("improvements")).data;
  expect(view.entries).toMatchObject([{ status: "active" }]);
  expect((await api("improvements/try", body)).status).toBe(404); // not a sub-agent
  expect((await api("improvements/undo", body)).status).toBe(200);
  expect(await secrets()).toBeDefined();
});

test("stops when asked", async () => {
  expect((await api("health")).data.app).toBe("tracecoach");
  expect((await api("quit", {})).status).toBe(200);
  await until(() =>
    fetch(base).then(
      () => false,
      () => true,
    ),
  );
});

test("shows the choices of a question", () => {
  const run = new Run("id", "/", "ask");
  const questions = [{ question: "Colour?", options: [{ label: "Red" }] }];
  run.handle({
    type: "control_request",
    request_id: "q",
    request: { subtype: "can_use_tool", tool_name: "AskUserQuestion", input: { questions } },
  });
  expect(run.view().asks[0]!.questions).toEqual(questions);
  run.handle({ type: "control_cancel_request", request_id: "q" });
  expect(run.view().asks).toEqual([]);
});

test("puts the live answer together", () => {
  const run = new Run("id", "/", "ask");
  const delta = { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } } };
  for (const row of [delta, { ...delta, parent_tool_use_id: "t" }, { type: "stream_event", event: { type: "message_start" } }, delta])
    run.handle(row);
  run.handle({ type: "result", result: "x", permission_denials: [{ tool_name: "Bash" }, { tool_name: "Bash" }] });
  expect(run.view()).toMatchObject({ text: "Hi\n\nHi", denied: ["Bash"] });
});

test("asks a past question again, and compares each try with the first time", async () => {
  const cwd = paths.home;
  write(
    join(paths.projects, "p/past.jsonl"),
    lines(
      { type: "user", cwd, timestamp: "2026-01-01T10:00:00Z", message: { content: "where is the price?" } },
      {
        type: "assistant",
        timestamp: "2026-01-01T10:00:05Z",
        message: { id: "m", model: "claude-sonnet-5-6", usage: { input_tokens: 1000 }, content: [] },
      },
      { type: "user", cwd, timestamp: "2026-01-01T10:01:00Z", message: { content: "/clear" } },
    ),
  );
  const past = { source: "p/past", turn: 1 };
  expect((await api("replay?session=p%2Fpast&turn=1")).data).toEqual({ ...past, text: "where is the price?", cwd, model: "sonnet" });
  expect((await api("replay?session=p%2Fpast&turn=2")).data.text).toBeNull();
  expect((await api("comparisons")).data).toEqual([]);
  const one = await send("where is the price?", { replay: past });
  const two = await send("where is the price?", { replay: past });
  await send("something else");
  const [found, ...others] = (await api(`comparisons?session=${encodeURIComponent(two.data.session)}`)).data;
  expect(others).toEqual([]);
  expect(found).toMatchObject({ ...past, question: "where is the price?", original: { seconds: 5, start: 1000, calls: 0, helpers: [] } });
  expect(found.tries.map((t: any) => t.session)).toEqual([one.data.session, two.data.session]);
  expect((await api("comparisons?session=p%2Fother")).data).toEqual([]);
  expect((await send("again", { replay: { source: "p/none", turn: 1 } })).status).toBe(404);
  expect((await api("comparisons/reset", { ...past, turn: 2 })).status).toBe(200);
  expect((await api("comparisons")).data).toHaveLength(1);
  await api("comparisons/reset", past);
  expect((await api("comparisons")).data).toEqual([]);
});

test("switches to auto while Claude works, once it has confirmed", async () => {
  const { data } = await send("ask", { mode: "ask" });
  const body = { session: data.session, mode: "auto" };
  expect((await api("mode", body, { Origin: "http://other.site" })).status).toBe(403);
  expect((await api("mode", { ...body, mode: "bypassPermissions" })).status).toBe(422);
  expect((await api("mode", body)).status).toBe(200);
  const file = join(paths.home, "reply.json");
  const sent = JSON.parse((await until(() => existsSync(file) && readFileSync(file, "utf8"))) as string);
  expect(sent.request).toEqual({ subtype: "set_permission_mode", mode: "auto" });

  const run = new Run("a", "/", "ask");
  run.changes.set("1", "auto").set("2", "auto");
  run.handle({ type: "control_response", response: { request_id: "1", subtype: "error" } });
  expect(run.view().mode).toBe("ask");
  run.handle({ type: "control_response", response: { request_id: "2", subtype: "success" } });
  expect(run.view().mode).toBe("auto");
});

test("never gives more rights to a read-only request", async () => {
  const { data } = await send("long", { mode: "read" });
  expect((await api("mode", { session: data.session, mode: "auto" })).status).toBe(409);
  await api("stop", { session: data.session });
});

test("browses the folders where Claude may start, and only those", async () => {
  write(join(paths.home, "work/shop/package.json"), "{}");
  write(join(paths.home, "work/shop/CLAUDE.md"), "# Shop");
  write(join(paths.home, "work/notes/a.txt"), "x");
  write(join(paths.home, "work/.hidden/a.txt"), "x");
  const { data } = await api(`folders?path=${encodeURIComponent("~/work")}`);
  expect(data).toMatchObject({ path: join(paths.home, "work"), parent: paths.home, memory: false });
  expect(data.folders.map((f: any) => [f.name, f.project])).toEqual([
    ["notes", false],
    ["shop", true],
  ]);
  expect((await api(`folders?path=${encodeURIComponent("~/work/shop")}`)).data.memory).toBe(true);
  expect((await api("folders")).data).toMatchObject({ path: paths.home, parent: null });
  expect((await api(`folders?path=${encodeURIComponent(join(paths.home, ".."))}`)).status).toBe(422);
  expect((await api("folders?path=~/none")).status).toBe(422);
  write(join(paths.projects, "p/a.jsonl"), lines({ type: "user", cwd: join(paths.home, "work/shop") }));
  write(join(paths.projects, "p/b.jsonl"), lines({ type: "user", cwd: join(paths.home, "deleted") }));
  expect((await api("folders")).data.recent).toEqual([join(paths.home, "work/shop")]);
});
