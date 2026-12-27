/** Advice, and the improvements it leads to. */
import type { Metric } from "./report.ts";

export type Level = "high" | "tip" | "info" | "good";

export type FixMode = "create" | "rewrite" | "merge" | "append" | "mcp";

export type FindingKind = "habit" | "model" | "memory" | "subagent" | "skill" | "mcp" | "hook" | "setting";

interface Solution {
  label: string;
  code: string;
  /** File to change; null = a command to run. */
  path: string | null;
  /** How to apply it; null = something to do yourself. */
  mode: FixMode | null;
  /** Bundled script to install next to the setting. */
  script?: string;
  /** Line of memory installed and removed with it: accepting once is enough. */
  also?: { rule: string; action: string; path: string; code: string };
}

export interface Finding {
  rule: string;
  level: Level;
  kind: FindingKind;
  category: string;
  action: string;
  title: string;
  evidence: string;
  advice: string;
  solution: Solution | null;
  saving: number | null;
  /** What it is about: with `rule`, tells two findings apart in any language. */
  target: string;
}

export interface PlannedFinding extends Finding {
  /** Send it back to accept; null when nothing can be installed. */
  id: string | null;
  effort: string;
  check: string;
}

export interface Improvement {
  id: string;
  action: string;
  kind: FindingKind;
  path: string | null;
  date: string;
  status: "active" | "edited" | "missing";
  agent: string | null;
}

export interface ImprovementList {
  entries: Improvement[];
  effect: { before: number; after: number; rows: { id: string; label: string; before: Metric | null; after: Metric | null }[] } | null;
}
