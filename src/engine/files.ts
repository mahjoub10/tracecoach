/** Small file helpers: a missing or broken file is a normal situation, never a crash. */
import { chmodSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

export type Json = Record<string, any>;

export const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/** For a file about to be changed: only a missing one gives null, any other error comes out. */
export function readStrict(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function readObject(path: string): Json {
  const data = parseJson(readText(path) ?? "");
  return isObject(data) ? data : {};
}

export const exists = (path: string): boolean => statSync(path, { throwIfNoEntry: false }) !== undefined;
export const isFolder = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
export const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

export function list(folder: string): { name: string; path: string; folder: boolean }[] {
  try {
    return readdirSync(folder, { withFileTypes: true })
      .map((e) => ({
        name: e.name,
        path: join(folder, e.name),
        folder: e.isDirectory() || (e.isSymbolicLink() && isFolder(join(folder, e.name))),
      }))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch {
    return [];
  }
}

/** Files of a folder and its sub-folders. A folder already open above is skipped: a link can lead back to it. */
export function walk(folder: string, above: string[] = []): string[] {
  if (!isFolder(folder)) return [];
  const real = realpathSync(folder);
  if (above.includes(real)) return [];
  return list(folder).flatMap((e) => (e.folder ? walk(e.path, [...above, real]) : [e.path]));
}

export const countLines = (text: string): number => text.split("\n").length - (text.endsWith("\n") || !text ? 1 : 0);

export function isInside(path: string, folder: string): boolean {
  const way = relative(folder, path);
  return way === "" || (!way.startsWith("..") && !isAbsolute(way));
}

/** Permissions of a file; private for one that does not exist yet. */
export const modeOf = (path: string): number => (statSync(path, { throwIfNoEntry: false })?.mode ?? 0o600) & 0o777;

/** Writes in one go: a power cut never leaves half a file. */
export function writeFile(path: string, text: string, mode = modeOf(path)): void {
  mkdirSync(dirname(path), { recursive: true });
  const draft = join(dirname(path), `.coach-${process.pid}-${Date.now()}`);
  try {
    writeFileSync(draft, text, { mode });
    chmodSync(draft, mode);
    renameSync(draft, path);
  } catch (error) {
    rmSync(draft, { force: true });
    throw error;
  }
}

/** Cuts without splitting an emoji. */
export const cut = (text: string, size: number): string =>
  text.length <= size
    ? text
    : Array.from(text.slice(0, size * 2))
        .slice(0, size)
        .join("");

/** Where things live on this computer. */
export class Paths {
  readonly home: string;
  readonly claude: string;
  /** Claude Code's own state: projects, user MCP servers. */
  readonly state: string;
  readonly projects: string;
  /** What this tool writes. */
  readonly data: string;

  constructor(home = homedir(), config = process.env.CLAUDE_CONFIG_DIR) {
    this.home = resolve(home);
    this.claude = config ? resolve(config) : join(this.home, ".claude");
    this.state = config ? join(this.claude, ".claude.json") : join(this.home, ".claude.json");
    this.projects = join(this.claude, "projects");
    this.data = join(this.home, ".tracecoach");
  }

  /** "/Users/me/x" -> "~/x", with forward slashes on every system. */
  short(path: string): string {
    const text = path === this.home ? "~" : isInside(path, this.home) ? join("~", relative(this.home, path)) : path;
    return text.replaceAll("\\", "/");
  }

  full(path: string): string {
    return path === "~" ? this.home : path.startsWith("~/") ? join(this.home, path.slice(2)) : path;
  }
}

export { basename, dirname, join, resolve };
