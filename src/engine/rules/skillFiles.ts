/** Skills that fill the context without being well written. */
import { join } from "../files.ts";
import { type BadSkill, badSkills, listedSkills } from "../skills.ts";
import { inClaude, MAX_SHOWN, placeRule, rule, type Situation, settingsOf } from "./base.ts";

/** Below this, the conversations say nothing about what is never used. */
const MIN_SESSIONS = 20;

function skillFinding(bad: BadSkill[], path: string, { stats, l: { t } }: Situation) {
  if (!bad.length) return null;
  const loaded = [...stats.calls.values()].some((c) => c.name === "Skill" && bad.some((s) => c.detail.split(" ")[0] === s.name));
  const more = bad.length - MAX_SHOWN;
  return {
    level: loaded ? ("high" as const) : ("tip" as const),
    kind: "setting" as const,
    category: "skill_files",
    action: t("Empêcher Claude de charger ces skills tout seul", "Stop Claude from loading these skills by itself"),
    title: t(
      bad.length > 1 ? `${bad.length} skills encombrent Claude` : `Le skill ${bad[0]!.name} encombre Claude`,
      bad.length > 1 ? `${bad.length} skills clutter Claude` : `The ${bad[0]!.name} skill clutters Claude`,
    ),
    evidence:
      bad
        .slice(0, MAX_SHOWN)
        .map((s) => `${s.name} : ${s.problems.join(", ")}`)
        .join(" ; ") + (more > 0 ? t(` ; et ${more} autres`, ` ; and ${more} more`) : ""),
    advice: t(
      "Les fichiers ne changent pas : ils sortent seulement de ce que Claude charge, et tu peux toujours les lancer avec /nom. Pour les réparer vraiment : moins de 500 lignes, les détails dans des fichiers à côté, une description qui dit quoi et quand, et un seul skill par usage.",
      "The files do not change: they only leave what Claude loads, and you can still start them with /name. To really repair them: under 500 lines, details in files next to it, a description that says what and when, and one skill per use.",
    ),
    solution: {
      label: t("À fusionner dans ce fichier", "To merge into this file"),
      code: JSON.stringify(
        { skillOverrides: Object.fromEntries(bad.map((s) => [s.name, s.nameOnly ? "name-only" : "user-invocable-only"])) },
        null,
        2,
      ),
      path,
      mode: "merge" as const,
    },
  };
}

rule("heavy_skills", (now) => {
  const { stats, paths, l } = now;
  const sessions = new Set([...stats.answers.values()].map((a) => a.session)).size;
  const words = [
    ...[...stats.calls.values()].filter((c) => c.name === "Skill").map((c) => c.detail),
    ...[...stats.turns.values()].map((turn) => turn.text.replace(/^\//, "")),
  ].map((text) => text.split(/\s/, 1)[0]);
  const used = sessions >= MIN_SESSIONS ? (name: string) => words.includes(name) : null;
  const bad = badSkills(listedSkills(paths.claude, settingsOf(paths.claude)), l.t, used);
  return skillFinding(bad, inClaude(paths, "settings.json"), now);
});

placeRule("heavy_project_skills", (now) => {
  const { config, paths, l } = now;
  const folder = join(config.cwd, ".claude");
  if (folder === paths.claude) return null;
  const bad = badSkills(listedSkills(folder, [...settingsOf(paths.claude), ...settingsOf(folder)]), l.t);
  return skillFinding(bad, `${paths.short(folder)}/settings.local.json`, now);
});
