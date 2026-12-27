/** What Claude Code announces to the model in its transcripts: tools, skills, built-in sub-agents and MCP servers. */
import { isObject, type Json, parseJson } from "../files.ts";
import { linesOf, memo, readBytes } from "../jsonl.ts";
import { sessionPaths } from "../sessions.ts";

type Kind = "tool" | "skill" | "agent" | "server" | "stopHook";
/** Name -> description. For "stopHook": one run -> its duration in milliseconds. */
export type Announced = Record<Kind, Map<string, string>>;

const MARKS = ['"attachment"', '"api-request-shape"', '"stop_hook_summary"'];
const empty = (): Announced => ({ tool: new Map(), skill: new Map(), agent: new Map(), server: new Map(), stopHook: new Map() });

function add(found: Announced, kind: Kind, names: string[] = [], lines: string[] = []): void {
  const texts = new Map(
    lines
      .filter((line) => line.includes(": "))
      .map((line) => {
        const text = line.replace(/^- /, "");
        return [text.slice(0, text.indexOf(": ")), text.slice(text.indexOf(": ") + 2)];
      }),
  );
  for (const name of names) found[kind].set(name, texts.get(name) || found[kind].get(name) || "");
}

function readRow(found: Announced, row: Json): void {
  if (row.type === "api-request-shape") {
    for (const tool of row.shape?.tools ?? []) if (tool.name) found.tool.set(tool.name, tool.description ?? "");
  } else if (row.subtype === "stop_hook_summary") {
    const spent = (row.hookInfos ?? []).reduce((n: number, h: Json) => n + (h.durationMs || 0), 0);
    found.stopHook.set(row.uuid ?? String(found.stopHook.size), String(spent));
  } else if (row.type === "attachment" && isObject(row.attachment)) {
    const data = row.attachment;
    switch (data.type) {
      case "deferred_tools_delta":
        add(found, "tool", data.addedNames, data.addedLines);
        for (const tool of data.surfacedDefinitions ?? []) found.tool.set(tool.name, tool.definition?.description ?? "");
        break;
      case "skill_listing":
        add(found, "skill", data.names, (data.content ?? "").split("\n"));
        break;
      case "agent_listing_delta":
        add(found, "agent", data.builtInTypes, data.addedLines);
        break;
      case "mcp_instructions_delta":
        add(found, "server", data.addedNames);
        break;
    }
  }
}

const announcedIn = memo((path): Announced => {
  const found = empty();
  for (const line of linesOf(readBytes(path))) {
    if (!MARKS.some((mark) => line.includes(mark))) continue;
    const row = parseJson(line.toString());
    if (isObject(row)) readRow(found, row);
  }
  found.tool.delete("DeferredToolPlaceholder");
  return found;
});

/** Announcements of all sessions; the most recent one wins. */
export function catalog(root: string): Announced {
  const all = empty();
  for (const path of [...sessionPaths(root).values()].reverse()) {
    const found = announcedIn(path);
    for (const kind of Object.keys(found) as Kind[]) {
      for (const [name, text] of found[kind]) all[kind].set(name, text || all[kind].get(name) || "");
    }
  }
  return all;
}
