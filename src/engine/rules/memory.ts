/** Project memory, mistakes worth writing down, and conversations worth keeping. */
import { claudeMdFiles, DEFAULT_RETENTION } from "../config.ts";
import { exists, isFolder, isInside, join, readText, resolve } from "../files.ts";
import { claudeMd, isProject } from "../proposals.ts";
import { wordsOf } from "../shell.ts";
import { tally } from "../stats.ts";
import { folderRule, inClaude, rule, type Situation } from "./base.ts";

/** Folders where Claude went (cd) outside its starting folder, most frequent first. */
function visited({ stats, config, paths }: Situation): [string, number][] {
  const targets = stats
    .commands()
    .map(wordsOf)
    .filter((w) => w[0] === "cd" && w.length === 2 && /^[~/]/.test(w[1]!))
    .map((w) => resolve(paths.full(w[1]!)));
  return tally(targets).filter(
    ([folder, n]) =>
      n >= 3 &&
      folder !== config.cwd &&
      isInside(folder, paths.home) &&
      isFolder(folder) &&
      (config.cwd === paths.home || !isInside(folder, config.cwd)),
  );
}

folderRule("wrong_folder", (now) => {
  const {
    config,
    paths,
    l: { t },
  } = now;
  const [first] = visited(now);
  if (!first) return null;
  const [target, times] = first;
  const missed = Object.keys(claudeMdFiles(target, paths))
    .filter((f) => !(f in config.claudeMd))
    .map((f) => paths.short(f));
  const [from, to] = [paths.short(config.cwd), paths.short(target)];
  return {
    level: missed.length ? "high" : "tip",
    kind: "habit",
    category: "memory",
    action: t("Lancer Claude depuis le dossier du projet", "Start Claude from the project folder"),
    title: t("Claude n'est pas lancé depuis le bon dossier", "Claude is not started from the right folder"),
    evidence:
      t(
        `Claude est lancé depuis ${from}, mais il est allé ${times} fois dans ${to}.`,
        `Claude is started from ${from}, but it went ${times} times to ${to}.`,
      ) +
      (missed.length
        ? t(` Mémoire non chargée au démarrage : ${missed.join(", ")}.`, ` Memory not loaded at start: ${missed.join(", ")}.`)
        : ""),
    advice: t(
      "Lance Claude dans le dossier du projet : il chargera son CLAUDE.md, ses skills et ses réglages.",
      "Start Claude in the project folder: it will load its CLAUDE.md, skills and settings.",
    ),
    target: JSON.stringify([config.cwd, target]),
    solution: { label: t("À lancer dans un terminal", "To run in a terminal"), code: `cd "${target}" && claude`, path: null, mode: null },
  };
});

folderRule("missing_memory", (now) => {
  const {
    stats,
    config,
    paths,
    l: { t },
  } = now;
  if (stats.calls.size < 5) return null;
  const folders = [...(config.cwd === paths.home ? [] : [config.cwd]), ...visited(now).map(([f]) => f)];
  const folder = folders.find((f) => isProject(f) && !exists(join(f, "CLAUDE.md")));
  if (!folder) return null;
  const parents = Object.keys(claudeMdFiles(folder, paths))
    .map((f) => paths.short(f))
    .join(", ");
  const short = paths.short(folder);
  return {
    level: "tip",
    kind: "memory",
    category: "memory",
    action: t("Écrire un CLAUDE.md pour le projet", "Write a CLAUDE.md for the project"),
    title: t("Ce projet n'a pas de CLAUDE.md", "This project has no CLAUDE.md"),
    evidence:
      t(`Aucun CLAUDE.md dans ${short}.`, `No CLAUDE.md in ${short}.`) +
      (parents ? t(` Seulement plus haut : ${parents}.`, ` Only higher up: ${parents}.`) : ""),
    advice: t(
      "Ce fichier évite de redécouvrir le projet à chaque session. Celui-ci est prérempli avec les commandes et dossiers trouvés : complète-le, ou tape /init pour que Claude en rédige un.",
      "This file saves finding out about the project in every session. This one is filled in with the commands and folders found: complete it, or type /init to have Claude write one.",
    ),
    solution: { label: t("Créer ce fichier", "Create this file"), code: claudeMd(folder, t), path: `${short}/CLAUDE.md`, mode: "create" },
  };
});

