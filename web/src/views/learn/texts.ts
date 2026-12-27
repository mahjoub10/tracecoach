/** What the page explains, whatever the figures of the user. */
import type { Locale } from "../../../../src/shared/locale";

/** Role and cost of each part, from code.claude.com/docs/en/features-overview. */
export const parts = ({ t }: Locale) => [
  [
    "CLAUDE.md",
    t("La mémoire du projet : commandes, règles, pièges.", "The memory of the project: commands, rules, pitfalls."),
    t("Ce que Claude doit toujours savoir.", "What Claude must always know."),
    t("Relu à chaque étape : reste court.", "Read again at every step: keep it short."),
  ],
  [
    "Skill",
    t("Une procédure chargée à la demande.", "A procedure loaded on demand."),
    t("Une tâche que tu refais souvent.", "A task you do often."),
    t("Faible : seule la description est toujours lue.", "Low: only the description is always read."),
  ],
  [
    t("Sous-agent", "Sub-agent"),
    t("Un assistant avec sa propre conversation et son modèle.", "An assistant with its own conversation and model."),
    t("Chercher, lire beaucoup, tester, relire.", "Searching, reading a lot, testing, reviewing."),
    t("À part : seul son résumé revient.", "Separate: only its summary comes back."),
  ],
  [
    "MCP",
    t("Un branchement vers un service : navigateur, base, documentation.", "A connection to a service: browser, database, documentation."),
    t("Quand Claude doit agir hors de tes fichiers.", "When Claude must act outside your files."),
    t("Faible au repos : surtout les noms des outils.", "Low at rest: mostly the names of the tools."),
  ],
  [
    "Hook",
    t("Une commande lancée automatiquement à un moment précis.", "A command run automatically at a precise moment."),
    t("Ce qui doit arriver à chaque fois : notifier, formater, bloquer.", "What must happen every time: notify, format, block."),
    t(
      "Aucun pour une commande qui n'affiche rien. Un hook de type prompt ou agent appelle un modèle.",
      "None for a command that prints nothing. A hook of type prompt or agent calls a model.",
    ),
  ],
  [
    "Plugin",
    t("Un paquet de skills, sous-agents, hooks et MCP.", "A package of skills, sub-agents, hooks and MCP servers."),
    t("Installer un ensemble prêt à l'emploi.", "To install a ready-made set."),
    t("Celui de son contenu.", "That of its content."),
  ],
  [
    "Permissions",
    t("Ce que Claude peut faire seul, sur demande, ou jamais.", "What Claude may do alone, on request, or never."),
    t("Protéger les secrets et éviter les demandes répétées.", "To protect secrets and avoid repeated requests."),
    t("Aucun.", "None."),
  ],
];

export const commands = ({ t }: Locale) => [
  ["/clear", t("Nouvelle conversation vide : la meilleure économie.", "New empty conversation: the best saving.")],
  ["/compact", t("Résume la conversation pour continuer moins cher.", "Summarises the conversation to carry on for less.")],
  ["/btw", t("Une question à côté, sans l'ajouter à la conversation.", "A side question, without adding it to the conversation.")],
  ["/plan", t("Claude propose un plan avant d'agir.", "Claude suggests a plan before acting.")],
  ["/model", t("Change de modèle et le garde par défaut.", "Changes the model and keeps it as default.")],
  ["/effort", t("Règle l'effort de réflexion : moins d'effort, moins de tokens.", "Sets the thinking effort: less effort, fewer tokens.")],
  ["/context", t("Ce qui remplit la conversation en ce moment.", "What fills the conversation right now.")],
  ["/usage", t("Tes limites et ce qui les consomme.", "Your limits and what uses them.")],
  ["/rewind", t("Revient en arrière, conversation et code.", "Goes back, conversation and code.")],
  ["/memory", t("Voir et modifier les CLAUDE.md.", "See and edit the CLAUDE.md files.")],
  ["/permissions", t("Voir et modifier les autorisations.", "See and edit the permissions.")],
  ["/doctor", t("Contrôle l'installation et propose des corrections.", "Checks the installation and suggests fixes.")],
];
