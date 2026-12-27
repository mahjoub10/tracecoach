/**
 * The good practices followed by the guide. Each one is judged on what was seen in the conversations, not on what is installed:
 * without an occasion to use a tool, not having it is no fault.
 */
import type { Locale } from "../shared/locale.ts";
import type { Practice } from "../shared/types.ts";
import { type ClaudeConfig, unique } from "./config.ts";
import { join, list, type Paths, walk } from "./files.ts";
import { modelAdvice } from "./modelAdvice.ts";
import { RULES } from "./rules/base.ts";
import "./rules/index.ts";
import { riskyCommands } from "./rules/safety.ts";
import { combine, count, type Group, longShare, type Stats, sum } from "./stats.ts";
import { isCodeChange } from "./verify.ts";

/** Longest CLAUDE.md that is still a short one, in lines. */
const MEMORY_LINES = 200;

/** A change of this many code files deserves a plan. */
const BIG_CHANGE = 5;
/** Below this, a share of failures means nothing. */
const MIN_CALLS = 10;

/** What was seen, from which every practice is judged. */
interface Observed {
  stats: Stats;
  config: ClaudeConfig;
  sessions: number;
  /** Conversations where a CLAUDE.md was loaded. */
  loaded: number;
  /** Part of the cost spent in very long conversations. */
  large: number;
  /** Small requests given to a powerful model. */
  quick: number;
  /** Part of the tools that failed. */
  failed: number;
  /** Lines of the longest CLAUDE.md. */
  longest: number;
  /** Skills and sub-agents written by the user, in their Claude folder and in their projects. */
  skills: number;
  agents: number;
  /** Times they were used, whoever wrote them. */
  skillUses: number;
  agentUses: number;
  /** Conversations with a big change, and those of them that had a plan. */
  big: number;
  planned: number;
  /** MCP servers used. */
  servers: number;
  calls: number;
  /** Working folders, and those where reading .env is refused. */
  folders: number;
  safe: number;
  /** Whether one of these rules found something to improve. */
  needs: (...rules: string[]) => boolean;
  /** Sensitive commands run. */
  risky: number;
}

function observe(paths: Paths, groups: Group[], l: Locale): Observed {
  const [stats, config] = combine(groups);
  const calls = [...stats.calls.values()];
  const folders = unique([paths.claude, ...groups.map(([, c]) => join(c.cwd, ".claude"))]);
  const places = [...Map.groupBy(groups, ([, c]) => c.cwd).values()].map(combine);
  const bySession = [...Map.groupBy(calls, (c) => c.session).values()];
  const big = bySession.filter((all) => new Set(all.filter(isCodeChange).map((c) => c.detail)).size >= BIG_CHANGE);
  const needs = (...ids: string[]) =>
    RULES.filter((r) => ids.includes(r.id)).some(({ check, on }) =>
      (on === "all" ? [[stats, config] as Group] : places).some(
        ([s, c]) => check({ stats: s, config: c, groups: on === "all" ? places : [[s, c]], paths, l }) !== null,
      ),
    );
  const light = modelAdvice(stats, l).filter((r) => r.advice === "haiku");
  return {
    stats,
    config,
    sessions: groups.length,
    loaded: count(groups, ([, c]) => Object.keys(c.claudeMd).length > 0),
    large: longShare(stats),
    quick: sum(light, (r) => r.messages),
    failed: count(calls, (c) => c.error) / (calls.length || 1),
    longest: Math.max(0, ...Object.values(config.claudeMd)),
    skills: sum(folders, (f) => count(list(join(f, "skills")), (s) => list(s.path).some((x) => x.name === "SKILL.md"))),
    agents: sum(folders, (f) => count(walk(join(f, "agents")), (p) => p.endsWith(".md"))),
    skillUses: count(calls, (c) => c.name === "Skill" && !c.detail.startsWith("coach:")),
    agentUses: stats.agents.size,
    big: big.length,
    planned: count(big, (all) => all.some((c) => c.name === "ExitPlanMode")),
    servers: new Set(calls.filter((c) => c.name.startsWith("mcp__")).map((c) => c.name.split("__")[1])).size,
    risky: riskyCommands(stats, l.t).length,
    calls: calls.length,
    folders: places.length,
    safe: count(places, ([, c]) => c.env === "full"),
    needs,
  };
}

/** Missed when a rule found where it would have helped, in place when it was used; otherwise there was no occasion. */
const judge = (missed: boolean, uses: number): boolean | null => (missed ? false : uses > 0 ? true : null);

