/** `fix`, `accept ID`, `undo ID`: improvements to install or to remove. */
import type { Locale } from "../shared/locale.ts";
import type { PlannedFinding } from "../shared/types.ts";
import { type Desk, pendingFixes, say, waitingNotes } from "./context.ts";

const codeBlock = (code: string) => `~~~\n${code}\n~~~`;

/** What an improvement writes, and why. */
function describeFix({ id, action, title, evidence, solution }: PlannedFinding, l: Locale): string[] {
  const { t } = l;
  const { path, code, also } = solution!;
  return [
    `## ${action} (${t("identifiant", "identifier")} ${id})`,
    say(l, t("Pourquoi", "Why"), `${title}. ${evidence}`),
    say(l, t("Cible", "Target"), path ?? "claude mcp"),
    codeBlock(code),
    ...(also ? [say(l, t("Et une ligne dans", "And one line in"), also.path), codeBlock(also.code)] : []),
  ];
}

export async function fix(desk: Desk): Promise<string> {
  const { improvements, l } = desk;
  const { t } = l;
  const lines = (await pendingFixes(desk)).filter((f) => f.id).flatMap((f) => describeFix(f, l));
  const installed = improvements.list(l).map((e) => `${e.action} (${e.id})`);
  return [
    ...(lines.length ? lines : [t("Aucune correction à installer.", "No fix to install.")]),
    say(l, t("Déjà installées", "Already installed"), installed.join(", ") || t("aucune", "none")),
  ].join("\n");
}

export async function accept(desk: Desk): Promise<string> {
  const { improvements, l, words } = desk;
  const [id] = words;
  const installed = (text: string) => say(l, l.t("Installé", "Installed"), text);
  // Accepting a memory does not need the conversations to be read again.
  const notes = waitingNotes(desk);
  if (notes.some((f) => f.id === id)) {
    const { action, path } = await improvements.accept(notes, id, l);
    return installed(`${action} (${path})`);
  }
  return installed((await improvements.accept(await pendingFixes(desk), id, l)).action);
}

export async function undo({ improvements, l, words: [id = ""] }: Desk): Promise<string> {
  await improvements.undo(id, l);
  return l.t("Annulé.", "Undone.");
}
