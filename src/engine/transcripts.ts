/**
 * Reads Claude Code transcripts.
 * The only module that knows the internal format of the .jsonl files. That format is not guaranteed:
 * if an update of Claude Code changes it, fix it here.
 */
import { statSync } from "node:fs";
import type { CallText, TraceEvent } from "../shared/types.ts";
import { clip, describe, mask, maskNamed, oneLine } from "./describe.ts";
import { basename, cut, isObject, type Json, join, parseJson, readObject, walk } from "./files.ts";
import { linesOf, mtime, readBytes } from "./jsonl.ts";
import { CHEAPER, coldPrice, contextOf, parseUsage, parts, total } from "./pricing.ts";

export const MAIN = "main";
const MAX_PROMPT = 160;
const STALE_MS = 30 * 60 * 1000;

/** Characters of text in a result; images do not count. */
function sizeOf(content: unknown): number {
  if (typeof content === "string") return content.length;
  return Array.isArray(content) ? content.reduce((n, b) => n + (isObject(b) ? (b.text ?? "").length : 0), 0) : 0;
}

const imagesOf = (content: unknown): number =>
  Array.isArray(content) ? content.filter((b) => isObject(b) && b.type === "image").length : 0;

/** A command that failed gives its exit code; any other error means that it did not run to its end. */
function isUnsettled(row: Json, block: Json): boolean {
  const { interrupted, backgroundTaskId } = isObject(row.toolUseResult) ? row.toolUseResult : ({} as Json);
  if (interrupted || backgroundTaskId) return true;
  const text = textsOf(block).texts.join("\n");
  return block.is_error
    ? !/^(?:<tool_use_error>)?(?:Error: )?Exit code \d+/.test(text)
    : /^Command running in background with ID/.test(text);
}

type Emit = TraceEvent extends infer E ? (E extends TraceEvent ? Omit<E, "agent" | "ts" | "text"> : never) : never;

/** Text blocks of a message, whatever its shape. */
export function textsOf(message: Json): { blocks: Json[]; texts: string[] } {
  const raw = message.content;
  const blocks: Json[] = (typeof raw === "string" ? [{ type: "text", text: raw }] : Array.isArray(raw) ? raw : []).filter(isObject);
  return { blocks, texts: blocks.filter((b) => b.type === "text").map((b) => b.text ?? "") };
}

/** A slash command is stored as tags: shows it the way it was typed. */
export function readable(text: string): string {
  const name = /<command-name>\/?(.+?)<\/command-name>/.exec(text)?.[1];
  return name ? `/${name} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? ""}`.trim() : text;
}

/** A message typed by the user, not a text added by Claude Code. */
export const isHuman = (row: Json, text: string): boolean =>
  !row.isMeta && !row.isCompactSummary && (row.origin?.kind ?? "human") === "human" && !text.startsWith("<local-command");

/** Turns one line of a session into events. With `content`, prompts, answers and results come along. */
export function parseRow(row: unknown, file = MAIN, content = false): TraceEvent[] {
  if (!isObject(row)) return [];
  const events: TraceEvent[] = [];
  const agent: string = row.agentId || file;
  const emit = (event: Emit, text?: unknown) =>
    events.push({ ...event, agent, ts: row.timestamp ?? "", ...(content && text != null && { text: clip(text) }) } as TraceEvent);
  const start = (id: string, call: Json, llm?: string) => {
    const name: string = call.name || "?";
    emit({ kind: "tool_start", id, name, detail: describe(name, call.input), ...(llm && { llm }) }, call.input);
  };

  switch (row.type) {
    case "ai-title":
      emit({ kind: "title", title: String(row.aiTitle ?? "") });
      break;
    case "api-request":
      emit({ kind: "llm_start" });
      break;
    case "call-started":
      if (row.toolUseId) start(row.toolUseId, row);
      break;
    case "system":
      if (row.subtype === "turn_duration") emit({ kind: "turn_end" });
      if (row.subtype === "compact_boundary") {
        const data = row.compactMetadata ?? {};
        emit({ kind: "compact", trigger: data.trigger ?? "", before: data.preTokens ?? 0, after: data.postTokens ?? null });
      }
      break;
    case "assistant":
    case "user": {
      const message = row.message;
      if (!isObject(message)) break;
      const { blocks, texts } = textsOf(message);
      if (row.type === "assistant" && message.model !== "<synthetic>") {
        const usage = parseUsage(message.usage ?? {});
        const model: string = message.model || "?";
        const context = contextOf(usage);
        const split = parts(model, usage);
        const long = usage.write1h > 0 || (usage.write5m === 0 && usage.cacheRead > 0);
        const alternatives: Record<string, number> = {};
        for (const [name, full] of Object.entries(CHEAPER)) alternatives[name] = total(parts(full, usage))!;
        emit(
          {
            kind: "llm",
            id: message.id || row.uuid,
            model,
            context,
            cached: usage.cacheRead,
            output: usage.output,
            cost: total(split),
            parts: split,
            alternatives,
            ttl: long ? 60 : 5,
            cold: coldPrice(model, context, long),
          },
          texts.length ? texts.join("\n") : undefined,
        );
      }
      let result = false;
      for (const block of blocks) {
        const type: string = block.type ?? "";
        if (type === "tool_use" || type === "server_tool_use" || type === "mcp_tool_use") start(block.id, block, message.id);
        else if (type.endsWith("tool_result")) {
          result = true;
          const images = imagesOf(block.content);
          emit(
            {
              kind: "tool_end",
              id: block.tool_use_id,
              error: Boolean(block.is_error),
              size: sizeOf(block.content),
              ...(images && { images }),
              ...(isUnsettled(row, block) && { unsettled: true as const }),
            },
            block.content,
          );
        }
      }
      if (row.type === "assistant" && message.stop_reason === "end_turn") emit({ kind: "turn_end" });
      if (row.type === "user" && texts.length && !result) {
        const text = texts.join("\n");
        if (row.isMeta || row.isCompactSummary) break;
        if (text.startsWith("[Request interrupted")) emit({ kind: "turn_end" });
        else if (isHuman(row, text)) emit({ kind: "prompt", detail: cut(mask(oneLine(readable(text))), MAX_PROMPT) }, text);
      }
      break;
    }
  }
  return events;
}

