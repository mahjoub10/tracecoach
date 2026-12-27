import { useMemo } from "react";
import { useCoach, useComparisons, useGraph, useLiveSession } from "../../hooks";
import { contextState } from "../../logic/context";
import { summarizeTurns, totals } from "../../logic/session";

/** Everything known about a conversation, live or at a past step: its state, its advice and its comparisons. */
export function useConversation(current: string | null, content: boolean, step: number | null) {
  const live = useLiveSession(current, content);
  const { run } = live;
  const view = useGraph(live, current, step);
  const turns = useMemo(() => summarizeTurns(view.session), [view.session]);
  const context = useMemo(() => contextState(view.session), [view.session]);

  // Advice is asked again at each new message, and at the end of the work.
  const { running: working, lastContext } = useMemo(() => totals(live.session), [live.session]);
  const stage = `${live.session.turns.length}:${working}`;
  const { coach, error, reload } = useCoach(current, stage);
  const comparisons = useComparisons(current, `${stage}:${run?.running}`);
  const ready = coach?.agent && coach.delegated;
  return {
    ...view,
    live,
    turns,
    context,
    /** Size of the conversation at the last answer, even while a past step is shown. */
    lastContext,
    status: run?.asks.length ? ("waiting" as const) : working ? ("running" as const) : ("idle" as const),
    advice: { coach, error, reload },
    comparisons,
    /** The comparison in which this conversation is a try. */
    compared: comparisons.find((c) => c.tries.some((one) => one.session === current)),
    /** The most expensive search, unless a sub-agent already takes care of them. */
    worst: ready ? undefined : coach?.searches[0],
  };
}

export type Conversation = ReturnType<typeof useConversation>;
