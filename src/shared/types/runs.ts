/** Requests sent to Claude from the page. */

export type Model = "haiku" | "sonnet" | "opus";

export type Mode = "ask" | "read" | "edit" | "auto";

/** What Claude is waiting for: a permission, or answers to its questions. */
export interface Ask {
  id: string;
  tool: string;
  detail: string;
  questions: { question: string; multiSelect?: boolean; options: { label: string; description?: string }[] }[] | null;
}

export interface RunState {
  /** What Claude may do now; can change while it works. */
  mode: Mode;
  asks: Ask[];
  running: boolean;
  stopped: boolean;
  text: string;
  error: string | null;
  denied: string[];
}
