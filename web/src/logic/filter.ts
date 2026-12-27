/** Finds cards in the graph: by words, failures or price. A folded card answers for what it hides. */

import { cardOf } from "./graph";
import type { GraphEdge, GraphNode } from "./nodes";
import type { Session } from "./session";

export type Only = "all" | "errors" | "costly";
export interface Filter {
  words: string;
  only: Only;
}

/** Part of the price of the conversation from which a card is worth a look. */
const COSTLY = 0.1;
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Cards that match, or null when nothing is asked. `calls` is null when the filter is not about calls. */
export function findCards(
  session: Session,
  nodes: GraphNode[],
  { words, only }: Filter,
): { cards: Set<string>; calls: number | null } | null {
  const wanted = plain(words.trim());
  if (!wanted && only === "all") return null;
  const costly = new Set(nodes.filter((n) => (n.share ?? 0) >= COSTLY).map((n) => n.id));
  const matches = (text: string) => plain(text).includes(wanted);
  const place = cardOf(session, new Set(nodes.map((n) => n.id)));
  const cards = new Set<string>();
  let calls = 0;
  for (const call of session.calls.values()) {
    if (only === "errors" && !call.error) continue;
    if (wanted && !matches(`${call.name} ${call.detail}`)) continue;
    const card = place(call);
    if (!card || (only === "costly" && !costly.has(card))) continue;
    calls++;
    cards.add(card);
  }
  // The names of the cards themselves: a model, a sub-agent, a server.
  if (only !== "errors")
    for (const { id, label } of nodes) if ((only === "all" || costly.has(id)) && (!wanted || matches(label))) cards.add(id);
  return { cards, calls: only === "costly" && !wanted ? null : calls };
}

/** Links from the start of the conversation to this card. */
export function pathTo(edges: GraphEdge[], id: string | null): Set<string> {
  const before = new Map(edges.map((e) => [e.target, e]));
  const path = new Set<string>();
  for (let edge = before.get(id ?? ""); edge && !path.has(edge.id); edge = before.get(edge.source)) path.add(edge.id);
  return path;
}