function subagentFiles(path: string): string[] {
  return walk(join(path.replace(/\.jsonl$/, ""), "subagents")).filter((f) => basename(f).startsWith("agent-"));
}

/** Follows a session and its sub-agents: poll() returns the new events. */
export class SessionTail {
  private offsets = new Map<string, number>();
  private metas = new Map<string, string>();
  private first = true;

  private readonly path: string;
  private readonly content: boolean;

  constructor(path: string, content = false) {
    this.path = path;
    this.content = content;
  }

  private read(file: string, agent: string): TraceEvent[] {
    let offset = this.offsets.get(file) ?? 0;
    const size = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    if (size < offset) offset = 0;
    if (size === offset) return [];
    const data = readBytes(file, offset);
    // The last line may still be being written: wait for it.
    const complete = data.subarray(0, data.lastIndexOf(10) + 1);
    this.offsets.set(file, offset + complete.length);
    const events: TraceEvent[] = [];
    for (const line of linesOf(complete)) events.push(...parseRow(parseJson(line.toString()), agent, this.content));
    return events;
  }

  private meta(file: string, agent: string): TraceEvent[] {
    const path = file.replace(/\.jsonl$/, ".meta.json");
    const found = statSync(path, { throwIfNoEntry: false });
    // The size too: on Windows, two changes in a row can have the same time.
    const stamp = found ? `${found.mtimeMs} ${found.size}` : "";
    if (!stamp || this.metas.get(agent) === stamp) return [];
    const meta = readObject(path);
    this.metas.set(agent, stamp);
    const event: TraceEvent = { kind: "agent", agent, ts: "", type: meta.agentType || "agent", parentTool: meta.toolUseId ?? null };
    if (this.content && meta.description) event.text = clip(meta.description);
    return meta.finished ? [event, { kind: "turn_end", agent, ts: "" }] : [event];
  }

  poll(): TraceEvent[] {
    const events: TraceEvent[] = [];
    const after: TraceEvent[] = [];
    const agents = subagentFiles(this.path).filter((f) => f.endsWith(".jsonl"));
    for (const file of [this.path, ...agents]) {
      const agent = file === this.path ? MAIN : basename(file).slice("agent-".length, -".jsonl".length);
      events.push(...this.read(file, agent));
      if (agent !== MAIN) after.push(...this.meta(file, agent));
      const stamp = this.first ? mtime(file) : 0;
      if (stamp && Date.now() - stamp > STALE_MS) after.push({ kind: "turn_end", agent, ts: "" });
    }
    if (this.first) events.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
    this.first = false;
    return events.concat(after);
  }
}

/** Beyond this, a browser struggles to show the text. */
const MAX_CALL_TEXT = 400_000;

/** Input and output of one call, looked for in the conversation and its sub-agents; null when it is not there. */
export function readCall(path: string, id: string, hideSecrets = true): CallText | null {
  const show = (name: string, value: unknown): string => {
    const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    const safe = hideSecrets ? maskNamed(name, text) : text;
    return safe.length <= MAX_CALL_TEXT ? safe : `${cut(safe, MAX_CALL_TEXT)} […]`;
  };
  let found = null as CallText | null;
  const quoted = JSON.stringify(id);
  for (const file of [path, ...subagentFiles(path).filter((f) => f.endsWith(".jsonl"))]) {
    for (const line of linesOf(readBytes(file))) {
      if (!line.includes(quoted)) continue;
      const row = parseJson(line.toString());
      if (!isObject(row)) continue;
      const blocks = isObject(row.message) ? textsOf(row.message).blocks : [];
      const start = row.type === "call-started" && row.toolUseId === id ? row : blocks.find((b) => b.id === id);
      if (start) {
        const input = isObject(start.input) ? Object.entries(start.input) : [];
        const fields = input.filter(([, value]) => value !== undefined && value !== null && value !== "");
        found = {
          output: null,
          error: false,
          images: 0,
          ...found,
          name: String(start.name || "?"),
          input: fields.map(([name, value]) => ({ name, text: show(name, value) })),
        };
      }
      const end = blocks.find((b) => b.tool_use_id === id);
      if (end)
        found = {
          name: "?",
          input: [],
          ...found,
          output: show("", textsOf(end).texts.join("\n")),
          error: Boolean(end.is_error),
          images: imagesOf(end.content),
        };
    }
    if (found) return found;
  }
  return null;
}

/** Changes as soon as the session or one of its sub-agents writes. */
export const sessionStamp = (path: string): number => Math.max(mtime(path), ...subagentFiles(path).map(mtime));
