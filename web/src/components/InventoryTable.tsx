import type { Locale } from "../../../src/shared/locale";
import type { InventoryItem, ItemKind } from "../../../src/shared/types";
import { when } from "../format";
import { useLocale } from "../hooks";
import { itemId } from "../logic/inventory";
import { Table } from "./ui";

export const itemKinds = ({ t }: Locale): Record<ItemKind, string> => ({
  tool: t("Outils", "Tools"),
  mcp: t("Serveurs MCP", "MCP servers"),
  skill: "Skills",
  subagent: t("Sous-agents", "Sub-agents"),
  plugin: "Plugins",
  hook: "Hooks",
  command: t("Commandes", "Commands"),
  memory: t("Mémoire", "Memory"),
  setting: t("Réglages", "Settings"),
});

function Row({ item }: { item: InventoryItem }) {
  const l = useLocale();
  const { t } = l;
  const parts =
    item.kind === "mcp" ? t("outil(s)", "tool(s)") : item.kind === "hook" ? t("commande(s)", "command(s)") : t("élément(s)", "element(s)");
  return (
    <tr>
      <td className="name">
        <strong>{item.name}</strong>
        {item.note && <div className="muted">{item.note}</div>}
      </td>
      <td>
        {item.description}
        {item.parts.length > 0 && (
          <details>
            <summary>
              {item.parts.length} {parts}
            </summary>
            <ul>
              {item.parts.map((p, i) => (
                <li key={i}>
                  <code>{p.name}</code>
                  {p.uses > 0 && ` (×${p.uses})`}
                  {p.description && ` ${p.description}`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </td>
      <td className="muted">
        {item.origin}
        {item.where && <div className="path">{item.where}</div>}
      </td>
      <td className="num">{item.counted ? item.uses : "—"}</td>
      <td className="muted nowrap">{when(item.last, "date", l) || "—"}</td>
    </tr>
  );
}

export function InventoryTable({ items }: { items: InventoryItem[] }) {
  const { t } = useLocale();
  return (
    <Table head={[t("Nom", "Name"), "Description", t("Origine", "Origin"), [t("Utilisé", "Used"), "num"], t("Dernière fois", "Last time")]}>
      {items.map((i) => (
        <Row key={itemId(i)} item={i} />
      ))}
    </Table>
  );
}
