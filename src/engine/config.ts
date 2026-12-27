/** The Claude Code configuration that applies to a folder: names and numbers, never secret values. */
import type { ConfigView } from "../shared/types.ts";
import { basename, countLines, dirname, join, list, type Paths, readObject, readText, walk } from "./files.ts";
import { type Coverage, envCoverage, type Refusals, weakest } from "./permissions.ts";

export const DEFAULT_RETENTION = 30;

export interface ClaudeConfig extends Omit<ConfigView, "deny"> {
  deny: string[];
  /** Whether the refusals protect the `.env` files from being read. */
  env: Coverage;
  statusLine: boolean;
  /** Days before old conversations are deleted; null = default value. */
  retention: number | null;
}

export const publicConfig = ({ statusLine: _, retention: __, env: ___, ...config }: ClaudeConfig): ConfigView => ({
  ...config,
  deny: config.deny.length,
});

export const unique = <V>(values: V[]): V[] => [...new Set(values)];

/** The folder and all its parents. */
function parentsOf(folder: string): string[] {
  const up = dirname(folder);
  return up === folder ? [folder] : [folder, ...parentsOf(up)];
}

/** CLAUDE.md files loaded at start: the global one, the folder and its parents. */
export function claudeMdFiles(cwd: string, paths: Paths): Record<string, number> {
  const files = [
    join(paths.claude, "CLAUDE.md"),
    ...parentsOf(cwd).flatMap((f) => [join(f, "CLAUDE.md"), join(f, ".claude", "CLAUDE.md"), join(f, "CLAUDE.local.md")]),
  ];
  const found: Record<string, number> = {};
  for (const file of unique(files)) {
    const text = readText(file);
    if (text !== null) found[file] = countLines(text);
  }
  return found;
}

/** Instructions of .claude/rules without a filter: loaded in every session, like CLAUDE.md. */
const openRules = (folder: string): string[] =>
  walk(join(folder, "rules")).filter((p) => p.endsWith(".md") && !/^---\n[\s\S]*?^paths:/m.test(readText(p) ?? ""));

/** Name of the folder where Claude Code keeps the sessions of `cwd`. */
const projectSlug = (cwd: string): string => cwd.replace(/[^A-Za-z0-9]/g, "-");

/** Index of the notes that Claude keeps on a project. */
export const memoryIndex = (cwd: string, paths: Paths): string => join(paths.projects, projectSlug(cwd), "memory", "MEMORY.md");

export function loadConfig(cwd: string, paths: Paths): ClaudeConfig {
  const project = join(cwd, ".claude");
  const folders = unique([paths.claude, project]);
  const config: ClaudeConfig = {
    cwd,
    claudeMd: {
      ...claudeMdFiles(cwd, paths),
      ...Object.fromEntries(folders.flatMap(openRules).map((p) => [p, countLines(readText(p) ?? "")])),
    },
    agents: {},
    hooks: [],
    allow: 0,
    deny: [],
    env: "unconfirmed",
    mode: "default",
    statusLine: false,
    retention: null,
    memories: list(join(paths.projects, projectSlug(cwd), "memory")).filter((f) => f.name.endsWith(".md") && f.name !== "MEMORY.md").length,
    skills: unique(
      folders
        .flatMap((f) => walk(join(f, "skills")))
        .filter((p) => basename(p) === "SKILL.md")
        .map((p) => basename(dirname(p))),
    ).sort(),
    mcp: [],
  };
  for (const file of folders.flatMap((f) => walk(join(f, "agents"))).filter((p) => p.endsWith(".md"))) {
    config.agents[basename(file, ".md")] = /^model:\s*(\S+)/m.exec((readText(file) ?? "").slice(0, 2000))?.[1] ?? "inherit";
  }
  const files = unique([join(paths.claude, "settings.json"), join(project, "settings.json"), join(project, "settings.local.json")]);
  const refusals: Refusals[] = [];
  for (const file of files) {
    const settings = readObject(file);
    const permissions = settings.permissions ?? {};
    config.hooks = unique([...config.hooks, ...Object.keys(settings.hooks ?? {})]);
    config.allow += (permissions.allow ?? []).length;
    const deny = Array.isArray(permissions.deny) ? permissions.deny.filter((r: unknown) => typeof r === "string") : [];
    config.deny.push(...deny);
    refusals.push({ deny, root: dirname(file) === paths.claude ? paths.claude : cwd });
    config.mode = permissions.defaultMode || config.mode;
    config.statusLine ||= Boolean(settings.statusLine);
    config.retention = settings.cleanupPeriodDays ?? config.retention;
  }
  config.env = envCoverage(refusals, cwd, paths.home);
  const state = readObject(paths.state);
  const servers = [state, state.projects?.[cwd] ?? {}, readObject(join(cwd, ".mcp.json"))];
  config.mcp = unique(servers.flatMap((s) => Object.keys(s.mcpServers ?? {}))).sort();
  return config;
}

/** Gathers the configuration of several folders; the first one is the reference folder. */
export function mergeConfigs(configs: ClaudeConfig[]): ClaudeConfig {
  const [first, ...others] = configs;
  if (!first) throw new Error("no configuration");
  return others.reduce<ClaudeConfig>(
    (all, c) => ({
      cwd: all.cwd,
      claudeMd: { ...all.claudeMd, ...c.claudeMd },
      agents: { ...all.agents, ...c.agents },
      memories: all.memories + c.memories,
      allow: Math.max(all.allow, c.allow),
      skills: unique([...all.skills, ...c.skills]),
      mcp: unique([...all.mcp, ...c.mcp]),
      hooks: unique([...all.hooks, ...c.hooks]),
      deny: unique([...all.deny, ...c.deny]),
      env: weakest([all.env, c.env]),
      mode: c.mode === "bypassPermissions" ? c.mode : all.mode,
      statusLine: all.statusLine || c.statusLine,
      retention: all.retention ?? c.retention,
    }),
    first,
  );
}

/** Settings written by the user, read once for the whole computer. */
export function userRetention(paths: Paths): number | null {
  const days = readObject(join(paths.claude, "settings.json")).cleanupPeriodDays;
  return typeof days === "number" ? days : null;
}
