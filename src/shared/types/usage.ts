/** Where the limits go. */

export type CauseId = "reread" | "cold" | "write" | "output" | "search";

export type Period = "session" | "day" | "week" | "month";

/** A rise of the subscription limit between two measures, and what was running here meanwhile. */
export interface Jump {
  from: string;
  to: string;
  limit: "session" | "week";
  before: number;
  after: number;
  cost: number;
  titles: string[];
}

export interface UsageReport {
  period: Period;
  since: string;
  /** The start comes from Claude Code itself, not from "now minus N hours". */
  exact: boolean;
  total: number;
  answers: number;
  causes: { id: CauseId; label: string; cost: number; advice: string }[];
  subagents: number;
  cold: { count: number; pauses: number; cost: number };
  sessions: { key: string; title: string; cost: number; answers: number; top: CauseId }[];
  models: { model: string; cost: number }[];
  timeline: { at: string; cost: number }[];
  jumps: Jump[];
  /** Limit measures recorded so far. */
  measures: number;
}