/** How conversations are led: length, cache, model, folder. */
function conversationPractices({ stats, sessions, loaded, large, quick }: Observed, { t, percent }: Locale): Practice[] {
  const answers = stats.main().length;
  return [
    {
      id: "short",
      gain: t("coût", "cost"),
      done: answers ? large <= 0.2 : null,
      cases: answers,
      title: t("Garder des conversations courtes", "Keep conversations short"),
      proof: t(
        `${percent(large)} de ton coût vient de conversations de plus de 150 k tokens`,
        `${percent(large)} of your cost comes from conversations over 150k tokens`,
      ),
      how: t(
        "Tape /clear quand tu changes de sujet, /compact si tu continues. /btw répond à une question sans l'ajouter à la conversation.",
        "Type /clear when you change topic, /compact when you carry on. /btw answers a question without adding it to the conversation.",
      ),
    },
    {
      id: "cache",
      gain: t("coût", "cost"),
      done: answers ? stats.cacheRate >= 0.8 : null,
      cases: answers,
      title: t("Profiter du cache", "Make the most of the cache"),
      proof: t(
        `${percent(stats.cacheRate)} des tokens lus viennent du cache`,
        `${percent(stats.cacheRate)} of the tokens read come from the cache`,
      ),
      how: t(
        "Choisis le modèle et les réglages au début, puis enchaîne sans longue pause.",
        "Choose the model and settings at the start, then carry on without a long break.",
      ),
    },
    {
      id: "model",
      gain: t("coût", "cost"),
      done: stats.prompts ? quick <= 0.2 * stats.prompts : null,
      cases: stats.prompts,
      title: t("Choisir le modèle selon la tâche", "Choose the model to suit the task"),
      proof: t(
        `${quick} petites demandes sur ${stats.prompts} ont utilisé un modèle puissant`,
        `${quick} small requests out of ${stats.prompts} used a powerful model`,
      ),
      how: t(
        "Haiku pour une question rapide, Sonnet au quotidien, Opus pour le difficile.",
        "Haiku for a quick question, Sonnet every day, Opus for hard work.",
      ),
    },
    {
      id: "folder",
      gain: t("qualité", "quality"),
      done: loaded >= 0.8 * sessions,
      cases: sessions,
      title: t("Lancer Claude dans le dossier du projet", "Start Claude in the project folder"),
      proof: t(
        `un CLAUDE.md était chargé dans ${loaded} conversations sur ${sessions}`,
        `a CLAUDE.md was loaded in ${loaded} conversations out of ${sessions}`,
      ),
      how: t(
        "Fais cd vers le projet avant claude : il charge sa mémoire, ses skills et ses réglages.",
        "Run cd to the project before claude: it loads its memory, skills and settings.",
      ),
    },
  ];
}

