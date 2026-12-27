/** Waiting times and slow steps. */
import { type Call, type Stats, sum } from "../stats.ts";
import { inClaude, rule } from "./base.ts";

const SLOW_SECONDS = 60;
/** Long by nature: the work of an agent, or the user's answer. */
const WAITING = new Set(["Agent", "Task", "AskUserQuestion"]);

export const slowCalls = (stats: Stats): Call[] =>
  [...stats.calls.values()].filter((c) => (c.seconds ?? 0) > SLOW_SECONDS && !WAITING.has(c.name));

rule("notification_hook", ({ stats, config, paths, l: { t } }) => {
  if (config.hooks.includes("Notification") || stats.calls.size < 20 || process.platform !== "darwin") return null;
  const command = `osascript -e 'display notification "${t("Claude attend ta réponse", "Claude is waiting for you")}" with title "Claude Code"'`;
  return {
    level: "info",
    kind: "hook",
    category: "speed",
    action: t("Être prévenu quand Claude t'attend", "Be told when Claude is waiting for you"),
    title: t("Rien ne te prévient quand Claude attend une réponse", "Nothing tells you when Claude is waiting for an answer"),
    evidence: t("Aucun hook Notification dans tes réglages.", "No Notification hook in your settings."),
    advice: t(
      "Ce hook affiche une notification macOS. Il ne coûte aucun token.",
      "This hook shows a macOS notification. It costs no token.",
    ),
    solution: {
      label: t("À fusionner dans ce fichier", "To merge into this file"),
      path: inClaude(paths, "settings.json"),
      mode: "merge",
      code: JSON.stringify({ hooks: { Notification: [{ matcher: "", hooks: [{ type: "command", command }] }] } }, null, 2),
    },
  };
});

rule("slow_tools", ({ stats, l: { t, number } }) => {
  const slow = slowCalls(stats);
  if (!slow.length) return null;
  const worst = slow.reduce((a, b) => ((b.seconds ?? 0) > (a.seconds ?? 0) ? b : a));
  const seconds = number(worst.seconds ?? 0);
  return {
    level: "info",
    kind: "habit",
    category: "speed",
    action: t("Lancer les tâches longues en arrière-plan", "Run long tasks in the background"),
    title: t("Des étapes lentes", "Some slow steps"),
    evidence: t(
      `${slow.length} appels de plus d'une minute, attente d'autorisation ou mise en veille comprises. Le plus long : ${worst.name}, ${seconds} s.`,
      `${slow.length} calls of more than a minute, including waiting for permission or sleep. The longest: ${worst.name}, ${seconds} s.`,
    ),
    advice: t(
      "Demande à Claude de lancer les tâches longues en arrière-plan et de continuer pendant ce temps.",
      "Ask Claude to run long tasks in the background and carry on meanwhile.",
    ),
  };
});

rule("sleeping", ({ stats, paths, l: { t, number } }) => {
  const pauses = stats
    .commands()
    .flatMap((c) => /^sleep (\d+(?:\.\d+)?)$/.exec(c)?.[1] ?? [])
    .map(Number);
  const seconds = sum(pauses, (n) => n);
  if (seconds < 60) return null;
  return {
    level: "info",
    kind: "memory",
    category: "speed",
    action: t("Interdire les pauses fixes dans CLAUDE.md", "Forbid fixed pauses in CLAUDE.md"),
    title: t("Du temps perdu en pauses fixes", "Time lost in fixed pauses"),
    evidence: t(
      `${pauses.length} commandes sleep, ${number(seconds)} s au total.`,
      `${pauses.length} sleep commands, ${number(seconds)} s in total.`,
    ),
    advice: t(
      "Une pause fixe est souvent trop longue ou trop courte. Mieux vaut attendre une condition précise.",
      "A fixed pause is often too long or too short. Waiting for a precise condition is better.",
    ),
    solution: {
      label: t("Ligne à ajouter dans CLAUDE.md", "Line to add to CLAUDE.md"),
      path: inClaude(paths, "CLAUDE.md"),
      mode: "append",
      code: t(
        "Ne pas utiliser de sleep fixe : attendre que le service réponde, avec une limite de temps.",
        "Do not use a fixed sleep: wait until the service answers, with a time limit.",
      ),
    },
  };
});
