/** Advice on one conversation, and questions asked again to compare. */
import type { PlannedFinding } from "./findings.ts";
import type { Model } from "./runs.ts";

/** What a message searched with an expensive model, and the price of the same work by a sub-agent on Haiku. */
export interface SearchCost {
  /** Number of the message in the conversation. */
  turn: number;
  text: string;
  calls: number;
  /** Characters added to the conversation. */
  size: number;
  model: string;
  cost: number;
  estimate: number;
  /** Those made on the web, among the calls. */
  web: number;
  /** Sub-agent already started by this message: only the rest is counted here. */
  helper: string | null;
}

/** Advice on one conversation, step by step. */
export interface Coach {
  searches: SearchCost[];
  /** Cheap sub-agent able to search, already installed. */
  agent: string | null;
  /** The memory of the user tells Claude to use it without being asked, for all the searches seen here. */
  delegated: boolean;
  /** Steps still to accept. */
  create: PlannedFinding | null;
  delegate: PlannedFinding | null;
  tips: PlannedFinding[];
  /** Size at which Claude Code summarised by itself, seen on this computer with this model. */
  compactsAt: number | null;
}

/** What one message used, sub-agents included. */
export interface TurnCost {
  at: string;
  cost: number;
  seconds: number | null;
  /** Size of the conversation at the first answer, and what this message added to it. */
  start: number;
  added: number;
  /** Tools used by the main conversation itself. */
  calls: number;
  models: string[];
  helpers: string[];
}

export interface Try {
  /** null when its conversation was deleted. */
  session: string | null;
  running: boolean;
  error: string | null;
  used: TurnCost | null;
  /** Improvements accepted since the previous try. */
  actions: string[];
}

/** A question asked again after improvements: the first time, then each try. */
export interface Comparison {
  source: string;
  turn: number;
  question: string;
  original: TurnCost | null;
  tries: Try[];
}

/** What is needed to ask a question again, from an empty conversation. */
export interface Replay {
  source: string;
  turn: number;
  /** null when it cannot be taken as it is. */
  text: string | null;
  cwd: string;
  model: Model;
  /** A new start: the answer is the new reference, not one more try. */
  fresh?: boolean;
}
