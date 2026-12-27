/** What happens in a conversation, one event after the other. */

/** Where the price of one model answer comes from, in USD. */
export interface Parts {
  /** Conversation read again from the cache. */
  reread: number;
  /** New content stored in the cache. */
  write: number;
  /** Input read at full price. */
  input: number;
  /** Text and thinking written by the model. */
  output: number;
  /** Paid web searches. */
  search: number;
}

export type TraceEvent = { agent: string; ts: string; text?: string } & (
  | { kind: "title"; title: string }
  | { kind: "agent"; type: string; parentTool: string | null }
  | { kind: "prompt"; detail: string }
  | { kind: "llm_start" }
  | {
      kind: "llm";
      id: string;
      model: string;
      context: number;
      cached: number;
      output: number;
      cost: number | null;
      parts: Parts | null;
      /** Price of the same tokens with a lighter model. */
      alternatives: Record<string, number>;
      /** Minutes during which the cache stays warm after this answer. */
      ttl: number;
      /** Price of reading this conversation again once the cache is cold. */
      cold: number | null;
    }
  | { kind: "tool_start"; id: string; name: string; detail: string; llm?: string }
  | {
      kind: "tool_end";
      id: string;
      error: boolean;
      size: number;
      images?: number /** Says nothing of how a command ended: refused, stopped, or still running. */;
      unsettled?: true;
    }
  | { kind: "compact"; trigger: string; before: number; after: number | null }
  | { kind: "turn_end" }
);
