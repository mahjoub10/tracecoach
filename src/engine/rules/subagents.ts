/** Sub-agents to create or to lighten. */
import { isDelegated, isWebDelegated, searcher, searches } from "../coach.ts";
import { delegation, explorer, reviewer, system, tester, webDelegation } from "../proposals.ts";
import { splitCommands } from "../shell.ts";
import { count, isExploration, POWERFUL, type Stats, sum, totals } from "../stats.ts";
import { MAIN } from "../transcripts.ts";
import { inClaude, rule } from "./base.ts";

const TESTS = /\b(pytest|vitest|jest|npm (?:run )?test|mvnw? .*test|cargo test|go test|ruff check)\b/;
const SYSTEM = /^(docker (?:ps|stats|images|system df)|memory_pressure|vm_stat|top|ps|df|du|lsof|pgrep|sysctl|uptime)\b/;

const mainCommands = (stats: Stats, pattern: RegExp): number =>
  count(stats.calls.values(), (c) => c.name === "Bash" && c.agent === MAIN && splitCommands(c.detail).some((p) => pattern.test(p)));

rule("explorer_agent", ({ stats, config, paths, l: { t, number } }) => {
  const calls = [...stats.calls.values()].filter((c) => c.agent === MAIN && isExploration(c));
  const costly = searches(stats);
  const many = calls.length >= 20 && stats.main().some((a) => POWERFUL.test(a.model));
  if ((!many && !costly.length) || searcher(config)) return null;
  const size = number(sum(calls, (c) => c.size) / 1000);
  return {
    level: "tip",
    kind: "subagent",
    category: "subagent",
    action: t("Créer un sous-agent d'exploration en Haiku", "Create an exploration sub-agent on Haiku"),
    title: t("Il manque un sous-agent d'exploration économique", "A cheap exploration sub-agent is missing"),
    evidence: t(
      `${calls.length} lectures ou recherches faites par le modèle principal, qui ont ajouté ${size} k caractères à la conversation.`,
      `${calls.length} reads or searches made by the main model, which added ${size}k characters to the conversation.`,
    ),
    advice: t(
      "Un sous-agent en Haiku lit à ta place et ne renvoie qu'un résumé : c'est moins cher, et ta conversation reste courte. Pour un besoin ponctuel, demande simplement l'agent Explore, déjà intégré.",
      "A sub-agent on Haiku reads for you and only returns a summary: it is cheaper, and your conversation stays short. For a one-off need, just ask for the built-in Explore agent.",
    ),
    saving: costly.length ? sum(costly, (c) => c.cost - c.estimate) : null,
    solution: {
      label: t("Créer ce sous-agent", "Create this sub-agent"),
      code: explorer(t),
      ...(!isDelegated("explorer", paths) && {
        also: {
          rule: "delegate_search",
          action: t("Laisser Claude lancer explorer de lui-même", "Let Claude start explorer by itself"),
          path: inClaude(paths, "CLAUDE.md"),
          code: delegation("explorer", t),
        },
      }),
      path: inClaude(paths, "agents/explorer.md"),
      mode: "create",
    },
  };
});

rule("delegate_search", ({ stats, config, paths, l: { t } }) => {
  const agent = searcher(config);
  const costly = searches(stats).filter((s) => !s.helper);
  if (!agent || !costly.length || isDelegated(agent, paths)) return null;
  const n = sum(costly, (c) => c.calls);
  return {
    level: "tip",
    kind: "memory",
    category: "subagent",
    action: t(`Laisser Claude lancer ${agent} de lui-même`, `Let Claude start ${agent} by itself`),
    title: t(
      "Ton sous-agent de recherche existe, mais Claude ne s'en sert pas seul",
      "Your search sub-agent exists, but Claude does not use it by itself",
    ),
    evidence: t(`${n} recherches faites par le modèle principal.`, `${n} searches made by the main model.`),
    advice: t(
      "Claude lance rarement un sous-agent sans qu'on le lui demande. Une ligne dans ta mémoire l'y autorise pour tous tes projets. C'est une consigne : il peut encore l'oublier.",
      "Claude seldom starts a sub-agent without being asked. One line in your memory allows it in all your projects. It is an instruction: it may still forget it.",
    ),
    solution: {
      label: t("Ligne à ajouter", "Line to add"),
      code: delegation(agent, t),
      path: inClaude(paths, "CLAUDE.md"),
      mode: "append",
    },
  };
});

rule("delegate_web", ({ stats, config, paths, l: { t } }) => {
  const agent = searcher(config);
  const n = sum(searches(stats), (c) => c.web);
  if (!agent || n < 3 || !isDelegated(agent, paths) || isWebDelegated(agent, paths)) return null;
  return {
    level: "tip",
    kind: "memory",
    category: "subagent",
    action: t(`Confier aussi les recherches web à ${agent}`, `Give the web searches to ${agent} too`),
    title: t(
      `Ta consigne pour ${agent} ne parle que des fichiers, pas du web`,
      `Your instruction for ${agent} only speaks of files, not of the web`,
    ),
    evidence: t(`${n} recherches web faites par le modèle principal.`, `${n} web searches made by the main model.`),
    advice: t(
      `Claude suit la consigne à la lettre : il confie les fichiers à ${agent}, mais cherche lui-même sur le web. Une ligne de plus suffit. Pour une comparaison délicate, le modèle principal peut rester meilleur : compare les deux réponses, puis annule si tu préfères l'ancienne.`,
      `Claude follows the instruction to the letter: it gives files to ${agent}, but searches the web itself. One more line is enough. For a delicate comparison, the main model may still be better: compare both answers, then undo if you prefer the old one.`,
    ),
    solution: {
      label: t("Ligne à ajouter", "Line to add"),
      code: webDelegation(agent, t),
      path: inClaude(paths, "CLAUDE.md"),
      mode: "append",
    },
  };
});

