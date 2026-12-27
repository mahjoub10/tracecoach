/** CLAUDE.md and MEMORY.md: too long, or noisy. */
import type { T } from "../../shared/locale.ts";
import { memoryIndex } from "../config.ts";
import { countLines, dirname, exists, join, readText, resolve } from "../files.ts";
import { MAX_SHOWN, placeRule, rule } from "./base.ts";

/** The start of MEMORY.md that Claude Code loads. */
const INDEX_LINES = 200;
const INDEX_SIZE = 25_000;
const SHOUT = /\b(IMPORTANT|CRITICAL|NEVER|ALWAYS|MUST|JAMAIS|TOUJOURS|OBLIGATOIRE|ATTENTION)\b/g;
const MAX_SHOUTS = 8;
/** A line of a drawn tree of folders. */
const TREE = /^\s*[│├└]/;
const MIN_TREE_LINES = 5;

placeRule("long_notes", ({ config, paths, l: { t } }) => {
  const path = memoryIndex(config.cwd, paths);
  const text = readText(path) ?? "";
  const lines = countLines(text);
  if (lines <= INDEX_LINES && text.length <= INDEX_SIZE) return null;
  return {
    level: "tip",
    kind: "memory",
    category: "memory",
    action: t("Raccourcir MEMORY.md", "Shorten MEMORY.md"),
    title: t("Une partie des notes de Claude n'est plus lue", "Part of Claude's notes is no longer read"),
    evidence: t(
      `${paths.short(path)} : ${lines} lignes. Claude Code ne charge que les 200 premières, ou 25 Ko.`,
      `${paths.short(path)}: ${lines} lines. Claude Code only loads the first 200, or 25 KB.`,
    ),
    advice: t(
      "Garde une ligne par sujet dans ce fichier, et les détails dans des notes à côté. Demande-le à Claude.",
      "Keep one line per topic in this file, and the details in notes next to it. Ask Claude to do it.",
    ),
  };
});

/** Why a file of instructions works badly, apart from its length. */
function noise(path: string, t: T): string[] {
  const text = (readText(path) ?? "").replace(/```[\s\S]*?```/g, (block) => (block.split("\n").some((l) => TREE.test(l)) ? block : ""));
  const missing = [...text.matchAll(/(?:^|\s)@((?:~\/|\.{0,2}\/)?[\w./-]+\.md)\b/g)]
    .map((m) => m[1]!)
    .filter((file) => !file.startsWith("~") && !exists(resolve(join(dirname(path), file))));
  const shouts = text.match(SHOUT)?.length ?? 0;
  return [
    ...(missing.length ? [t(`import introuvable (@${missing[0]})`, `import not found (@${missing[0]})`)] : []),
    ...(shouts >= MAX_SHOUTS
      ? [t(`${shouts} mots en majuscules (IMPORTANT, JAMAIS…)`, `${shouts} words in capitals (IMPORTANT, NEVER…)`)]
      : []),
    ...(text.split("\n").filter((l) => TREE.test(l)).length >= MIN_TREE_LINES
      ? [t("arborescence du projet, que Claude sait lire seul", "tree of the project, which Claude can read by itself")]
      : []),
  ];
}

rule("noisy_memory", ({ config, paths, l: { t } }) => {
  const found = Object.keys(config.claudeMd).flatMap((path) => {
    const problems = noise(path, t);
    return problems.length ? [`${paths.short(path)} : ${problems.join(", ")}`] : [];
  });
  if (!found.length) return null;
  return {
    level: "tip",
    kind: "memory",
    category: "memory",
    action: t("Nettoyer les instructions", "Clean up the instructions"),
    title: t("Des instructions encombrent la mémoire sans aider", "Some instructions fill the memory without helping"),
    evidence: found.slice(0, MAX_SHOWN).join(" ; "),
    advice: t(
      "Une phrase simple suffit aux modèles actuels. Une règle qui ne souffre aucune exception va dans un hook ou un refus (permissions.deny). Cette commande cherche aussi les contradictions et les fichiers disparus, et te propose des corrections.",
      "A plain sentence is enough for current models. A rule without exception goes in a hook or a refusal (permissions.deny). This command also looks for contradictions and missing files, and offers corrections.",
    ),
    solution: { label: t("À taper dans Claude Code", "To type in Claude Code"), code: "/doctor prompt-audit", path: null, mode: null },
  };
});
