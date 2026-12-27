import { type Edge, Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { memo, useMemo } from "react";
import type { InventoryItem, ItemKind } from "../../../src/shared/types";
import { useLocale } from "../hooks";
import { buildMap, type MapNode } from "../logic/inventory";
import { Canvas } from "./Canvas";
import { itemKinds } from "./InventoryTable";

type FlowNode = Node<{ node: MapNode }, "map">;

/** Tells apart elements of the same name, such as CLAUDE.md files: the last folder is enough. */
const folder = (where: string) =>
  where
    .replace(/[\\/]$/, "")
    .split(/[\\/]/)
    .at(-1) || "—";

function Content({ node }: { node: MapNode }) {
  const l = useLocale();
  const { t } = l;
  switch (node.type) {
    case "root":
      return (
        <>
          <strong>Claude Code</strong>
          <span>
            {node.count} {t("éléments", "elements")}
          </span>
        </>
      );
    case "kind":
      return (
        <>
          <strong>{itemKinds(l)[node.kind]}</strong>
          <span>
            {node.count}
            {node.uses > 0 && t(` · utilisés ×${node.uses}`, ` · used ×${node.uses}`)}
          </span>
        </>
      );
    case "origin":
      return (
        <span>
          {node.label} ({node.count})
        </span>
      );
    case "item":
      return (
        <>
          <strong title={node.item.name}>{node.item.name}</strong>
          <span title={node.item.where}>{node.item.counted ? `×${node.item.uses}` : folder(node.item.where)}</span>
        </>
      );
  }
}

const Card = memo(function Card({ data: { node }, selected }: NodeProps<FlowNode>) {
  const unused = node.type === "item" && node.item.counted && !node.item.uses;
  return (
    <div className={`node map-${node.type} ${unused ? "unused" : ""} ${selected ? "selected" : ""}`}>
      <Handle type="target" position={Position.Left} id="in-left" />
      <Handle type="target" position={Position.Right} id="in-right" />
      <Content node={node} />
      <Handle type="source" position={Position.Right} id="out-right" />
      <Handle type="source" position={Position.Left} id="out-left" />
    </div>
  );
});
const nodeTypes = { map: Card };

interface Props {
  items: InventoryItem[];
  kind: ItemKind | "";
  all: boolean;
  selected: string | null;
  onKind: (kind: ItemKind | "") => void;
  onSelect: (id: string | null) => void;
}

export default function InventoryGraph({ items, kind, all, selected, onKind, onSelect }: Props) {
  const map = useMemo(() => buildMap(items, kind, all), [items, kind, all]);
  const nodes = useMemo<FlowNode[]>(
    () =>
      map.nodes.map((node) => ({
        id: node.id,
        type: "map",
        position: { x: node.x, y: node.y },
        data: { node },
        width: node.width,
        height: node.height,
        selected: node.id === selected,
        zIndex: node.type === "origin" ? 0 : 1,
      })),
    [map, selected],
  );
  const edges = useMemo<Edge[]>(
    () =>
      map.edges.map(({ source, target, left }) => ({
        id: `${source}>${target}`,
        source,
        target,
        sourceHandle: left ? "out-left" : "out-right",
        targetHandle: left ? "in-right" : "in-left",
        style: { stroke: "var(--line)", strokeWidth: 1.5 },
      })),
    [map],
  );

  function pick(picked: FlowNode | null) {
    const node = picked?.data.node;
    if (!node) onSelect(null);
    else if (node.type === "item") onSelect(node.id);
    else if (node.type === "kind") onKind(node.kind === kind ? "" : node.kind);
    else if (node.type === "root") onKind("");
  }

  return <Canvas nodes={nodes} edges={edges} nodeTypes={nodeTypes} onPick={pick} />;
}
