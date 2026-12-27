/** Gathers the conversations of this computer, with the configuration that applies to each. */
import { tmpdir } from "node:os";
import { setImmediate as breathe } from "node:timers/promises";
import type { SessionInfo } from "../shared/types.ts";
import { loadConfig } from "./config.ts";
import { dirname, isFolder, isInside, type Paths } from "./files.ts";
import { listSessions, sessionCwd, sessionPaths } from "./sessions.ts";
import { type Group, sessionStats } from "./stats.ts";

export interface Entry {
  info: SessionInfo;
  path: string;
  group: Group;
}

export const groupOf = (path: string, paths: Paths): Group => [sessionStats(path), loadConfig(sessionCwd(path) || paths.home, paths)];

/** Conversations, most recent first. The server keeps answering while a long history is being read. */
export async function entries(paths: Paths, limit = Infinity): Promise<Entry[]> {
  const files = sessionPaths(paths.projects);
  const found: Entry[] = [];
  for (const info of listSessions(paths.projects, limit)) {
    const path = files.get(info.key);
    if (!path) continue;
    found.push({ info, path, group: groupOf(path, paths) });
    await breathe();
  }
  return found;
}

const TEMPORARY = [tmpdir(), "/tmp", "/private/tmp", "/private/var/folders", "/var/folders"];

/** Projects of the past conversations, the latest first: neither deleted nor temporary. */
export const recentFolders = (paths: Paths): string[] =>
  [...new Set(listSessions(paths.projects).map((s) => s.cwd))].filter(
    (cwd) => cwd && isFolder(cwd) && (isInside(cwd, paths.home) || !TEMPORARY.some((folder) => isInside(cwd, folder))),
  );

/** Trials made in a temporary folder say nothing about habits. */
export const habits = (all: Entry[], paths: Paths): Entry[] =>
  all.filter(
    ({ group: [stats, config] }) =>
      stats.answers.size > 0 && (isInside(config.cwd, paths.home) || !TEMPORARY.some((folder) => isInside(config.cwd, folder))),
  );

/** Where this tool may start Claude or add a file: the home folder, and the folders where Claude Code was already used. */
export function isWorkFolder(path: string, paths: Paths): boolean {
  return isInside(path, paths.home) || listSessions(paths.projects).some(({ cwd }) => cwd && dirname(cwd) !== cwd && isInside(path, cwd));
}
