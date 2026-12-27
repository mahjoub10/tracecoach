/** Rough reading of shell commands: enough to count and recognise them, not a real parser. */

const EXPLORE = ["ls", "cat", "head", "tail", "grep", "rg", "find", "tree", "wc", "file", "stat", "du", "which"];
export const EXPLORE_COMMANDS = new Set(EXPLORE);
/** Commands too ordinary to deserve a skill. */
const PLAIN = new Set([
  ...EXPLORE,
  "cd",
  "echo",
  "sleep",
  "export",
  "set",
  "mkdir",
  "cp",
  "mv",
  "rm",
  "sed",
  "awk",
  "sort",
  "uniq",
  "for",
  "do",
  "done",
  "if",
  "then",
  "fi",
  "while",
  "wait",
  "kill",
  "pkill",
  "true",
  "exit",
  "exec",
  "date",
  "tr",
  "cut",
  "xargs",
  "ps",
  "printf",
  "touch",
  "pwd",
  "test",
  "else",
  "chmod",
  "open",
  "break",
  "in",
  "python",
  "python3",
  "node",
  "curl",
  "bash",
  "sh",
  "source",
  "uptime",
  "tee",
]);
const WITH_SUBCOMMAND = new Set(["git", "docker", "uv", "npm", "npx", "brew", "kubectl", "cargo", "go", "gh", "pnpm", "yarn", "mvn"]);

/** Splits a shell line into simple commands; here-documents and quoted texts are dropped. */
export function splitCommands(text: string): string[] {
  return text
    .replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?(?:\n\1\b|$(?![\s\S]))/g, "")
    .replace(/'[^']*'|"[^"]*"/g, "''")
    .split(/&&|\|\||[;|\n&]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export const wordsOf = (command: string): string[] => command.trim().split(/\s+/).filter(Boolean);

/** "git status -s" -> "git status"; null when the command is too ordinary. */
export function signature(command: string): string | null {
  const words = wordsOf(command).filter((w) => !/^\w+=/.test(w));
  if (!words[0] || !/^[\w./~-]+$/.test(words[0])) return null;
  const name = words[0].split("/").at(-1)!;
  // A single letter is a function of a script, not a real program.
  if (PLAIN.has(name) || !/^[a-z][\w.-]/.test(name)) return null;
  if (!WITH_SUBCOMMAND.has(name)) return name;
  const sub = words.slice(1).find((w) => /^[a-z][\w-]*$/.test(w));
  return sub ? `${name} ${sub}` : null;
}

/** Splits like a shell would, for the commands written by this tool. */
export const argumentsOf = (command: string): string[] =>
  [...command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!);
