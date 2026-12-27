/** Sub-agents whose description is too long: it is present in every conversation. */
import { basename, join, parseJson, readText, walk } from "../files.ts";
import { header } from "../inventory/files.ts";
import { claudeFolders, placeRule } from "./base.ts";

/** About 15,000 tokens, where Claude Code warns; and a single description that is already a lot. */
const AGENTS_SIZE = 52_000;
const AGENT_SIZE = 1500;
/** Length of the description proposed instead. */
const SHORT_AGENT = 300;

/**
 * Same sub-agent with a short description: what it does and when to use it. The rest goes in the body, without repetitions.
 * null when the description is not written on a single line: better not to touch it.
 */
export function shorterAgent(text: string, title: string): string | null {
  const [, head, body] = /^---\r?\n([\s\S]*?)\r?\n---[^\S\n]*\r?\n?([\s\S]*)$/.exec(text) ?? [];
  const line = /^description:[ \t]*(\S.*)$/m.exec(head ?? "");
  if (!line || /^[|>'&*]/.test(line[1]!) || /^[ \t]+\S/.test(head!.slice(line.index + line[0].length + 1))) return null;
  const raw = line[1]!.trim();
  const full = raw.startsWith('"') ? parseJson(raw) : raw;
  if (typeof full !== "string") return null;
  const seen = new Set<string>();
  const parts = full.split(/(?<=[.!?]\s+)(?=\S)/).filter((p) => !seen.has(p.trim()) && seen.add(p.trim()));
  const when = parts.slice(1).find((p) => /\b(use|when|utiliser|quand|lorsque)\b/i.test(p)) ?? parts[1] ?? "";
  const flat = `${parts[0]!.trim()} ${when.trim()}`.replace(/\s+/g, " ").trim();
  const short = flat.length > SHORT_AGENT ? `${flat.slice(0, SHORT_AGENT).replace(/\s+\S*$/, "")}…` : flat;
  const changed = head!.replace(line[0], () => `description: ${JSON.stringify(short)}`);
  return `---\n${changed}\n---\n${body!.trimEnd()}\n\n## ${title}\n\n${parts.join("").trim()}\n`;
}

placeRule("heavy_agents", (now) => {
  const { paths } = now;
  const { t, number } = now.l;
  const files = claudeFolders(now).flatMap((f) => walk(join(f, "agents")));
  const agents = files
    .filter((p) => p.endsWith(".md"))
    .map((p) => ({ path: p, name: basename(p, ".md"), size: (header(p).description ?? "").length }));
  const long = agents.filter((a) => a.size > AGENT_SIZE);
  const total = agents.reduce((n, a) => n + a.size, 0);
  if (!long.length && total <= AGENTS_SIZE) return null;
  // One file at a time: once the first is accepted, the next one is proposed.
  const next = long
    .map((a) => ({ ...a, code: shorterAgent(readText(a.path) ?? "", t("Détails", "Details")) }))
    .find((a) => a.code !== null);
  return {
    level: "tip",
    kind: "subagent",
    category: "subagent_files",
    action: next
      ? t(`Raccourcir la description de ${next.name}`, `Shorten the description of ${next.name}`)
      : t("Raccourcir la description des sous-agents", "Shorten the description of the sub-agents"),
    title: t("Des sous-agents sont trop bavards", "Some sub-agents are too wordy"),
    target: next?.path ?? (long.length ? long : agents).map((a) => a.path).join("\n"),
    evidence:
      long.map((a) => t(`${a.name} : ${a.size} caractères`, `${a.name}: ${a.size} characters`)).join(", ") ||
      t(`${number(total / 3500)} k tokens de descriptions`, `${number(total / 3500)}k tokens of descriptions`),
    advice: t(
      "Leur description est présente dans chaque conversation, même quand ils ne servent pas. Garde une ou deux phrases ; le reste va dans le corps du fichier.",
      "Their description is present in every conversation, even when they are not used. Keep one or two sentences; the rest goes in the body of the file.",
    ),
    solution: next
      ? {
          label: t("Nouveau contenu du fichier", "New content of the file"),
          code: next.code!,
          path: paths.short(next.path),
          mode: "rewrite",
        }
      : null,
  };
});
