/** Finds and starts the `claude` command, on macOS, Linux and Windows. */
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { delimiter } from "node:path";
import { isFile, join } from "./files.ts";

const WINDOWS = process.platform === "win32";
/** Variables of a parent Claude Code session or of an editor, not to be passed on. */
const PARENT_ENV = new Set([
  "ELECTRON_RUN_AS_NODE", // set by the editor extension; would break the editors that Claude opens
  "CLAUDECODE",
  "CLAUDE_PID",
  "CLAUDE_EFFORT",
  "CLAUDE_CODE_ENTRYPOINT",
  "CLAUDE_CODE_MESSAGING_SOCKET",
  "CLAUDE_CODE_MESSAGING_TOKEN",
  "CLAUDE_CODE_EXECPATH",
  "CLAUDE_CODE_SESSION_ID",
  "CLAUDE_CODE_CHILD_SESSION",
  "CLAUDE_CODE_SESSION_ATTENDED",
  "CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS",
  "CLAUDE_CODE_CHILD_NOTES_DIR",
]);

const childEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !PARENT_ENV.has(k)));

export function findClaude(): string {
  const names = WINDOWS ? ["claude.exe", "claude.cmd"] : ["claude"];
  const folders = [...(process.env.PATH ?? "").split(delimiter).filter(Boolean), join(homedir(), ".local", "bin")];
  for (const name of names) {
    const found = folders.map((f) => join(f, name)).find(isFile);
    if (found) return found;
  }
  return "claude";
}

/** Starts Claude in its own group of processes, so that everything it started can be stopped with it. */
export function start(claude: string, args: string[], cwd: string): ChildProcessWithoutNullStreams {
  // A .cmd file needs a shell. Arguments never hold a text written by the user: those go through standard input.
  const shell = claude.endsWith(".cmd");
  return spawn(shell ? `"${claude}"` : claude, args, { cwd, env: childEnv(), detached: !WINDOWS, shell, windowsHide: true });
}

export function stopTree(
  child: { pid?: number | undefined; exitCode: number | null; signalCode: NodeJS.Signals | null },
  force = false,
): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (WINDOWS) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, force ? "SIGKILL" : "SIGTERM");
  } catch {
    // Already gone. macOS answers "not permitted" for a program that has just ended.
  }
}

/** Runs a short command to its end; null when it could not start or took too long. */
export function run(
  claude: string,
  args: string[],
  cwd: string,
  seconds: number,
  input = "",
): Promise<{ code: number; out: string; err: string } | null> {
  return new Promise((resolve) => {
    const child = start(claude, args, cwd);
    let [out, err] = ["", ""];
    const timer = setTimeout(() => {
      stopTree(child, true);
      resolve(null);
    }, seconds * 1000);
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      out += text;
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      err += text;
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, out, err });
    });
    child.stdin.on("error", () => undefined); // it may close its input before reading everything
    child.stdin.end(input);
  });
}
