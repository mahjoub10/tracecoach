/** `remember SCOPE TEXT`, `forget ID`: lines of memory suggested by Claude, waiting for the user. */
import { Refused } from "../engine/improvements.ts";
import { forget, suggest } from "../engine/remember.ts";
import { type Desk, waitingNotes } from "./context.ts";

/** Called by Claude when it notices something that should last. */
export function remember(desk: Desk): string {
  const { paths, l, folder } = desk;
  const { t } = l;
  const [scope, ...text] = desk.words;
  // After a suggestion, shows this one only; otherwise all those that wait.
  const added = scope ? suggest(scope, text.join(" "), folder, paths, l) : null;
  const waiting = waitingNotes(desk).filter((f) => !added || f.rule === added.rule);
  if (!waiting.length) return t("Rien en attente.", "Nothing waiting.");
  return [
    t("En attente de l'accord de l'utilisateur, rien n'est encore écrit :", "Waiting for the user's agreement, nothing is written yet:"),
    ...waiting.map((f) => `- ${f.id} | ${f.action} | ${f.solution!.path} | ${f.title}`),
  ].join("\n");
}

export function forgetNote(desk: Desk): string {
  const { t } = desk.l;
  const note = waitingNotes(desk).find((f) => f.id === desk.words[0]);
  if (!note) throw new Refused(t("Proposition inconnue", "Unknown suggestion"));
  forget(note.rule, desk.paths);
  return t("Proposition retirée.", "Suggestion removed.");
}
