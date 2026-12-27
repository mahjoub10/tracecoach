/** Skills written by the user, and what is wrong with them. Limits come from the documentation of Claude Code. */
import { statSync } from "node:fs";
import type { T } from "../shared/locale.ts";
import { basename, countLines, dirname, exists, join, list, readObject, readText } from "./files.ts";
import { header } from "./inventory/files.ts";

/** Beyond this, the documentation advises splitting the file. */
const MAX_LINES = 500;
/** About 5,000 tokens: what Claude Code keeps of a skill after a summary. */
const MAX_SIZE = 17_500;
/** The rest of a description is cut in the list given to Claude. */
const MAX_DESCRIPTION = 1536;
const MIN_DESCRIPTION = 30;
const VAGUE = /^(helper|utils?|tools?|misc|stuff|test|aide|outils?|divers|truc)s?$/i;
const SIDE_EFFECT =
  /(^|[-_])(deploy|release|publish|push|send|migrate|delete|deploiement|deployer|publier|livrer|envoyer|supprimer)([-_]|$)/i;

export interface Skill {
  name: string;
  path: string;
  lines: number;
  size: number;
  description: string;
}
export interface BadSkill extends Skill {
  problems: string[];
  /** Only its description is too long: Claude may still start it, from its name. */
  nameOnly: boolean;
}

/** Skills of a .claude folder that Claude may start on its own. */
export function listedSkills(folder: string, settings: string[]): Skill[] {
  const hidden = Object.assign({}, ...settings.map((path) => readObject(path).skillOverrides ?? {}));
  return list(join(folder, "skills"))
    .map((f) => join(f.path, "SKILL.md"))
    .filter(exists)
    .flatMap((path) => {
      const [data, text] = [header(path), readText(path) ?? ""];
      const name = data.name || basename(dirname(path));
      if (data["disable-model-invocation"] === "true" || (hidden[name] ?? "on") !== "on") return [];
      const description = [data.description, data.when_to_use].filter(Boolean).join(" ");
      return [{ name, path, lines: countLines(text), size: text.length, description }];
    });
}

const wordsIn = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []);
/** Two descriptions with nearly the same words: Claude cannot tell which one to start. */
function alike(a: string, b: string): boolean {
  const [one, two] = [wordsIn(a), wordsIn(b)];
  const shared = [...one].filter((w) => two.has(w)).length;
  return one.size >= 4 && shared / (one.size + two.size - shared) >= 0.7;
}

export function badSkills(skills: Skill[], t: T, used: ((name: string) => boolean) | null = null): BadSkill[] {
  return skills.flatMap((skill, i) => {
    const { name, lines, size, description } = skill;
    const problems: string[] = [];
    const tokens = Math.round(size / 3500);
    if (lines > MAX_LINES || size > MAX_SIZE)
      problems.push(
        t(
          `${lines} lignes, environ ${tokens} k tokens ajoutés à la conversation dès qu'il se lance`,
          `${lines} lines, about ${tokens}k tokens added to the conversation as soon as it starts`,
        ),
      );
    const twin = skills.slice(0, i).find((s) => s.name === name || alike(s.description, description));
    if (twin) problems.push(t(`fait double emploi avec ${twin.name}`, `does the same as ${twin.name}`));
    if (description.length < MIN_DESCRIPTION || VAGUE.test(name))
      problems.push(
        t(
          "nom ou description trop vague : Claude ne sait pas quand s'en servir",
          "name or description too vague: Claude cannot tell when to use it",
        ),
      );
    if (SIDE_EFFECT.test(name))
      problems.push(t("action sensible que Claude peut lancer seul", "sensitive action that Claude can start by itself"));
    if (used && !used(name) && Date.now() - statSync(skill.path).mtimeMs > 14 * 86_400_000)
      problems.push(t("jamais utilisé", "never used"));
    const cut = description.length > MAX_DESCRIPTION;
    if (cut)
      problems.push(
        t(
          `description de ${description.length} caractères, présente dans chaque conversation et coupée à ${MAX_DESCRIPTION}`,
          `description of ${description.length} characters, present in every conversation and cut at ${MAX_DESCRIPTION}`,
        ),
      );
    return problems.length ? [{ ...skill, problems, nameOnly: cut && problems.length === 1 }] : [];
  });
}
