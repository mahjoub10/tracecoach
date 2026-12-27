/** Finds past conversations by what was said or run in them. */

import { setImmediate as breathe } from "node:timers/promises";
import type { SearchHit } from "../shared/types.ts";
import { describe, mask, oneLine } from "./describe.ts";
import { isObject, type Paths, parseJson } from "./files.ts";
import { linesOf, memo, readBytes } from "./jsonl.ts";
import { listSessions, sessionPaths } from "./sessions.ts";
import { isHuman, textsOf } from "./transcripts.ts";

interface Line {
  who: SearchHit["matches"][number]["who"];
  ts: string;
  text: string;
  folded: string;
}

const MAX_HITS = 30;
const MAX_MATCHES = 4;
const AROUND = 90;
const MAX_LINE = 8000;

/** Lower case, without accents. */
export const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What was written or run in a conversation; tool results are left out. */
const linesIn = memo((path): Line[] => {
  const found: Line[] = [];
  for (const raw of linesOf(readBytes(path))) {
    if (!raw.includes('"message"')) continue;
    const row = parseJson(raw.toString());
    if (!isObject(row) || !isObject(row.message) || (row.type !== "user" && row.type !== "assistant")) continue;
    const add = (who: Line["who"], source: string) => {
      const text = mask(oneLine(source.slice(0, MAX_LINE)));
      if (text) found.push({ who, ts: row.timestamp ?? "", text, folded: fold(text) });
    };
    const { blocks, texts } = textsOf(row.message);
    const text = texts.join("\n");
    if (row.type === "assistant") add("claude", text);
    else if (text && isHuman(row, text)) add("you", text);
    for (const b of blocks) if (b.type === "tool_use") add("tool", `${b.name}: ${describe(b.name, b.input)}`);
  }
  return found;
});

function excerpt(line: Line, word: string): string {
  const at = Math.max(0, line.folded.indexOf(word));
  const [from, to] = [Math.max(0, at - AROUND), at + word.length + AROUND];
  return (from ? "…" : "") + line.text.slice(from, to) + (to < line.text.length ? "…" : "");
}

/** Every word must appear in the conversation; lines holding most words come first. */
export async function search(paths: Paths, query: string): Promise<SearchHit[]> {
  const words = [...new Set(fold(query).split(/\s+/).filter(Boolean))];
  if (!words.length) return [];
  const files = sessionPaths(paths.projects);
  const hits: SearchHit[] = [];
  for (const info of listSessions(paths.projects)) {
    if (hits.length >= MAX_HITS) break;
    await breathe();
    const lines = linesIn(files.get(info.key)!);
    const title = fold(info.title);
    if (!words.every((w) => title.includes(w) || lines.some((l) => l.folded.includes(w)))) continue;
    const scored = lines.map((line) => ({ line, found: words.filter((w) => line.folded.includes(w)) })).filter((s) => s.found.length);
    const best = scored.sort((a, b) => b.found.length - a.found.length || (a.line.ts < b.line.ts ? 1 : -1)).slice(0, MAX_MATCHES);
    hits.push({
      key: info.key,
      title: info.title || lines.find((l) => l.who === "you")?.text.slice(0, 60) || "",
      cwd: info.cwd,
      modified: info.modified,
      resume: resumeCommand(info.key, info.cwd),
      matches: best.map(({ line, found }) => ({ who: line.who, ts: line.ts, text: excerpt(line, found[0]!) })),
    });
  }
  return hits;
}

/** Claude Code only finds a conversation again from its own folder. */
export const resumeCommand = (key: string, cwd: string): string =>
  `${cwd ? `cd "${cwd}" && ` : ""}claude --resume ${key.split("/").at(-1)}`;
