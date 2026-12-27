/** One element of the inventory, and what helps describing it. */
import type { InventoryItem, ItemKind } from "../../shared/types.ts";
import { mask, oneLine } from "../describe.ts";

/** Where an element comes from; translated only when shown (see `index.ts`). */
export type Origin = "builtin" | "mine" | "project" | "connector" | "plugin" | "bundled" | "account" | "claude" | "installed";
export type Item = InventoryItem & { origin: Origin };

export const item = (kind: ItemKind, name: string, origin: Origin, more: Partial<InventoryItem> = {}): Item => ({
  kind,
  name,
  description: "",
  where: "",
  note: "",
  uses: 0,
  last: "",
  counted: false,
  parts: [],
  ...more,
  origin,
});

export const part = (name: string, description = "", uses = 0): InventoryItem["parts"][number] => ({ name, description, uses });

/** First sentence, on one line. */
export function short(text: string): string {
  const [sentence] = oneLine(mask(text)).split(/(?<=[.!?])(?<!e\.g\.)(?<!i\.e\.)\s/, 1);
  return sentence!.length <= 220 ? sentence! : `${sentence!.slice(0, 219)}…`;
}
