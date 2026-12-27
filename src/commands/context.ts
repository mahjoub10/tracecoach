/** What every command works with, and the few things several of them need. */
import { ask, summarize } from "../engine/account.ts";
import type { Paths } from "../engine/files.ts";
import { entries } from "../engine/history.ts";
import { Improvements } from "../engine/improvements.ts";
import { recordAccount } from "../engine/limits.ts";
import { noteFindings } from "../engine/remember.ts";
import { fullReport } from "../engine/report.ts";
import { sessionKey } from "../engine/sessions.ts";
import type { Locale } from "../shared/locale.ts";
import type { Account, Limit, PlannedFinding } from "../shared/types.ts";

/** Conversations read by the commands, the most recent ones. */
export const RECENT = 60;

export interface Context {
  paths: Paths;
  l: Locale;
  /** The `claude` program. */
  claude: string;
  /** Identifier of the current conversation, or "". */
  session: string;
  /** What follows the name of the command. */
  words: string[];
  /** Folder of the project to remember something for. */
  folder: string;
}

/** The context, completed with what is worked out only once. */
export interface Desk extends Context {
  /** Key of the current conversation among those of this computer. */
  current: string | null;
  improvements: Improvements;
}

export const openDesk = (context: Context): Desk => ({
  ...context,
  current: sessionKey(context.paths.projects, context.session),
  improvements: new Improvements(context.paths, context.claude),
});

/** "label : text", with the space that French wants. */
export const say = ({ t }: Locale, label: string, text: string | number): string => t(`${label} : ${text}`, `${label}: ${text}`);

/** Asks Claude Code for the limits, and writes them down for later. */
export async function readAccount({ claude, paths, l }: Desk): Promise<Account | null> {
  const found = summarize(await ask(claude, paths.home), l);
  if (found) recordAccount(paths, found);
  return found;
}

export function limitLine(row: Limit, l: Locale): string {
  const { t } = l;
  const used = l.percent(row.percent / 100);
  const reset = row.resetsAt
    ? new Date(row.resetsAt).toLocaleString(l.tag, { weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    : t("inconnue", "unknown");
  return t(`${row.label} : ${used} utilisés, remise à zéro ${reset}`, `${row.label}: ${used} used, resets ${reset}`);
}

/** Suggestions of memory still to accept, with their identifier. */
export const waitingNotes = ({ improvements, paths, l }: Desk): PlannedFinding[] => improvements.pending(noteFindings(paths, l), l);

/** Everything that could still be improved, suggestions of memory first. */
export async function pendingFixes({ improvements, paths, l, current }: Desk): Promise<PlannedFinding[]> {
  const read = await entries(paths, RECENT);
  const findings = read.length ? fullReport(read, paths, l, current).findings : [];
  return improvements.pending([...noteFindings(paths, l), ...findings.filter((f) => f.level !== "good")], l);
}
