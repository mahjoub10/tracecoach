/** What is installed for Claude Code. */

export type ItemKind = "tool" | "mcp" | "skill" | "subagent" | "plugin" | "hook" | "command" | "memory" | "setting";

export interface InventoryItem {
  kind: ItemKind;
  name: string;
  origin: string;
  description: string;
  /** "" = everywhere, otherwise the folder where it is active. */
  where: string;
  note: string;
  uses: number;
  last: string;
  /** Its uses leave a trace. */
  counted: boolean;
  /** Tools of an MCP server, commands of a hook, or rules of a setting. */
  parts: { name: string; description: string; uses: number }[];
}