const MAX_LINES = 200;
/** A file with few but endless lines is just as heavy. */
const MAX_SIZE = 20_000;

rule("long_memory", ({ config, paths, l: { t } }) => {
  const long = Object.entries(config.claudeMd)
    .map(([path, lines]) => ({ path, lines, size: (readText(path) ?? "").length }))
    .filter((f) => f.lines > MAX_LINES || f.size > MAX_SIZE);
  if (!long.length) return null;
  return {
    level: "tip",
    kind: "memory",
    category: "memory",
    action: t("Raccourcir les instructions chargées à chaque fois", "Shorten the instructions loaded every time"),
    title: t("CLAUDE.md trop long", "CLAUDE.md is too long"),
    evidence: long
      .map(({ path, lines, size }) => {
        const tokens = Math.round(size / 350) / 10;
        return t(
          `${paths.short(path)} : ${lines} lignes, environ ${tokens} k tokens`,
          `${paths.short(path)}: ${lines} lines, about ${tokens}k tokens`,
        );
      })
      .join(", "),
    advice: t(
      "Il est chargé à chaque session, et une règle s'y perd. Garde moins de 200 lignes : mets les procédures dans des skills, et ce qui ne concerne qu'un dossier dans .claude/rules avec un filtre paths. Couper en fichiers importés avec @ ne change rien : ils sont chargés aussi.",
      "It is loaded in every session, and a rule gets lost in it. Keep it under 200 lines: put procedures in skills, and what only concerns one folder in .claude/rules with a paths filter. Splitting it into files imported with @ changes nothing: they are loaded too.",
    ),
    solution: { label: t("À taper dans Claude Code", "To type in Claude Code"), code: "/doctor prompt-audit", path: null, mode: null },
  };
});

rule("failing_tools", ({ stats, l: { t } }) => {
  const calls = [...stats.calls.values()];
  const all = new Map(tally(calls.map((c) => c.name)));
  const bad = tally(calls.filter((c) => c.error).map((c) => c.name)).filter(([n, e]) => e >= 3 && e / all.get(n)! >= 0.1);
  if (!bad.length) return null;
  const names = new Set(bad.map(([n]) => n));
  const examples = calls
    .filter((c) => c.error && c.detail && names.has(c.name))
    .slice(-3)
    .map((c) => c.detail.split("\n")[0]!.slice(0, 70))
    .join(" ; ");
  return {
    level: "tip",
    kind: "memory",
    category: "tools",
    action: t("Noter les bonnes commandes dans CLAUDE.md", "Write the right commands in CLAUDE.md"),
    title: t("Des outils échouent souvent", "Some tools often fail"),
    evidence:
      bad.map(([n, e]) => t(`${n} : ${e} échecs sur ${all.get(n)}`, `${n}: ${e} failures out of ${all.get(n)}`)).join(", ") +
      t(`. Derniers : ${examples}`, `. Latest: ${examples}`),
    advice: t(
      "Si le même échec revient, note la bonne commande dans CLAUDE.md pour que Claude ne refasse pas l'erreur.",
      "If the same failure comes back, write the right command in CLAUDE.md so that Claude does not repeat the mistake.",
    ),
  };
});

rule("keep_history", ({ config, paths, l: { t } }) => {
  const days = config.retention ?? DEFAULT_RETENTION;
  if (days >= 90) return null;
  return {
    level: "tip",
    kind: "setting",
    category: "history",
    action: t("Garder tes conversations plus longtemps", "Keep your conversations longer"),
    title: t("Tes anciennes conversations sont effacées sans prévenir", "Your old conversations are deleted without warning"),
    evidence: t(
      `Claude Code efface celles qui n'ont pas servi depuis ${days} jours${config.retention === null ? " (réglage d'origine)" : ""}.`,
      `Claude Code deletes those unused for ${days} days${config.retention === null ? " (default setting)" : ""}.`,
    ),
    advice: t(
      "Avec ce réglage, elles restent un an : tu peux les relire, les chercher et les reprendre. Elles prennent un peu plus de place sur le disque.",
      "With this setting they stay for a year: you can read, search and resume them. They take a little more disk space.",
    ),
    solution: {
      label: t("À fusionner dans ce fichier", "To merge into this file"),
      code: '{ "cleanupPeriodDays": 365 }',
      path: inClaude(paths, "settings.json"),
      mode: "merge",
    },
  };
});
