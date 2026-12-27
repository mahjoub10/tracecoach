/** What the graph of a conversation is made of: cards, links and their names. */
import type { Locale } from "../../../src/shared/locale";

/** `more` stands for the less used tools or sub-agents of an agent, folded into one card. */
type NodeKind = "user" | "agent" | "llm" | "tool" | "mcp" | "more";

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  count: number;
  cost: number | null;
  /** Part of the price of the conversation, from 0 to 1. Only for what the model starts. */
  share: number | null;
  errors: number;
  active: boolean;
  last: string;
  x: number;
  y: number;
  width: number;
  agent: string;
  model?: string;
  callIds: string[];
  /** Whether the card is unfolded; missing when there is nothing to unfold. */
  open?: boolean;
  /** For `more`: what is folded, and how many. */
  folded?: { what: "tools" | "agents"; size: number };
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  count: number;
  active: boolean;
  /** The result went back to the model: this is the agent loop. */
  loop: boolean;
}

export const HEIGHT = 62;

/** Name of a card, in the language of the page. */
export function nodeTitle(node: GraphNode, { t }: Locale): string {
  if (node.kind === "user") return t("Toi", "You");
  if (!node.folded) return node.label;
  const { what, size } = node.folded;
  return what === "tools" ? t(`${size} autres outils`, `${size} more tools`) : t(`${size} autres sous-agents`, `${size} more sub-agents`);
}

export function toolTarget(name: string): { kind: "tool" | "mcp"; label: string; tool: string } {
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? [];
  return server && tool
    ? { kind: "mcp", label: server.replace(/^(plugin|claude_ai)_/, ""), tool }
    : { kind: "tool", label: name, tool: name };
}
