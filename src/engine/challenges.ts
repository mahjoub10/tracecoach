/** Challenges: a habit to keep for a few conversations, checked in the transcripts. */
import type { Locale } from "../shared/locale.ts";
import type { ClaudeConfig } from "./config.ts";
import { join, type Paths, readObject, writeFile } from "./files.ts";
import { modelAdvice } from "./modelAdvice.ts";
import { count, type Group, type Stats } from "./stats.ts";

/** Successful conversations needed to win. */
const GOAL = 3;
/** A conversation of a single message proves nothing. */
const MIN_PROMPTS = 2;

export interface Challenge {
  name: string;
  title: string;
  how: string;
  won: (stats: Stats, config: ClaudeConfig) => boolean;
}
export interface Progress {
  title: string;
  how: string;
  played: number;
  won: number;
  goal: number;
  done: boolean;
}

export const challenges = (l: Locale): Challenge[] => {
  const { t } = l;
  return [
    {
      name: "context",
      title: t("Rester sous 100 000 tokens", "Stay under 100,000 tokens"),
      how: t("Tape /clear dès que tu changes de sujet.", "Type /clear as soon as you change topic."),
      won: (stats) => stats.main().every((a) => a.context < 100_000),
    },
    {
      name: "model",
      title: t("Pas de modèle puissant pour les petites demandes", "No powerful model for small requests"),
      how: t(
        "Lance une conversation en Haiku ou Sonnet pour les questions simples (claude --model haiku).",
        "Start a conversation on Haiku or Sonnet for simple questions (claude --model haiku).",
      ),
      won: (stats) => !modelAdvice(stats, l).some((r) => r.advice === "haiku"),
    },
    {
      name: "project",
      title: t("Lancer Claude dans le dossier du projet", "Start Claude in the project folder"),
      how: t(
        "Fais cd vers un projet qui a un CLAUDE.md, puis lance claude.",
        "Run cd to a project that has a CLAUDE.md, then start claude.",
      ),
      won: (_, config) => Object.keys(config.claudeMd).length > 0,
    },
    {
      name: "plan",
      title: t("Faire un plan avant de coder", "Make a plan before coding"),
      how: t("Commence par /plan, corrige le plan, puis accepte-le.", "Start with /plan, fix the plan, then accept it."),
      won: (stats) => [...stats.calls.values()].some((c) => c.name === "ExitPlanMode"),
    },
    {
      name: "reliable",
      title: t("Moins de 10 % d'échecs", "Under 10% of failures"),
      how: t(
        "Note dans CLAUDE.md la bonne version des commandes qui échouent.",
        "Write in CLAUDE.md the right version of the commands that fail.",
      ),
      won: (stats) => stats.calls.size > 0 && count(stats.calls.values(), (c) => c.error) <= 0.1 * stats.calls.size,
    },
  ];
};

const file = (paths: Paths) => join(paths.data, "challenge.json");

export function choose(paths: Paths, name: string): void {
  writeFile(file(paths), JSON.stringify({ name, since: new Date().toISOString() }));
}

/** Progress of the current challenge, over the conversations started since it was chosen. */
export function progress(paths: Paths, groups: Group[], l: Locale): Progress | null {
  const chosen = readObject(file(paths));
  const challenge = challenges(l).find((c) => c.name === chosen.name);
  const since = Date.parse(chosen.since);
  if (!challenge || Number.isNaN(since)) return null;
  const played = groups.filter(([s]) => s.started && Date.parse(s.started) >= since && s.prompts >= MIN_PROMPTS);
  const won = count(played, (g) => challenge.won(...g));
  return { title: challenge.title, how: challenge.how, played: played.length, won, goal: GOAL, done: won >= GOAL };
}
