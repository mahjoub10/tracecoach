/** Subscription: limits, models, and what is spent. */

export interface Limit {
  kind: string;
  label: string;
  percent: number;
  resetsAt: string | null;
  severity: string;
}

export interface AvailableModel {
  alias: string;
  name: string;
  id: string;
  latest: boolean;
  description: string;
  input: number | null;
  output: number | null;
}

export interface Account {
  plan: string | null;
  limits: Limit[];
  extraUsage: boolean;
  weekStart: string | null;
  weekShares: { name: string; percent: number; key: string }[];
  defaultModel: string | null;
  models: AvailableModel[];
  context: { name: string; tokens: number; advice: string }[];
  contextMax: number | null;
}

export interface Spending {
  total: number;
  today: number;
  days: { day: string; cost: number }[];
  models: { model: string; cost: number }[];
}

export interface Retention {
  /** Days before Claude Code deletes a conversation. */
  days: number;
  /** Set by the user, not the default value. */
  chosen: boolean;
  total: number;
  /** Conversations to be deleted within a week. */
  soon: number;
}

export interface Overview {
  /** null when Claude Code did not answer. */
  account: Account | null;
  spending: Spending;
  weekValue: number | null;
  retention: Retention;
}
