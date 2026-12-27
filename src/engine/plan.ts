/** Turns findings into things to do: the effort they ask for, and how to check that they worked. */
import type { Locale } from "../shared/locale.ts";
import type { Finding, PlannedFinding } from "../shared/types.ts";

/** How to check, later on, that an action had an effect. */
const checks = ({ t }: Locale): Record<string, string> => ({
  context: t(
    "« Part du coût en conversation très longue » passe sous 20 %.",
    '"Share of cost in very long conversations" drops below 20%.',
  ),
  cost: t("« Lecture depuis le cache » reste au-dessus de 80 %.", '"Read from the cache" stays above 80%.'),
  model: t("Le coût d'Opus baisse dans « Quel modèle pour quelle tâche ».", 'The cost of Opus drops in "Which model for which task".'),
  subagent: t(
    "Le sous-agent apparaît dans le graphe, avec son modèle et son prix.",
    "The sub-agent shows up in the graph, with its model and price.",
  ),
  skill: t(
    "Un appel Skill apparaît dans le graphe quand tu refais cette tâche.",
    "A Skill call shows up in the graph when you do this task again.",
  ),
  skill_files: t(
    "La commande /skills les affiche en « user-only » ou « name-only ».",
    'The /skills command shows them as "user-only" or "name-only".',
  ),
  subagent_files: t(
    "La commande /context affiche moins de tokens pour les sous-agents.",
    "The /context command shows fewer tokens for the sub-agents.",
  ),
  quality: t(
    "Une commande de test réussie apparaît dans le graphe après la dernière modification.",
    "A successful test command shows up in the graph after the last change.",
  ),
  mcp: t("La commande /mcp affiche le serveur connecté.", "The /mcp command shows the server connected."),
  memory: t("La commande /memory affiche le fichier CLAUDE.md chargé.", "The /memory command shows the CLAUDE.md file loaded."),
  tools: t("« Outils en échec » reste sous 10 %.", '"Failed tools" stays below 10%.'),
  speed: t("« Outils de plus d'une minute » passe sous 5 %.", '"Tools over a minute" drops below 5%.'),
  safety: t("La commande /permissions affiche la nouvelle règle.", "The /permissions command shows the new rule."),
  history: t("L'accueil affiche la nouvelle durée de conservation.", "The home page shows the new retention period."),
  hook: t("La commande /hooks affiche le hook.", "The /hooks command shows the hook."),
  status_line: t("La barre apparaît sous la zone de saisie de Claude Code.", "The line shows up below the input box of Claude Code."),
});

export function plan(findings: Finding[], l: Locale): PlannedFinding[] {
  const known = checks(l);
  const effort = (f: Finding) =>
    !f.solution || f.kind === "habit"
      ? l.t("habitude à prendre", "habit to build")
      : f.solution.path
        ? l.t("5 min, à relire", "5 min, to review")
        : "1 min";
  return findings.map((f) => ({
    ...f,
    id: null,
    effort: effort(f),
    check: known[f.rule] ?? known[f.kind === "hook" ? "hook" : f.category] ?? "",
  }));
}