rule("costly_agents", ({ stats, l: { t, usd } }) => {
  const answers = [...stats.answers.values()].filter((a) => a.agent !== MAIN && POWERFUL.test(a.model));
  if (sum(answers, (a) => a.cost ?? 0) < 0.2) return null;
  const costs = totals(
    answers,
    (a) => stats.agents.get(a.agent) ?? "agent",
    (a) => a.cost ?? 0,
  );
  return {
    level: "tip",
    kind: "subagent",
    category: "subagent",
    action: t("Donner un modèle plus léger aux sous-agents", "Give sub-agents a lighter model"),
    title: t("Des sous-agents utilisent un modèle cher", "Sub-agents use an expensive model"),
    evidence: costs
      .slice(0, 4)
      .map(([name, value]) => t(`${name} : ${usd(value)}`, `${name}: ${usd(value)}`))
      .join(", "),
    advice: t(
      "Fixe un modèle plus léger dans leur fichier, ou demande-le dans ton message (« avec un sous-agent en Haiku »).",
      'Set a lighter model in their file, or ask for it in your message ("with a sub-agent on Haiku").',
    ),
    solution: {
      label: t("Ligne à ajouter en tête du fichier de l'agent", "Line to add at the top of the agent's file"),
      code: "model: haiku",
      path: null,
      mode: null,
    },
  };
});

rule("tester_agent", ({ stats, config, paths, l: { t } }) => {
  const found = mainCommands(stats, TESTS);
  if (found < 5 || Object.keys(config.agents).some((n) => n.includes("test"))) return null;
  return {
    level: "tip",
    kind: "subagent",
    category: "subagent",
    action: t("Créer un sous-agent qui lance les tests", "Create a sub-agent that runs the tests"),
    title: t("Les tests sont lancés par le modèle principal", "Tests are run by the main model"),
    evidence: t(
      `${found} étapes de test ou de lint dans la conversation principale.`,
      `${found} test or lint steps in the main conversation.`,
    ),
    advice: t(
      "Un sous-agent en Haiku les lance et ne rapporte que les échecs : la sortie complète ne charge plus ta conversation.",
      "A sub-agent on Haiku runs them and only reports failures: the full output no longer weighs on your conversation.",
    ),
    solution: {
      label: t("Créer ce sous-agent", "Create this sub-agent"),
      code: tester(t),
      path: inClaude(paths, "agents/tester.md"),
      mode: "create",
    },
  };
});

rule("system_agent", ({ stats, config, paths, l: { t } }) => {
  const found = mainCommands(stats, SYSTEM);
  if (found < 8 || "system" in config.agents) return null;
  return {
    level: "tip",
    kind: "subagent",
    category: "subagent",
    action: t("Créer un sous-agent pour l'état de la machine", "Create a sub-agent for the state of the computer"),
    title: t("Les vérifications de la machine passent par le modèle principal", "Computer checks go through the main model"),
    evidence: t(
      `${found} étapes ont vérifié la mémoire, le disque, les processus ou Docker.`,
      `${found} steps checked memory, disk, processes or Docker.`,
    ),
    advice: t(
      "Un sous-agent en Haiku suffit pour lire ces chiffres. La consigne lui interdit de modifier quoi que ce soit.",
      "A sub-agent on Haiku is enough to read these figures. Its instructions forbid it to change anything.",
    ),
    solution: {
      label: t("Créer ce sous-agent", "Create this sub-agent"),
      code: system(t),
      path: inClaude(paths, "agents/system.md"),
      mode: "create",
    },
  };
});

rule("reviewer_agent", ({ stats, config, paths, l: { t } }) => {
  const found = count(stats.calls.values(), (c) => c.name === "Edit" || c.name === "Write");
  if (found < 8 || Object.keys(config.agents).some((n) => /review|relect/.test(n))) return null;
  return {
    level: "info",
    kind: "subagent",
    category: "subagent",
    action: t("Créer un sous-agent de relecture", "Create a review sub-agent"),
    title: t("Le code modifié n'est pas relu par un autre agent", "Changed code is not reviewed by another agent"),
    evidence: t(`${found} fichiers écrits ou modifiés.`, `${found} files written or changed.`),
    advice: t(
      "Un relecteur repart sans les idées de l'auteur et trouve mieux les oublis. La commande /code-review existe aussi.",
      "A reviewer starts without the author's ideas and spots omissions better. The /code-review command also exists.",
    ),
    solution: {
      label: t("Créer ce sous-agent", "Create this sub-agent"),
      code: reviewer(t),
      path: inClaude(paths, "agents/reviewer.md"),
      mode: "create",
    },
  };
});
