/** Starts Claude Code (`claude -p`) on behalf of the web page. */

import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { start as startClaude, stopTree } from "../engine/claude.ts";
import { isObject, type Json, parseJson } from "../engine/files.ts";
import type { T } from "../shared/locale.ts";
import type { Ask, Mode, Model, RunState } from "../shared/types.ts";
import { HttpError } from "./http.ts";

/** In every mode but "read", Claude asks the page for whatever the mode does not already allow. */
export const MODES: Record<Mode, string> = { ask: "manual", read: "dontAsk", edit: "acceptEdits", auto: "auto" };
export const MODELS: Model[] = ["haiku", "sonnet", "opus"];
/** "dontAsk" alone still lets through what the user has already allowed, such as Write: only these tools exist in "read". */
const READ_TOOLS = "Read,Grep,Glob,WebFetch,WebSearch,Agent,Skill";
const MAX_RUNNING = 3;
const STOP_MS = 5000;

/** `resume` carries on a conversation started here; `copyOf` starts from a copy of another one. */
export interface Job {
  prompt: string;
  cwd: string;
  mode: Mode;
  model: Model;
  resume?: string;
  copyOf?: string;
}

/** The text of the request is never an argument: it goes through standard input. */
function argumentsFor(job: Job, id: string): string[] {
  const words = [
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--permission-mode",
    MODES[job.mode],
    "--model",
    job.model,
  ];
  // Without the MCP servers either: nothing says which of their tools only read.
  if (job.mode === "read") words.push("--tools", READ_TOOLS, "--strict-mcp-config");
  else words.push("--permission-prompt-tool", "stdio");
  if (job.resume) return [...words, "--resume", id];
  return [...words, "--session-id", id, ...(job.copyOf ? ["--resume", job.copyOf, "--fork-session"] : [])];
}

/** What the user must read before answering: the exact action, never shortened. */
function askView(id: string, request: Json): Ask {
  const tool = request.tool_name || "?";
  const input: Json = request.input ?? {};
  const detail =
    tool === "Bash" ? String(input.command ?? "") : tool === "ExitPlanMode" ? String(input.plan ?? "") : JSON.stringify(input, null, 2);
  return { id, tool, detail, questions: tool === "AskUserQuestion" && Array.isArray(input.questions) ? input.questions : null };
}

const fresh = (mode: Mode) => ({
  mode,
  running: true,
  stopped: false,
  text: "",
  error: null as string | null,
  denied: [] as string[],
});

export class Run {
  readonly id: string;
  readonly cwd: string;
  /** Requests of Claude waiting for an answer. */
  readonly asks = new Map<string, Json>();
  process: ChildProcessWithoutNullStreams | null = null;
  state: Omit<RunState, "asks">;
  /** Changes of mode sent to Claude, until it confirms them. */
  readonly changes = new Map<string, Mode>();
  finished = false;
  version = 0;

  constructor(id: string, cwd: string, mode: Mode) {
    this.id = id;
    this.cwd = cwd;
    this.state = fresh(mode);
  }

  begin(mode: Mode): void {
    this.state = fresh(mode);
    this.changes.clear();
    this.finished = false;
    this.asks.clear();
    this.version++;
  }

  view(): RunState {
    return { ...this.state, asks: [...this.asks].map(([id, request]) => askView(id, request)) };
  }

  /** Updates the answer from one `stream-json` line. */
  handle(row: unknown): void {
    if (!isObject(row) || row.parent_tool_use_id) return;
    const { state } = this;
    switch (row.type) {
      case "control_request":
        if (row.request?.subtype !== "can_use_tool" || !row.request_id) return;
        this.asks.set(row.request_id, row.request);
        break;
      case "control_response": {
        const mode = this.changes.get(row.response?.request_id);
        if (!mode) return;
        this.changes.delete(row.response.request_id);
        if (row.response.subtype === "success") state.mode = mode;
        break;
      }
      case "control_cancel_request":
        this.asks.delete(row.request_id);
        break;
      case "stream_event":
        if (row.event?.type === "message_start" && state.text) state.text = `${state.text.trimEnd()}\n\n`;
        else if (row.event?.delta?.type === "text_delta") state.text += row.event.delta.text ?? "";
        else return;
        break;
      case "result":
        this.finished = true;
        state.denied = [...new Set<string>((row.permission_denials ?? []).map((d: Json) => d.tool_name || "?"))].sort();
        if (row.is_error) state.error = String(row.result || row.errors || row.subtype);
        else if (!state.text.trim()) state.text = String(row.result ?? "");
        break;
      default:
        return;
    }
    this.version++;
  }
}

