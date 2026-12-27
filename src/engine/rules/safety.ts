/** Sensitive commands, secrets and permissions. */
import type { T } from "../../shared/locale.ts";
import { isInside } from "../files.ts";
import { wordsOf } from "../shell.ts";
import { count, type Stats, sum, tally } from "../stats.ts";
import { inClaude, MAX_SHOWN, rule } from "./base.ts";

const RISKY: [(t: T) => string, RegExp][] = [
  [
    (t) => t("suppression récursive hors projet", "recursive deletion outside the project"),
    /\brm\s+(?:-\w+\s+)*-\w*[rR]\w*\s+(?:-\w+\s+)*(?:~|\/(?!private\/tmp\/|tmp\/|var\/folders\/))/,
  ],
  [(t) => t("administrateur (sudo)", "administrator (sudo)"), /^sudo\b/],
  [(t) => t("droits ouverts à tous", "rights open to everyone"), /\bchmod\s+(?:-R\s+)?0?777\b/],
  [
    (t) => t("historique git écrasé", "git history overwritten"),
    /\bgit\b.*\s(?:push\b.*\s(?:--force\b|-f\b)|reset\s+--hard|clean\s+-\w*f)/,
  ],
  [
    (t) => t("données Docker supprimées", "Docker data deleted"),
    /\bdocker\b.*(?:prune\b.*--volumes|volume\s+(?:rm|prune)|down\b.*\s(?:-v|--volumes)\b)/,
  ],
  [(t) => t("contrôles désactivés", "checks turned off"), /--dangerously-skip-permissions|--no-verify\b/],
];
const PIPE_TO_SHELL = /\b(?:curl|wget)\b[^\n;&]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/;
const SECRET_FILE = /(?:^|[\s/])(?:[\w-]*\.env(?:\.(?!example|sample|template|dist)\w+)?|id_(?:rsa|ed25519)|credentials\.json)(?=\s|$)/;
const READERS = new Set(["cat", "head", "tail", "less", "more", "grep", "rg", "sed", "awk", "cut", "bat"]);

export function riskyCommands(stats: Stats, t: T): { kind: string; command: string }[] {
  const found = stats
    .commands()
    .flatMap((command) => RISKY.filter(([, pattern]) => pattern.test(command)).map(([kind]) => ({ kind: kind(t), command })));
  for (const call of stats.calls.values()) {
    const piped = call.name === "Bash" && PIPE_TO_SHELL.exec(call.detail.replace(/'[^']*'/g, "''"));
    if (piped) found.push({ kind: t("script téléchargé et exécuté", "script downloaded and run"), command: piped[0] });
  }
  return found;
}

export function secretReads(stats: Stats): number {
  const files = [...stats.calls.values()].filter((c) => c.name === "Read").map((c) => c.detail);
  const commands = stats.commands().filter((c) => READERS.has(wordsOf(c)[0]!));
  return count([...files, ...commands], (text) => SECRET_FILE.test(text));
}

rule("risky", ({ stats, paths, l: { t } }) => {
  const found = riskyCommands(stats, t);
  if (!found.length) return null;
  const ask = ["Bash(sudo *)", "Bash(rm -r*)", "Bash(git push --force*)", "Bash(git reset --hard*)", "Bash(docker system prune*)"];
  const examples = [...new Set(found.map((f) => f.command))]
    .slice(0, 3)
    .map((c) => c.slice(0, 70))
    .join(" ; ");
  return {
    level: "tip",
    kind: "setting",
    category: "safety",
    action: t("Exiger une confirmation pour les commandes sensibles", "Ask for confirmation before sensitive commands"),
    title: t("Des commandes sensibles ont été demandées", "Sensitive commands were requested"),
    evidence:
      tally(found.map((f) => f.kind))
        .map(([kind, n]) => `${kind} ×${n}`)
        .join(", ") + t(`. Exemples : ${examples}`, `. Examples: ${examples}`),
    advice: t(
      "Elles étaient peut-être voulues, ou refusées : à vérifier. Avec ces règles, Claude Code te demande une confirmation avant chacune.",
      "They may have been intended, or refused: check them. With these rules, Claude Code asks you before each of them.",
    ),
    solution: {
      label: t("À fusionner dans ce fichier", "To merge into this file"),
      code: JSON.stringify({ permissions: { ask } }, null, 2),
      path: inClaude(paths, "settings.json"),
      mode: "merge",
    },
  };
});

rule("unprotected_secrets", ({ groups, paths, l: { t } }) => {
  const open = groups.filter(([, config]) => config.env !== "full");
  if (!open.length) return null;
  const reads = sum(open, ([stats]) => secretReads(stats));
  const folders = [...new Map(open.map(([, { cwd, env }]) => [cwd, env]))].map(
    ([cwd, env]) => paths.short(cwd) + (env === "partial" ? t(" (en partie)", " (in part)") : ""),
  );
  const more = folders.length - MAX_SHOWN;
  // "~" does not reach a project kept elsewhere.
  const from = open.every(([, { cwd }]) => isInside(cwd, paths.home)) ? "~" : "/";
  const deny = [".env", ".env.*", "secrets/**"].map((name) => `Read(${from}/**/${name})`);
  return {
    level: reads ? "high" : "tip",
    kind: "setting",
    category: "safety",
    action: t("Interdire la lecture des fichiers .env", "Forbid reading .env files"),
    title: t("Aucune protection de lecture confirmée pour les fichiers .env", "No read protection confirmed for .env files"),
    evidence:
      t("Aucun refus trouvé qui couvre tous les .env de : ", "No refusal found that covers every .env of: ") +
      folders.slice(0, MAX_SHOWN).join(", ") +
      (more > 0 ? t(` et ${more} autres.`, ` and ${more} more.`) : ".") +
      (reads ? t(` ${reads} lectures d'un fichier de ce type repérées.`, ` ${reads} reads of such a file were found.`) : ""),
    advice: t(
      "Ajoute ces refus à tes réglages, en les fusionnant avec ce qui existe déjà. Ils bloquent l'outil Read et des commandes simples comme cat, mais pas tous les programmes : ce n'est pas une garantie.",
      "Add these refusals to your settings, merged with what is already there. They block the Read tool and simple commands such as cat, but not every program: this is no guarantee.",
    ),
    solution: {
      label: t("À fusionner dans ce fichier", "To merge into this file"),
      code: JSON.stringify({ permissions: { deny } }, null, 2),
      path: inClaude(paths, "settings.json"),
      mode: "merge",
    },
  };
});

rule("bypass_mode", ({ config, paths, l: { t } }) => {
  if (config.mode !== "bypassPermissions") return null;
  return {
    level: "high",
    kind: "setting",
    category: "safety",
    action: t("Réactiver les autorisations", "Turn permissions back on"),
    title: t("Toutes les autorisations sont désactivées", "All permissions are turned off"),
    evidence: t("Le mode par défaut est bypassPermissions.", "The default mode is bypassPermissions."),
    advice: t(
      "Claude peut tout exécuter sans demander. Réserve ce mode à un conteneur isolé.",
      "Claude can run anything without asking. Keep this mode for an isolated container.",
    ),
    solution: {
      label: t("Réglage conseillé", "Suggested setting"),
      code: '{ "permissions": { "defaultMode": "auto" } }',
      path: inClaude(paths, "settings.json"),
      mode: "merge",
    },
  };
});
