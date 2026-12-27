/**
 * Proposed files: CLAUDE.md, sub-agents and skill, ready to read then install.
 * Nothing is written here (see improvements.ts). Only names are read (scripts, folders), never values.
 */
import type { T } from "../shared/locale.ts";
import { unique } from "./config.ts";
import { basename, exists, isFile, isObject, join, list, parseJson, readText } from "./files.ts";

const MARKERS = ["pyproject.toml", "package.json", "pom.xml", "Makefile", "docker-compose.yml", "README.md", "Cargo.toml", "go.mod"];
const HIDDEN = new Set(["node_modules", "dist", "build", "target", "__pycache__", "venv"]);
export const SKILL_NAME = "project-routine";

const agent = (name: string, description: string, tools: string, model: string, body: string): string =>
  `---\nname: ${name}\ndescription: ${description}\ntools: ${tools}\nmodel: ${model}\n---\n${body}\n`;

export const explorer = (t: T): string =>
  agent(
    "explorer",
    t(
      "À utiliser pour chercher dans le code, lire plusieurs fichiers ou des pages web et rendre un résumé. Lecture seule.",
      "Use it to search the code, read several files or web pages and return a summary. Read only.",
    ),
    "Read, Grep, Glob, Bash, WebFetch, WebSearch",
    "haiku",
    t(
      `Tu explores et tu résumes, sans rien modifier : Bash ne sert qu'à chercher et à lire (rg, grep, find, git log).
Rends seulement : la réponse, les fichiers utiles (chemin:ligne), et ce que tu n'as pas trouvé.
Ne recopie pas de longs extraits.`,
      `You explore and summarise, without changing anything: Bash is only for searching and reading (rg, grep, find, git log).
Return only: the answer, the useful files (path:line), and what you did not find.
Do not copy long extracts.`,
    ),
  );

/** One line for the memory of the user: without it, Claude seldom starts a sub-agent by itself. */
export const delegation = (agentName: string, t: T): string =>
  t(
    `- Pour chercher dans plusieurs fichiers ou sur le web, ou lire de longs résultats, lance le sous-agent ${agentName} sans me demander. Si une ou deux commandes suffisent, fais-le directement.`,
    `- To search several files or the web, or read long results, start the ${agentName} sub-agent without asking me. If one or two commands are enough, do it directly.`,
  );

/** Completes a line that only spoke of files. */
export const webDelegation = (agentName: string, t: T): string =>
  t(
    `- Pour les recherches sur le web aussi, lance le sous-agent ${agentName} sans me demander. Si une ou deux recherches suffisent, fais-les directement.`,
    `- For searches on the web too, start the ${agentName} sub-agent without asking me. If one or two searches are enough, make them directly.`,
  );

export const tester = (t: T): string =>
  agent(
    "tester",
    t(
      "À utiliser après une modification pour lancer les tests, le lint et le build, puis résumer les échecs.",
      "Use it after a change to run the tests, the linter and the build, then summarise the failures.",
    ),
    "Bash, Read, Grep, Glob",
    "haiku",
    t(
      `Tu lances les vérifications du projet (voir CLAUDE.md) et tu résumes. Tu ne corriges rien.
Rends : la commande lancée, le nombre de tests réussis et échoués, puis pour chaque échec
le fichier, la ligne et le message utile. Pas de sortie complète.
Si une commande n'existe pas, dis-le au lieu d'en inventer une.`,
      `You run the project's checks (see CLAUDE.md) and summarise. You fix nothing.
Return: the command run, the number of tests passed and failed, then for each failure
the file, the line and the useful message. No full output.
If a command does not exist, say so instead of inventing one.`,
    ),
  );

export const system = (t: T): string =>
  agent(
    "system",
    t(
      "À utiliser pour vérifier l'état de la machine (mémoire, CPU, disque, ports, conteneurs Docker).",
      "Use it to check the state of the computer (memory, CPU, disk, ports, Docker containers).",
    ),
    "Bash",
    "haiku",
    t(
      `Tu observes l'état de la machine et tu résumes en quelques lignes, avec les chiffres.
Tu n'arrêtes, ne supprimes et n'installes rien : tu proposes, et la conversation principale décide.`,
      `You observe the state of the computer and summarise it in a few lines, with figures.
You stop, delete and install nothing: you suggest, and the main conversation decides.`,
    ),
  );