export class Runner {
  readonly runs = new Map<string, Run>();
  private readonly claude: string;

  constructor(claude: string) {
    this.claude = claude;
  }

  get busy(): number {
    return [...this.runs.values()].filter((run) => run.state.running).length;
  }

  async start(job: Job, t: T): Promise<Run> {
    if (this.busy >= MAX_RUNNING)
      throw new HttpError(409, t(`Déjà ${MAX_RUNNING} commandes en cours`, `${MAX_RUNNING} requests are already running`));
    const run = (job.resume && this.runs.get(job.resume)) || new Run(randomUUID(), job.cwd, job.mode);
    if (run.process && run.state.running)
      throw new HttpError(409, t("Claude travaille encore dans cette conversation", "Claude is still working in this conversation"));
    run.begin(job.mode);
    const child = startClaude(this.claude, argumentsFor(job, run.id), run.cwd);
    run.process = child;
    this.runs.set(run.id, run);
    this.watch(run, child, t);
    this.send(run, { type: "user", message: { role: "user", content: job.prompt } });
    try {
      await once(child, "spawn");
    } catch (error) {
      throw new HttpError(409, t(`Impossible de lancer Claude : ${error}`, `Could not start Claude: ${error}`));
    }
    return run;
  }

  private watch(run: Run, child: ChildProcessWithoutNullStreams, t: T): void {
    let errors = "";
    const end = (error: string | null) => {
      if (error && !run.state.stopped) run.state.error ??= error;
      run.state.running = false;
      run.asks.clear();
      run.version++;
    };
    child.stdin.on("error", () => undefined); // Claude stopped before reading: "close" tells why
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      errors = (errors + text).slice(-1000);
    });
    createInterface({ input: child.stdout }).on("line", (line) => {
      run.handle(parseJson(line));
      if (run.finished) child.stdin.end(); // stays open until then, to answer the requests
    });
    child.on("error", (error) => end(String(error)));
    child.on("close", (code) =>
      end(code ? errors.trim() || t(`Claude s'est arrêté (code ${code})`, `Claude stopped (code ${code})`) : null),
    );
  }

  private send(run: Run, message: Json): void {
    run.process!.stdin.write(`${JSON.stringify(message)}\n`);
  }

  /** Asks for each action, or lets Claude Code judge, while it works. The switch only moves once Claude has confirmed. */
  setMode(id: string, mode: Mode, t: T): void {
    const run = this.runs.get(id);
    if (!run?.state.running || !run.process?.stdin.writable)
      throw new HttpError(409, t("Claude ne travaille plus dans cette conversation", "Claude no longer works in this conversation"));
    // Started read only: nobody would be asked, so its rights never grow.
    if (run.state.mode === "read") throw new HttpError(409, t("Cette demande est en lecture seule", "This request is read only"));
    const request_id = randomUUID();
    run.changes.set(request_id, mode);
    this.send(run, { type: "control_request", request_id, request: { subtype: "set_permission_mode", mode: MODES[mode] } });
  }

  /** Passes on the user's decision. The allowed action is the one received from Claude, not from the browser. */
  answer(id: string, askId: string, allow: boolean, answers: Record<string, string>, t: T): void {
    const run = this.runs.get(id);
    const request = run?.asks.get(askId);
    if (!run || !request || !run.process?.stdin.writable)
      throw new HttpError(409, t("Cette demande n'attend plus de réponse", "This request no longer needs an answer"));
    run.asks.delete(askId);
    run.version++;
    const response = allow
      ? { behavior: "allow", updatedInput: { ...request.input, ...(Object.keys(answers).length && { answers }) } }
      : { behavior: "deny", message: t("Refusé par l'utilisateur", "Refused by the user") };
    this.send(run, { type: "control_response", response: { subtype: "success", request_id: askId, response } });
  }

  async stop(id: string): Promise<void> {
    const run = this.runs.get(id);
    if (!run?.process || !run.state.running) return;
    run.state.stopped = true;
    const closed = once(run.process, "close");
    stopTree(run.process);
    const timer = setTimeout(() => stopTree(run.process!, true), STOP_MS);
    await closed;
    clearTimeout(timer);
  }

  async close(): Promise<void> {
    await Promise.all([...this.runs.keys()].map((id) => this.stop(id)));
  }
}
