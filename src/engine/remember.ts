/**
 * Things worth remembering, noticed by Claude during a conversation: for one project, or for all of them.
 * They wait here until the user accepts them; improvements.ts then adds the line to CLAUDE.md, and can undo it.
 */
import { createHash } from "node:crypto";
import type { Locale } from "../shared/locale.ts";
import type { PlannedFinding } from "../shared/types.ts";
import { mask, oneLine } from "./describe.ts";
import { dirname, exists, isFolder, isInside, join, type Paths, parseJson, readText, resolve, writeFile } from "./files.ts";
import { Refused } from "./improvements.ts";

export const SCOPES = ["project", "global"] as const;
export type MemoryScope = (typeof SCOPES)[number];

interface Note {
  scope: MemoryScope;
  /** File to complete, as shown to the user. */
  path: string;
  text: string;
}

/** Memory is read again in every conversation: one short sentence each. */
const MAX_TEXT = 300;
const MAX_NOTES = 20;
const file = (paths: Paths) => join(paths.data, "notes.json");
/** The same sentence can wait for two projects. */
const ruleOf = ({ path, text }: Note) =>
  `memory:${createHash("sha256")
    .update(JSON.stringify([path, text]))
    .digest("hex")
    .slice(0, 8)}`;
const lineOf = (text: string) => `- ${text}`;

function readNotes(paths: Paths): Note[] {
  const data = parseJson(readText(file(paths)) ?? "");
  return Array.isArray(data) ? data : [];
}
const save = (paths: Paths, notes: Note[]) => writeFile(file(paths), `${JSON.stringify(notes, null, 2)}\n`);

/** CLAUDE.md of the project that holds this folder: the root of its git repository, or the folder itself. */
function projectFile(folder: string, paths: Paths, { t }: Locale): string {
  const start = resolve(paths.full(folder));
  if (!isFolder(start)) throw new Refused(t(`Dossier introuvable : ${folder}`, `Folder not found: ${folder}`));
  if (isInside(paths.home, start) || isInside(start, paths.claude))
    throw new Refused(t("Ce dossier n'est pas un projet : indique le bon dossier", "This folder is not a project: give the right folder"));
  let root = start;
  while (!exists(join(root, ".git")) && dirname(root) !== root) root = dirname(root);
  return paths.short(join(exists(join(root, ".git")) && !isInside(paths.home, root) ? root : start, "CLAUDE.md"));
}

/** Keeps a suggestion; nothing changes in Claude Code before the user accepts it. */
export function suggest(scope: string | undefined, words: string, folder: string, paths: Paths, l: Locale): PlannedFinding {
  const { t } = l;
  const known = SCOPES.find((s) => s === scope);
  if (!known) throw new Refused(t("Portée inconnue : project ou global", "Unknown scope: project or global"));
  const text = oneLine(words).replace(/^[-*#>\s]+/, "");
  if (!text) throw new Refused(t("Écris la phrase à retenir", "Write the sentence to remember"));
  if (text.length > MAX_TEXT)
    throw new Refused(t(`Trop long : ${MAX_TEXT} caractères au plus`, `Too long: ${MAX_TEXT} characters at most`));
  if (mask(text) !== text)
    throw new Refused(
      t("Cela ressemble à un secret : il ne doit pas aller en mémoire", "This looks like a secret: it must not go into memory"),
    );
  const path = known === "global" ? paths.short(join(paths.claude, "CLAUDE.md")) : projectFile(folder, paths, l);
  if ((readText(paths.full(path)) ?? "").split("\n").includes(lineOf(text)))
    throw new Refused(t(`Déjà dans ${path}`, `Already in ${path}`));
  // Another scope replaces the first suggestion; the same sentence for another project is kept.
  const others = readNotes(paths).filter((n) => n.text !== text || (known === "project" && n.scope === "project" && n.path !== path));
  if (others.length >= MAX_NOTES)
    throw new Refused(t("Trop de propositions en attente : traite-les d'abord", "Too many suggestions waiting: deal with them first"));
  const note = { scope: known, path, text };
  save(paths, [...others, note]);
  return findingOf(note, l);
}

/** Forgets a suggestion, by its rule. */
export function forget(rule: string, paths: Paths): void {
  save(
    paths,
    readNotes(paths).filter((n) => ruleOf(n) !== rule),
  );
}

function findingOf(note: Note, { t }: Locale): PlannedFinding {
  const { scope, path, text } = note;
  const everywhere = scope === "global";
  return {
    id: null,
    rule: ruleOf(note),
    level: "tip",
    kind: "memory",
    category: "memory",
    action: everywhere
      ? t("Retenir pour tous tes projets", "Remember for all your projects")
      : t("Retenir pour ce projet", "Remember for this project"),
    title: text.replace(/[.\s]+$/, ""),
    evidence: t("Remarqué par Claude pendant une conversation.", "Noticed by Claude during a conversation."),
    advice: everywhere
      ? t(
          "Claude lira cette ligne au début de chaque conversation, dans tous tes projets.",
          "Claude will read this line at the start of every conversation, in all your projects.",
        )
      : t(
          "Claude lira cette ligne au début de chaque conversation de ce projet. Si le fichier est partagé dans Git, tes collègues l'auront aussi.",
          "Claude will read this line at the start of every conversation of this project. If the file is shared in Git, your colleagues will get it too.",
        ),
    solution: { label: t("Ligne à ajouter", "Line to add"), code: lineOf(text), path, mode: "append" },
    saving: null,
    target: note.path,
    effort: t("1 min", "1 min"),
    check: t(
      "Tape /memory dans une nouvelle conversation : le fichier doit y être.",
      "Type /memory in a new conversation: the file must be listed.",
    ),
  };
}

export const noteFindings = (paths: Paths, l: Locale): PlannedFinding[] => readNotes(paths).map((note) => findingOf(note, l));

/** Words that announce a lasting instruction. Kept strict: "ça marche toujours pas" is not one. */
const LASTING = [
  /à partir de maintenant|désormais|dorénavant|la prochaine fois|souviens-toi|retiens (bien )?que|n['’]oublie (pas|jamais)/i,
  /(fais|utilise|réponds|mets|lance|écris|demande|vérifie|parle|il faut|tu dois) (moi )?toujours(?! pas)/i,
  /(^|[.,;:!\n]\s*)(ne |n['’])\S+( \S+)? (plus )?jamais/i,
  /\bfrom now on\b|\bnext time\b|\bremember (that|to)\b|\bdon['’]t (ever|forget)\b/i,
  /(^|[.,;:!\n]\s*)(please )?(always|never) \w+/i,
];
const MAX_MESSAGE = 1500;

export const isLasting = (message: string): boolean => message.length <= MAX_MESSAGE && LASTING.some((pattern) => pattern.test(message));
