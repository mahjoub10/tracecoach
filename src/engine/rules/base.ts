/** What a rule is, and the register where it signs up. */
import type { Locale } from "../../shared/locale.ts";
import type { Finding } from "../../shared/types.ts";
import { type ClaudeConfig, unique } from "../config.ts";
import { join, type Paths } from "../files.ts";
import type { Group, Stats } from "../stats.ts";

export interface Situation {
  stats: Stats;
  config: ClaudeConfig;
  /** The same, folder by folder: what is true in one is not always in another. */
  groups: Group[];
  paths: Paths;
  l: Locale;
}
export type Check = (
  now: Situation,
) => (Omit<Finding, "rule" | "solution" | "saving" | "target"> & Partial<Pick<Finding, "solution" | "saving" | "target">>) | null;

export interface Rule {
  id: string;
  check: Check;
  /** On everything at once, on each conversation, or once for each working folder. */
  on: "all" | "conversation" | "folder";
}
export const RULES: Rule[] = [];

export const rule = (id: string, check: Check): void => void RULES.push({ id, check, on: "all" });
export const folderRule = (id: string, check: Check): void => void RULES.push({ id, check, on: "conversation" });
export const placeRule = (id: string, check: Check): void => void RULES.push({ id, check, on: "folder" });

/** Path of a file of the user's Claude folder, as shown to them. */
export const inClaude = (paths: Paths, file: string): string => `${paths.short(paths.claude)}/${file}`;

/** Settings files of a `.claude` folder. */
export const settingsOf = (folder: string): string[] => [join(folder, "settings.json"), join(folder, "settings.local.json")];

/** The `.claude` folders that count in a project: the one of the user, and its own. */
export const claudeFolders = ({ paths, config }: Situation): string[] => unique([paths.claude, join(config.cwd, ".claude")]);

/** Items shown in a finding; the others are only counted. */
export const MAX_SHOWN = 6;
