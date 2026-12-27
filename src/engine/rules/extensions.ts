/** Skills, MCP servers and status line. */

import { cut } from "../files.ts";
import { projectSkill, SKILL_NAME } from "../proposals.ts";
import { signature } from "../shell.ts";
import { count, tally } from "../stats.ts";
import { inClaude, rule } from "./base.ts";

const BROWSER = /--headless|playwright|puppeteer|remote-debugging-port/;
const DOCS = /docs?\b|documentation|readthedocs|github\.com/i;
/** Copied next to the settings when the status line is accepted. */
const STATUS_SCRIPT = "statusline.mjs";

rule("missing_skill", ({ stats, config, paths, l: { t } }) => {
  const commands = stats.commands();
  const repeated = tally(commands.flatMap((c) => signature(c) ?? []))
    .slice(0, 6)
    .filter(([, n]) => n >= 4);
  if (repeated.length < 2 || config.skills.includes(SKILL_NAME)) return null;
  const examples = repeated.map(([name, n]) => {
    const [usual] = tally(commands.filter((c) => signature(c) === name && !c.includes("''")));
    return {
      name,
      count: n,
      code: cut(
        (usual?.[0] ?? name)
          .split(/\s+/)
          .join(" ")
          .replace(/\s*\d?>\s*$/, ""),
        120,
      ),
    };
  });
  return {
    level: "tip",
    kind: "skill",
    category: "skill",
    action: t("Créer un skill avec les commandes habituelles", "Create a skill with the usual commands"),
    title: t(
      "Des commandes reviennent souvent : un skill éviterait de les redécouvrir",
      "Some commands keep coming back: a skill would save finding them again",
    ),
    evidence: repeated.map(([name, n]) => `${name} ×${n}`).join(", "),
    advice: t(
      "Un skill décrit une procédure une fois pour toutes. Claude le charge seulement quand il en a besoin. Utile si ces commandes servent à une même tâche que tu refais souvent.",
      "A skill describes a procedure once and for all. Claude only loads it when needed. Useful if these commands belong to a task you often repeat.",
    ),
    solution: {
      label: t("Point de départ, à compléter", "Starting point, to complete"),
      code: projectSkill(examples, t),
      path: `${paths.short(config.cwd)}/.claude/skills/${SKILL_NAME}/SKILL.md`,
      mode: "create",
    },
  };
});

rule("browser_mcp", ({ stats, config, l: { t } }) => {
  const calls = [...stats.calls.values()];
  const found = count(calls, (c) => c.name === "Bash" && BROWSER.test(c.detail));
  const names = [...config.mcp, ...calls.map((c) => c.name).filter((n) => n.startsWith("mcp__"))].join(" ");
  if (found < 2 || /playwright|chrome|browser/i.test(names)) return null;
  return {
    level: "tip",
    kind: "mcp",
    category: "mcp",
    action: t("Ajouter le MCP Playwright", "Add the Playwright MCP server"),
    title: t("Il manque un MCP pour piloter le navigateur", "An MCP server to drive the browser is missing"),
    evidence: t(
      `${found} commandes ont lancé un navigateur avec des scripts écrits à la main.`,
      `${found} commands started a browser with hand-written scripts.`,
    ),
    advice: t(
      "Le MCP Playwright donne à Claude des outils prêts à l'emploi : ouvrir une page, cliquer, capturer l'écran.",
      "The Playwright MCP server gives Claude ready-made tools: open a page, click, take a screenshot.",
    ),
    solution: {
      label: t("À lancer dans un terminal", "To run in a terminal"),
      code: "claude mcp add playwright --scope user -- npx @playwright/mcp@latest",
      path: null,
      mode: "mcp",
    },
  };
});

rule("docs_mcp", ({ stats, config, l: { t } }) => {
  const found = count(stats.calls.values(), (c) => (c.name === "WebFetch" || c.name === "WebSearch") && DOCS.test(c.detail));
  if (found < 5 || config.mcp.some((n) => /context7|docs/.test(n))) return null;
  return {
    level: "info",
    kind: "mcp",
    category: "mcp",
    action: t("Ajouter un MCP de documentation", "Add a documentation MCP server"),
    title: t("Un MCP de documentation éviterait des recherches web", "A documentation MCP server would save web searches"),
    evidence: t(`${found} recherches ou lectures de documentation sur le web.`, `${found} documentation searches or reads on the web.`),
    advice: t(
      "Context7 fournit la documentation à jour des bibliothèques. Il envoie tes questions à un service externe.",
      "Context7 provides up-to-date library documentation. It sends your questions to an external service.",
    ),
    solution: {
      label: t("À lancer dans un terminal", "To run in a terminal"),
      code: "claude mcp add context7 --scope user -- npx -y @upstash/context7-mcp",
      path: null,
      mode: "mcp",
    },
  };
});

rule("unused_mcp", ({ stats, config, l: { t } }) => {
  const used = new Set([...stats.calls.values()].filter((c) => c.name.startsWith("mcp__")).map((c) => c.name.split("__")[1]));
  const unused = config.mcp.filter((n) => !used.has(n.replace(/[^\w-]/g, "_")));
  if (!unused.length || stats.calls.size < 20) return null;
  return {
    level: "info",
    kind: "mcp",
    category: "mcp",
    action: t("Retirer les MCP inutiles", "Remove unused MCP servers"),
    title: t("Serveurs MCP configurés mais pas utilisés ici", "MCP servers configured but not used here"),
    evidence: unused.join(", "),
    advice: t(
      "Chaque serveur peut alourdir le contexte. Retire ceux dont tu ne te sers jamais.",
      "Each server can weigh on the context. Remove the ones you never use.",
    ),
    solution: {
      label: t("À lancer dans un terminal", "To run in a terminal"),
      code: `claude mcp remove ${unused[0]}`,
      path: null,
      mode: null,
    },
  };
});

rule("status_line", ({ stats, config, paths, l: { t } }) => {
  if (config.statusLine || stats.calls.size < 20) return null;
  const script = `${paths.data}/${STATUS_SCRIPT}`.replaceAll("\\", "/");
  return {
    level: "tip",
    kind: "setting",
    category: "context",
    action: t("Afficher contexte et limites sous la zone de saisie", "Show context and limits below the input box"),
    title: t("Tu ne vois pas tes limites pendant que tu travailles", "You cannot see your limits while you work"),
    evidence: t("Aucune barre d'état (statusLine) dans tes réglages.", "No status line in your settings."),
    advice: t(
      "Cette barre montre le modèle, la taille de la conversation, tes limites et leur remise à zéro. Elle ne coûte aucun token. Elle note aussi tes limites au fil du temps, pour expliquer ce qui les fait monter.",
      "This line shows the model, the size of the conversation, your limits and when they reset. It costs no token. It also records your limits over time, to explain what makes them rise.",
    ),
    solution: {
      label: t("À fusionner dans ce fichier", "To merge into this file"),
      path: inClaude(paths, "settings.json"),
      mode: "merge",
      script: STATUS_SCRIPT,
      code: JSON.stringify({ statusLine: { type: "command", command: `node "${script}"` } }, null, 2),
    },
  };
});
