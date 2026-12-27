/** Finds the conversations of this computer: file, title, folder, date and summaries. */
import type { SessionInfo } from "../shared/types.ts";
import { mask } from "./describe.ts";
import { cut, isObject, list, parseJson } from "./files.ts";
import { linesOf, memo, mtime, readBytes } from "./jsonl.ts";
import { parseRow, textsOf } from "./transcripts.ts";

/** Bytes read at each end of a file to find its title and folder. */
const EDGE = 256_000;

/** "project/session" -> its file, most recent first. */
export function sessionPaths(root: string): Map<string, string> {
  const found = list(root)
    .filter((f) => f.folder)
    .flatMap((project) =>
      list(project.path)
        .filter((f) => f.name.endsWith(".jsonl") && !f.folder)
        .map((f) => ({ key: `${project.name}/${f.name.slice(0, -6)}`, path: f.path, time: mtime(f.path) })),
    );
  return new Map(found.sort((a, b) => b.time - a.time).map((f) => [f.key, f.path]));
}

/** "project/session" of a session known by its identifier only. */
export const sessionKey = (root: string, id: string): string | null =>
  id ? ([...sessionPaths(root).keys()].find((key) => key.endsWith(`/${id}`)) ?? null) : null;

/** Title given by Claude Code, otherwise the start of the first message. */
export const sessionTitle = memo((path) => {
  const lines = [...linesOf(readBytes(path, -EDGE))].reverse();
  for (const line of lines) {
    if (!line.includes('"ai-title"')) continue;
    const row = parseJson(line.toString());
    if (isObject(row) && row.type === "ai-title") return String(row.aiTitle ?? "");
  }
  for (const line of linesOf(readBytes(path, 0, EDGE))) {
    const prompt = line.includes('"user"') ? parseRow(parseJson(line.toString())).find((e) => e.kind === "prompt") : undefined;
    if (prompt?.kind === "prompt") return cut(prompt.detail, 60);
  }
  return "";
});

const folders = new Map<string, string>(); // the folder of a session never changes

/** Working folder of the session, read from its first lines. */
export function sessionCwd(path: string): string {
  const known = folders.get(path);
  if (known) return known;
  for (const line of linesOf(readBytes(path, 0, EDGE))) {
    if (!line.includes('"cwd"')) continue;
    const row = parseJson(line.toString());
    if (isObject(row) && typeof row.cwd === "string") {
      folders.set(path, row.cwd);
      return row.cwd;
    }
  }
  return "";
}

export function listSessions(root: string, limit = Infinity): SessionInfo[] {
  return [...sessionPaths(root)].slice(0, limit).map(([key, path]) => ({
    key,
    project: key.split("/")[0]!,
    title: sessionTitle(path),
    cwd: sessionCwd(path),
    modified: mtime(path) / 1000,
  }));
}

/** Summaries written by Claude Code when it compacted the conversation, oldest first. */
export function compactSummaries(path: string): string[] {
  const found: string[] = [];
  for (const line of linesOf(readBytes(path))) {
    if (!line.includes('"isCompactSummary":true')) continue;
    const row = parseJson(line.toString());
    if (isObject(row) && row.isCompactSummary && isObject(row.message))
      found.push(
        mask(
          textsOf(row.message)
            .texts.join("\n")
            .replace(/<system-reminder>[\s\S]*?<\/system-reminder>\s*/g, "\n"),
        ),
      );
  }
  return found;
}
