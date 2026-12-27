/** Short texts to show: what a call does, with recognisable secrets hidden. */
import { homedir } from "node:os";
import { cut, isObject } from "./files.ts";

const MAX_TEXT = 2000;

/** Any value as text, shortened when it is long. */
export const clip = (value: unknown): string => {
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return text.length <= MAX_TEXT ? text : `${cut(text, MAX_TEXT)} […]`;
};
export const oneLine = (text: string): string => text.trim().split(/\s+/).join(" ");

/** Names have a maximum length: without it, a long line without spaces would take minutes to read. */
const SECRETS: [RegExp, string][] = [
  [
    /([\w-]{0,40}(?:password|passwd|secret|token|api[_-]?key|credential)[\w-]{0,40}["']?\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s"'&;|]+)/gi,
    "$1***",
  ],
  [/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, "$1 ***"],
  [/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, "$1***@"],
  [/\b(?:sk-|sk_|pk-|gh[pousr]_|github_pat_|xox[abprs]-|glpat-|AKIA|AIza)[\w-]{8,}/g, "***"],
];

/** Hides recognisable secrets. A useful help, not a guarantee. */
export const mask = (text: string): string => SECRETS.reduce((out, [pattern, by]) => out.replace(pattern, by), text);

const SECRET_NAME = /password|passwd|secret|token|api[_-]?key|credential/i;
/** The same for a named value: here the name says that all of it is secret. */
export const maskNamed = (name: string, text: string): string => (SECRET_NAME.test(name) ? "***" : mask(text));

/** What sums up each tool best. Never the content of files nor prompts. */
const MAIN_FIELDS: Record<string, string[]> = {
  Bash: ["command"],
  Read: ["file_path"],
  Write: ["file_path"],
  Edit: ["file_path"],
  NotebookEdit: ["notebook_path"],
  Grep: ["pattern", "path"],
  Glob: ["pattern", "path"],
  WebFetch: ["url"],
  WebSearch: ["query"],
  web_search: ["query"],
  Skill: ["skill", "args"],
  ToolSearch: ["query"],
  Agent: ["subagent_type", "description"],
  Task: ["subagent_type", "description"],
};

/** Says what a call does: command, file, search, MCP parameters… */
export function describe(name: string, data: unknown): string {
  if (!isObject(data)) return "";
  const fields = MAIN_FIELDS[name];
  let text: string;
  if (fields) {
    text = fields
      .filter((f) => data[f])
      .map((f) => String(data[f]))
      .join(" · ");
    if (name === "Read" && data.offset) text += ` (@${data.offset})`;
  } else if (name.startsWith("mcp__")) {
    text = Object.entries(data)
      .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
      .join(" · ");
  } else {
    text = Object.keys(data).join(", "); // unknown tool: names of the parameters only
  }
  return clip(mask(text).replaceAll(homedir(), "~"));
}
