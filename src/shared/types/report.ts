/** Diagnostic: measures, verdict, and level of the user. */
import type { PlannedFinding } from "./findings.ts";
import type { Model } from "./runs.ts";

export type Status = "good" | "warn" | "bad" | "unknown";

export interface Metric {
  id: string;
  domain: string;
  label: string;
  value: string;
  norm: string;
  status: Status;
  /** Published by Anthropic; otherwise a marker chosen for this tool. */
  official: boolean;
}

export interface ModelAdvice {
  task: string;
  advice: Model;
  reason: string;
  messages: number;
  cost: number;
  estimate: number;
  examples: { text: string; cost: number; estimate: number }[];
}

export interface SessionRow {
  key: string;
  title: string;
  modified: number;
  cost: number;
  verdict: Status;
  problems: string[];
}

export interface ConfigView {
  cwd: string;
  claudeMd: Record<string, number>;
  memories: number;
  skills: string[];
  agents: Record<string, string>;
  mcp: string[];
  hooks: string[];
  allow: number;
  deny: number;
  mode: string;
}

export interface Report {
  verdict: Status;
  metrics: Metric[];
  sessions: SessionRow[];
  summary: {
    sessions: number;
    cost: number;
    prompts: number;
    answers: number;
    calls: number;
    cacheRate: number;
    costByModel: Record<string, number>;
    tools: [string, number][];
    commands: [string, number][];
  };
  config: ConfigView;
  models: ModelAdvice[];
  findings: PlannedFinding[];
}

export interface Practice {
  id: string;
  title: string;
  gain: string;
  /** null: nothing seen that calls for it, so it does not count. */
  done: boolean | null;
  /** Conversations, answers or folders it was judged on. */
  cases: number;
  proof: string;
  how: string;
}

export interface Guide {
  level: string;
  score: number;
  /** Practices that could be judged. */
  total: number;
  /** Missing practices before the next level; 0 at the last one, null when too little was seen to give a level. */
  next: number | null;
  practices: Practice[];
  startTokens: number | null;
  short: { answers: number; average: number | null };
  long: { answers: number; average: number | null };
}
