/** Questions asked again after an improvement, to compare before and after. */
import { forgetTrials, interrupted, measure, modelOf, questionOf, readTrials, type Trial } from "../../engine/compare.ts";
import { sessionCwd, sessionPaths } from "../../engine/sessions.ts";
import { sessionStats } from "../../engine/stats.ts";
import type { Comparison, Improvement, Replay, Try } from "../../shared/types.ts";
import { DONE, type Routes } from "../http.ts";
import type { Services } from "../services.ts";

/** What is needed to ask this question again. */
function replayOf(services: Services, session: string | null, turn: number): Replay {
  const path = services.pathOf(session);
  return { source: session!, turn, text: questionOf(path, turn), cwd: sessionCwd(path), model: modelOf(sessionStats(path), turn) };
}

/** Why a try has no result, or null. */
function errorOf(services: Services, session: string, path: string | undefined): string | null {
  const state = services.runOf(session)?.state;
  // A server started since then knows nothing about the run: the conversation tells.
  const cut = state ? state.stopped : path !== undefined && interrupted(sessionStats(path), 1);
  return cut ? services.l.t("Interrompu", "Interrupted") : (state?.error ?? null);
}

function tryOf(services: Services, session: string, path: string | undefined): Omit<Try, "actions"> {
  return {
    session: path ? session : null,
    running: services.runOf(session)?.state.running ?? false,
    error: errorOf(services, session, path),
    used: path ? measure(sessionStats(path), 1) : null,
  };
}

/** `trials` are all about the same question, the first one first. */
function comparisonOf(services: Services, trials: Trial[], files: Map<string, string>, accepted: Improvement[]): Comparison {
  const { source, turn } = trials[0]!;
  const stats = sessionStats(files.get(source)!);
  const original = measure(stats, turn);
  let since = Date.parse(original?.at ?? "");
  const tries = trials.map(({ session }): Try => {
    const one = tryOf(services, session, files.get(session));
    const at = Date.parse(one.used?.at ?? "");
    const actions = accepted.filter((a) => Date.parse(a.date) > since && Date.parse(a.date) <= at).map((a) => a.action);
    if (at) since = at;
    return { ...one, actions };
  });
  return { source, turn, question: [...stats.turns.values()][turn - 1]?.text ?? "", original, tries };
}

/** The latest first; only those about one conversation when it is given. */
function comparisons(services: Services, session: string | null): Comparison[] {
  const files = sessionPaths(services.paths.projects);
  const accepted = services.improvements.list(services.l);
  const byQuestion = Map.groupBy(readTrials(services.paths), (t) => `${t.source} ${t.turn}`);
  return [...byQuestion.values()]
    .filter((trials) => files.has(trials[0]!.source))
    .filter((trials) => !session || trials.some((t) => t.source === session || t.session === session))
    .map((trials) => comparisonOf(services, trials, files, accepted))
    .reverse();
}

export const comparisonRoutes = (services: Services): Routes => ({
  "GET /api/replay": ({ query }) => replayOf(services, query.get("session"), Number(query.get("turn"))),
  "GET /api/comparisons": ({ query }) => comparisons(services, query.get("session")),
  "POST /api/comparisons/reset": ({ body }) => {
    forgetTrials(services.paths, String(body.source), Number(body.turn));
    return DONE;
  },
});
