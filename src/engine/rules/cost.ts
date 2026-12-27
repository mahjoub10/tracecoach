/** Cost, context and choice of the model. */
import { modelAdvice } from "../modelAdvice.ts";
import { coldAnswers, LARGE_CONTEXT, sum } from "../stats.ts";
import { MAIN } from "../transcripts.ts";
import { inClaude, rule } from "./base.ts";

rule("large_context", ({ stats, l: { t, tokens, usd } }) => {
  const large = stats.main().filter((a) => a.context > LARGE_CONTEXT);
  if (large.length < 3) return null;
  const top = tokens(large.reduce((n, a) => Math.max(n, a.context), 0));
  const cost = usd(sum(large, (a) => a.cost ?? 0));
  return {
    level: "high",
    kind: "habit",
    category: "context",
    action: t("Vider ou résumer la conversation entre deux sujets", "Clear or compact the conversation between two topics"),
    title: t("Conversation très longue", "Very long conversation"),
    evidence: t(
      `${large.length} réponses ont relu plus de 150 k tokens (maximum ${top}), pour ${cost} au total.`,
      `${large.length} answers read more than 150k tokens again (maximum ${top}), for ${cost} in total.`,
    ),
    advice: t(
      "Tout l'historique est relu à chaque étape. Tape /clear quand tu changes de sujet, ou /compact pour garder un résumé si tu continues sur le même.",
      "The whole history is read again at every step. Type /clear when you change topic, or /compact to keep a summary when you carry on with the same one.",
    ),
    solution: {
      label: t("À taper dans Claude Code", "To type in Claude Code"),
      path: null,
      mode: null,
      code: t(
        "/compact garde les décisions, les fichiers modifiés et ce qui reste à faire",
        "/compact keep the decisions, the changed files and what is left to do",
      ),
    },
  };
});

rule("lost_cache", ({ stats, l: { t, usd } }) => {
  const cold = coldAnswers(stats.answers.values());
  if (cold.length < 2) return null;
  const cost = usd(sum(cold, (c) => c.answer.cost ?? 0));
  const pauses = cold.filter((c) => c.pause).length;
  return {
    level: "tip",
    kind: "habit",
    category: "cost",
    action: t("Repartir d'une session neuve après une longue pause", "Start a new session after a long break"),
    title: t("Cache perdu en cours de session", "Cache lost during the session"),
    evidence: t(
      `${cold.length} fois, dont ${pauses} après une pause, une grande partie de la conversation a été renvoyée au plein tarif (${cost} pour ces appels).`,
      `${cold.length} times, ${pauses} of them after a break, most of the conversation was sent again at full price (${cost} for these calls).`,
    ),
    advice: t(
      "Causes fréquentes : une longue pause, un changement de modèle, de réglage ou de serveur MCP, un /compact. Après une longue pause, repars plutôt d'une session neuve avec /clear.",
      "Common causes: a long break, a change of model, setting or MCP server, a /compact. After a long break, prefer a new session with /clear.",
    ),
  };
});

rule("good_cache", ({ stats, l: { t, percent } }) => {
  if (stats.answers.size < 10 || stats.cacheRate < 0.8) return null;
  return {
    level: "good",
    kind: "habit",
    category: "cost",
    action: t("Rien à changer", "Nothing to change"),
    title: t("Cache bien utilisé", "Cache well used"),
    evidence: t(
      `${percent(stats.cacheRate)} des tokens lus viennent du cache, bien moins cher.`,
      `${percent(stats.cacheRate)} of the tokens read come from the cache, which is much cheaper.`,
    ),
    advice: t("Rien à changer.", "Nothing to change."),
  };
});

rule("cheaper_model", ({ stats, paths, l }) => {
  const { t, usd } = l;
  const rows = modelAdvice(stats, l).filter((r) => r.advice !== "opus");
  const saving = sum(rows, (r) => r.cost - r.estimate);
  if (saving < 0.3) return null;
  const name = (model: string) => model[0]!.toUpperCase() + model.slice(1);
  return {
    level: "tip",
    kind: "model",
    category: "model",
    saving,
    action: t("Choisir le modèle selon la tâche", "Choose the model to suit the task"),
    title: t("Un modèle puissant sert à des tâches simples", "A powerful model is used for simple tasks"),
    evidence: rows
      .map((r) =>
        t(
          `${r.task} : ${r.messages} message${r.messages > 1 ? "s" : ""}, ${usd(r.cost)}, environ ${usd(r.estimate)} avec ${name(r.advice)}`,
          `${r.task}: ${r.messages} message${r.messages > 1 ? "s" : ""}, ${usd(r.cost)}, about ${usd(r.estimate)} with ${name(r.advice)}`,
        ),
      )
      .join(t(" ; ", "; ")),
    advice: t(
      "Mets Sonnet par défaut, puis lance claude --model opus pour une tâche difficile, ou claude --model haiku pour une question rapide. Choisis au début de la conversation : en changer au milieu fait relire tout l'historique au plein tarif. L'estimation garde le même nombre de tokens ; un modèle plus léger peut avoir besoin de plus d'étapes.",
      "Make Sonnet the default, then run claude --model opus for a hard task, or claude --model haiku for a quick question. Choose at the start of the conversation: switching halfway sends the whole history again at full price. The estimate keeps the same number of tokens; a lighter model may need more steps.",
    ),
    solution: {
      label: t("Sonnet par défaut, à fusionner dans ce fichier", "Sonnet by default, to merge into this file"),
      code: '{ "model": "sonnet" }',
      path: inClaude(paths, "settings.json"),
      mode: "merge",
    },
  };
});

rule("large_results", ({ stats, l: { t } }) => {
  const large = [...stats.calls.values()].filter((c) => c.size > 20_000 && c.agent === MAIN).sort((a, b) => b.size - a.size);
  if (large.length < 2) return null;
  const examples = large
    .slice(0, 3)
    .map((c) => `${c.name} ${c.detail.split("\n")[0]!.slice(0, 50)}`)
    .join("; ");
  return {
    level: "tip",
    kind: "habit",
    category: "context",
    action: t("Filtrer les gros résultats", "Filter large results"),
    title: t("Des résultats d'outils très volumineux", "Very large tool results"),
    evidence: t(
      `${large.length} résultats de plus de 20 000 caractères. Les plus gros : ${examples}`,
      `${large.length} results of more than 20,000 characters. The largest: ${examples}`,
    ),
    advice: t(
      "Ils restent dans la conversation et sont relus à chaque étape. Filtre la sortie (grep, head) ou confie la lecture à un sous-agent.",
      "They stay in the conversation and are read again at every step. Filter the output (grep, head) or hand the reading to a sub-agent.",
    ),
  };
});
