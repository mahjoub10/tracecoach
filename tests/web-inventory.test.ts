import { describe, expect, it } from "vitest";
import type { InventoryItem, ItemKind } from "../src/shared/types";
import { buildMap, filterItems } from "../web/src/logic/inventory";

const item = (kind: ItemKind, name: string, extra: Partial<InventoryItem> = {}): InventoryItem => ({
  kind,
  name,
  origin: "builtin",
  description: "",
  where: "everywhere",
  note: "",
  uses: 0,
  last: "",
  counted: true,
  parts: [],
  ...extra,
});
const many = Array.from({ length: 50 }, (_, i) => item("tool", `t${i}`));

describe("inventory graph", () => {
  it("only shows categories when there are too many items", () => {
    const { nodes, edges } = buildMap([...many, item("skill", "a", { uses: 2 })], "");
    expect(nodes.map((n) => n.type).sort()).toEqual(["kind", "kind", "root"]);
    expect(edges).toHaveLength(2);
  });

  it("opens a category by origin, most used first, without overlap", () => {
    const items = [...many, item("tool", "useful", { uses: 9 }), item("tool", "local", { origin: "project" })];
    const { nodes } = buildMap(items, "tool");
    expect(nodes.filter((n) => n.type === "origin")).toHaveLength(2);
    const shown = nodes.filter((n) => n.type === "item");
    expect(shown).toHaveLength(52);
    expect(shown[0]?.item.name).toBe("useful");
    expect(new Set(shown.map((n) => `${n.x},${n.y}`)).size).toBe(52);
  });

  it("shows everything on both sides without overlap", () => {
    const items = [...many, ...(["skill", "mcp", "hook"] as const).flatMap((k) => many.map((_, i) => item(k, `${k}${i}`)))];
    const { nodes, edges } = buildMap(items, "", true);
    const shown = nodes.filter((n) => n.type === "item");
    expect(shown).toHaveLength(200);
    expect(edges.some((e) => e.left) && edges.some((e) => !e.left)).toBe(true);
    const boxes = nodes.filter((n) => n.type !== "item");
    for (const a of boxes)
      for (const b of boxes) {
        if (a === b) continue;
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.id} / ${b.id}`).toBe(true);
      }
  });

  it("also searches in the tools of a server", () => {
    const server = item("mcp", "docs", { parts: [{ name: "search_docs", description: "", uses: 0 }] });
    expect(filterItems([server, ...many], "", "SEARCH", false)).toEqual([server]);
    expect(filterItems([server], "", "", true)).toEqual([]);
    expect(buildMap([], "")).toEqual({ nodes: [], edges: [] });
  });
});