export const reviewer = (t: T): string =>
  agent(
    "reviewer",
    t(
      "À utiliser après une modification importante du code pour relire les changements avant de conclure.",
      "Use it after a major code change to review it before concluding.",
    ),
    "Read, Grep, Glob, Bash",
    "sonnet",
    t(
      `Tu relis les changements (git diff, ou les fichiers indiqués). Tu ne modifies rien.
Cherche, dans cet ordre : erreurs de logique, cas limites, sécurité, tests manquants, complexité inutile.
Pour chaque problème : fichier:ligne, scénario concret qui échoue, correction proposée.
S'il n'y a rien d'important, dis-le simplement.`,
      `You review the changes (git diff, or the files given). You change nothing.
Look for, in this order: logic errors, edge cases, security, missing tests, needless complexity.
For each problem: file:line, a concrete failing scenario, a suggested fix.
If there is nothing important, just say so.`,
    ),
  );

export function projectSkill(examples: { name: string; count: number; code: string }[], t: T): string {
  const steps = examples
    .map(
      (e) =>
        t(`- \`${e.name}\` (vu ${e.count} fois), par exemple :`, `- \`${e.name}\` (seen ${e.count} times), for example:`) +
        `\n\n      ${e.code}`,
    )
    .join("\n");
  return `---
name: ${SKILL_NAME}
description: ${t("Lancer, vérifier et dépanner ce projet. À utiliser avant de démarrer un service ou de tester.", "Run, check and troubleshoot this project. Use it before starting a service or testing.")}
---
# ${t("Commandes habituelles", "Usual commands")}

${steps}

# ${t("À compléter", "To complete")}

- ${t("L'ordre des étapes :", "The order of the steps:")}
- ${t("Comment vérifier que ça marche :", "How to check that it works:")}
- ${t("Pièges connus :", "Known pitfalls:")}
`;
}

export const isProject = (folder: string): boolean => MARKERS.some((name) => isFile(join(folder, name)));

export const visibleFolders = (folder: string) => list(folder).filter((f) => f.folder && !f.name.startsWith(".") && !HIDDEN.has(f.name));

/** Commands worked out from the project files, one level down included (web/, api/…). */
function projectCommands(folder: string): string[] {
  const found: string[] = [];
  for (const place of [folder, ...visibleFolders(folder).map((f) => f.path)]) {
    const prefix = place === folder ? "" : `cd ${basename(place)} && `;
    const add = (command: string) => found.push(prefix + command);
    const python = readText(join(place, "pyproject.toml"));
    if (python) {
      const run = exists(join(place, "uv.lock")) ? "uv run " : "";
      const scripts = /^\[project\.scripts\]\s*\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(python)?.[1] ?? "";
      for (const m of scripts.matchAll(/^["']?([\w.-]+)["']?\s*=/gm)) add(run + m[1]);
      for (const tool of ["pytest", "ruff check"]) if (python.includes(tool.split(" ")[0]!)) add(run + tool);
    }
    const node = parseJson(readText(join(place, "package.json")) ?? "{}");
    if (isObject(node) && isObject(node.scripts)) for (const name of Object.keys(node.scripts)) add(`npm run ${name}`);
    if (exists(join(place, "pom.xml"))) add(`${exists(join(place, "mvnw")) ? "./mvnw" : "mvn"} test`);
    if (exists(join(place, "Cargo.toml"))) add("cargo test");
    if (exists(join(place, "go.mod"))) add("go test ./...");
    for (const m of (readText(join(place, "Makefile")) ?? "").matchAll(/^([a-z][\w-]*):/gm)) add(`make ${m[1]}`);
    if (["docker-compose.yml", "compose.yaml", "compose.yml"].some((n) => exists(join(place, n)))) add("docker compose up -d");
  }
  return unique(found).slice(0, 15);
}

export function claudeMd(folder: string, t: T): string {
  const todo = t("À compléter", "To complete");
  const commands =
    projectCommands(folder)
      .map((c) => `- \`${c}\``)
      .join("\n") || `- ${todo}`;
  const layout =
    visibleFolders(folder)
      .slice(0, 10)
      .map((f) => t(`- \`${f.name}/\` : à compléter`, `- \`${f.name}/\`: to complete`))
      .join("\n") || `- ${todo}`;
  const readme = exists(join(folder, "README.md"))
    ? `${t("Voir README.md pour la présentation.", "See README.md for the overview.")}\n`
    : "";
  return `# ${basename(folder)}

${readme}
## ${t("Commandes", "Commands")}
${commands}

## ${t("Organisation", "Layout")}
${layout}

## ${t("Règles", "Rules")}
- ${t("Lancer les tests avant de dire que c'est terminé.", "Run the tests before saying the work is done.")}
- ${t("Ne jamais lire ni afficher les fichiers .env et les secrets.", "Never read or show .env files and secrets.")}
- ${t("Demander avant de supprimer, d'installer ou de publier.", "Ask before deleting, installing or publishing.")}

## ${t("Pièges connus", "Known pitfalls")}
- ${t("À compléter : note ici chaque erreur que Claude ne doit pas refaire.", "To complete: write here each mistake Claude must not repeat.")}
`;
}
