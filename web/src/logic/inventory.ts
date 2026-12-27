/** Inventory: categories, filter and layout of the graph. Pure functions, no React. */
import type { InventoryItem, ItemKind } from "../../../src/shared/types";

export const KINDS: ItemKind[] = ["tool", "mcp", "skill", "subagent", "plugin", "hook", "command", "memory", "setting"];

export const itemId = (i: InventoryItem) => `${i.kind}|${i.name}|${i.origin}|${i.where}`;

export function filterItems(items: InventoryItem[], kind: string, search: string, usedOnly: boolean): InventoryItem[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    const text = [i.name, i.description, i.origin, i.where, i.note, ...i.parts.map((t) => t.name)].join(" ").toLowerCase();
    return (!kind || i.kind === kind) && (!usedOnly || i.uses > 0) && words.every((w) => text.includes(w));
  });
}

interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export type MapNode = Box &
  (
    | { type: "root"; count: number }
    | { type: "kind"; kind: ItemKind; count: number; uses: number }
    | { type: "origin"; label: string; count: number }
    | { type: "item"; item: InventoryItem }
  );
/** `left`: the link goes to the left (global view, spread on both sides). */
export interface MapEdge {
  source: string;
  target: string;
  left: boolean;
}

/** Beyond this, with no category chosen, only the categories are shown, except in the global view. */
const MAX_OPEN = 40;
const ROOT = { width: 170, height: 58 };
const KIND = { x: 240, width: 180, height: 58, step: 74 };
const ORIGIN = { x: 490, head: 32, pad: 10, gap: 18 };
const ITEM = { width: 200, height: 46, gap: 8 };

interface Block {
  nodes: MapNode[];
  edges: MapEdge[];
  height: number;
}

/** A category and, when open, its elements grouped by origin. Placed on the right, from y = 0. */
function buildBlock(kind: ItemKind, own: InventoryItem[], open: boolean, columns: number): Block {
  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [{ source: "root", target: `kind:${kind}`, left: false }];
  let y = 0;
  for (const [origin, group] of open ? Map.groupBy(own, (i) => i.origin) : []) {
    const id = `origin:${kind}:${origin}`;
    const width = 2 * ORIGIN.pad + Math.min(columns, group.length) * (ITEM.width + ITEM.gap) - ITEM.gap;
    const height = ORIGIN.head + Math.ceil(group.length / columns) * (ITEM.height + ITEM.gap) - ITEM.gap + ORIGIN.pad;
    nodes.push({ id, type: "origin", label: origin, count: group.length, x: ORIGIN.x, y, width, height });
    edges.push({ source: `kind:${kind}`, target: id, left: false });
    [...group]
      .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
      .forEach((item, n) => {
        nodes.push({
          id: itemId(item),
          type: "item",
          item,
          width: ITEM.width,
          height: ITEM.height,
          x: ORIGIN.x + ORIGIN.pad + (n % columns) * (ITEM.width + ITEM.gap),
          y: y + ORIGIN.head + Math.floor(n / columns) * (ITEM.height + ITEM.gap),
        });
      });
    y += height + ORIGIN.gap;
  }
  const height = Math.max(y, KIND.step);
  nodes.push({
    id: `kind:${kind}`,
    type: "kind",
    kind,
    count: own.length,
    uses: own.reduce((n, i) => n + i.uses, 0),
    x: KIND.x,
    y: open ? (y - ORIGIN.gap - KIND.height) / 2 : 0,
    width: KIND.width,
    height: KIND.height,
  });
  return { nodes, edges, height };
}

/** Stacks categories on one side, centred on y = 0. */
function place(blocks: Block[], left: boolean): { nodes: MapNode[]; edges: MapEdge[] } {
  let y = -blocks.reduce((n, b) => n + b.height, 0) / 2;
  const nodes: MapNode[] = [];
  for (const block of blocks) {
    nodes.push(...block.nodes.map((n) => ({ ...n, y: n.y + y, x: left ? ROOT.width - n.x - n.width : n.x })));
    y += block.height;
  }
  return { nodes, edges: blocks.flatMap((b) => b.edges.map((e) => ({ ...e, left }))) };
}

/** Claude Code → categories → origins → elements. `all` opens everything, on both sides. */
export function buildMap(items: InventoryItem[], kind: string, all = false): { nodes: MapNode[]; edges: MapEdge[] } {
  if (!items.length) return { nodes: [], edges: [] };
  const both = all && !kind;
  const open = both || Boolean(kind) || items.length <= MAX_OPEN;
  const right: Block[] = [];
  const left: Block[] = [];
  const height = (side: Block[]) => side.reduce((n, b) => n + b.height, 0);
  for (const id of KINDS) {
    const own = items.filter((i) => i.kind === id);
    if (!own.length) continue;
    const side = both && height(left) < height(right) ? left : right;
    side.push(buildBlock(id, own, open, both ? 4 : 3));
  }
  const parts = [place(right, false), place(left, true)];
  return {
    nodes: [{ id: "root", type: "root", count: items.length, x: 0, y: -ROOT.height / 2, ...ROOT }, ...parts.flatMap((p) => p.nodes)],
    edges: parts.flatMap((p) => p.edges),
  };
}