/** What extends Claude: memory, skills, sub-agents, hooks, MCP servers. */
function toolingPractices(
  { config, sessions, longest, skills, agents, skillUses, agentUses, servers, needs }: Observed,
  { t }: Locale,
): Practice[] {
  return [
    {
      id: "memory",
      gain: t("coût", "cost"),
      done: longest > 0 && longest <= MEMORY_LINES,
      cases: sessions,
      title: t("Avoir un CLAUDE.md court et utile", "Have a short, useful CLAUDE.md"),
      proof: longest
        ? t(`le plus long fait ${longest} lignes`, `the longest has ${longest} lines`)
        : t("aucun CLAUDE.md chargé", "no CLAUDE.md loaded"),
      how: t(
        "Moins de 200 lignes : commandes, conventions, pièges. Il est relu à chaque étape.",
        "Under 200 lines: commands, conventions, pitfalls. It is read again at every step.",
      ),
    },
    {
      id: "skills",
      gain: t("performance", "performance"),
      done: judge(needs("missing_skill"), skillUses),
      cases: skillUses,
      title: t("Transformer les routines en skills", "Turn routines into skills"),
      proof: t(
        `${skills} skill(s) écrit(s) par toi, ${skillUses} utilisation(s)`,
        `${skills} skill(s) written by you, ${skillUses} use(s)`,
      ),
      how: t(
        "Dès que tu expliques trois fois la même procédure, demande à Claude d'en faire un skill.",
        "As soon as you explain the same procedure three times, ask Claude to make it a skill.",
      ),
    },
    {
      id: "agents",
      gain: t("coût", "cost"),
      done: judge(needs("explorer_agent", "tester_agent", "system_agent", "reviewer_agent"), agentUses),
      cases: agentUses,
      title: t("Confier les recherches à des sous-agents", "Hand searches over to sub-agents"),
      proof: t(
        `${agents} sous-agent(s) écrit(s) par toi, ${agentUses} lancé(s)`,
        `${agents} sub-agent(s) written by you, ${agentUses} started`,
      ),
      how: t(
        "Un sous-agent en Haiku lit, cherche ou teste, et ne renvoie qu'un résumé.",
        "A sub-agent on Haiku reads, searches or tests, and only returns a summary.",
      ),
    },
    {
      id: "hooks",
      gain: t("performance", "performance"),
      // Configured does not mean that it works: only a broken one can be told.
      done: needs("broken_hooks") ? false : null,
      cases: 0,
      title: t("Garder des hooks qui marchent", "Keep hooks that work"),
      proof: config.hooks.length
        ? t(
            `hooks configurés : ${config.hooks.join(", ")}, dernier résultat inconnu`,
            `hooks configured: ${config.hooks.join(", ")}, last result unknown`,
          )
        : t("aucun hook", "no hook"),
      how: t(
        "Un hook de type command se lance à chaque fois sans appeler de modèle : notification, formatage, blocage. Ceux de type prompt ou agent en appellent un, même sans rien afficher. Vérifie-les avec /hooks : un hook peut échouer.",
        "A hook of type command runs every time without calling a model: notification, formatting, blocking. Those of type prompt or agent call one, even when they print nothing. Check them with /hooks: a hook can fail.",
      ),
    },
    {
      id: "mcp",
      gain: t("performance", "performance"),
      done: judge(needs("browser_mcp", "docs_mcp"), servers),
      cases: servers,
      title: t("Brancher les bons MCP", "Plug in the right MCP servers"),
      proof: t(`${servers} serveur(s) MCP utilisé(s)`, `${servers} MCP server(s) used`),
      how: t(
        "Un MCP évite les copier-coller : navigateur, documentation, base de données. Garde seulement ceux qui servent.",
        "An MCP server saves copy and paste: browser, documentation, database. Keep only the ones you use.",
      ),
    },
  ];
}

/** How the work is made safe: plans, permissions, failures. */
function workPractices({ config, big, planned, risky, failed, calls, folders, safe }: Observed, { t, percent }: Locale): Practice[] {
  return [
    {
      id: "plan",
      gain: t("qualité", "quality"),
      done: big ? planned >= big / 2 : null,
      cases: big,
      title: t("Planifier avant les gros changements", "Plan before big changes"),
      proof: t(
        `${planned} plan(s) pour ${big} conversation(s) avec ${BIG_CHANGE} fichiers de code modifiés ou plus`,
        `${planned} plan(s) for ${big} conversation(s) with ${BIG_CHANGE} code files changed or more`,
      ),
      how: t(
        "Commence par /plan : corriger un plan coûte bien moins cher que corriger du code.",
        "Start with /plan: fixing a plan costs far less than fixing code.",
      ),
    },
    {
      id: "safety",
      gain: t("sécurité", "safety"),
      done: safe === folders && config.mode !== "bypassPermissions",
      cases: folders,
      title: t("Protéger les secrets et les commandes sensibles", "Protect secrets and sensitive commands"),
      proof: t(
        `lecture des .env refusée dans ${safe} dossier(s) sur ${folders}, ${risky} commande(s) sensible(s)`,
        `reading .env refused in ${safe} folder(s) out of ${folders}, ${risky} sensitive command(s)`,
      ),
      how: t(
        "Interdis la lecture des .env et demande une confirmation avant rm -r ou sudo.",
        "Forbid reading .env files and ask for confirmation before rm -r or sudo.",
      ),
    },
    {
      id: "failures",
      gain: t("performance", "performance"),
      done: calls >= MIN_CALLS ? failed <= 0.1 : null,
      cases: calls,
      title: t("Éviter les échecs répétés", "Avoid repeated failures"),
      proof: t(`${percent(failed)} des outils échouent`, `${percent(failed)} of the tools fail`),
      how: t(
        "Quand une commande échoue deux fois, note la bonne dans CLAUDE.md.",
        "When a command fails twice, write the right one in CLAUDE.md.",
      ),
    },
  ];
}

/** Every practice, in the order shown. */
export function practices(paths: Paths, groups: Group[], l: Locale): Practice[] {
  const observed = observe(paths, groups, l);
  return [...conversationPractices(observed, l), ...toolingPractices(observed, l), ...workPractices(observed, l)];
}
