import { type Edge, Handle, MarkerType, type Node, type NodeProps, Position } from "@xyflow/react";
import { createContext, memo, useContext, useMemo } from "react";
import type { Locale } from "../../../src/shared/locale";
import { price, share } from "../format";
import { useLocale } from "../hooks";
import { pathTo } from "../logic/filter";
import { type GraphEdge, type GraphNode, HEIGHT, nodeTitle } from "../logic/nodes";
import { Canvas } from "./Canvas";
import { Icon, type IconName } from "./Icon";

type FlowNode = Node<{ node: GraphNode; dim: boolean }, "trace">;

const ICONS: Record<GraphNode["kind"], IconName> = {
  user: "user",
  agent: "agent",
  llm: "model",
  tool: "tool",
  mcp: "plug",
  more: "more",
};

/** One line only; for a path, its end is the useful part. */
function oneLine(text: string): string {
  const line = text.trim().split("\n")[0] ?? "";
  return /^[~/]\S*$/.test(line) ? (line.split("/").at(-1) ?? line) : line;
}

function figures(node: GraphNode, l: Locale): string {
  const { t } = l;
  const n = l.number(node.count, 0);
  const many = node.count > 1 ? "s" : "";
  const plural = node.count === 1 ? "" : "s";
  if (node.kind === "user") return `${n} message${l.lang === "fr" ? many : plural}`;
  if (node.kind === "more" && node.open) return t("Cliquer pour replier", "Click to fold");
  const uses = node.callIds.length ? t(`${n} appel${many}`, `${n} call${plural}`) : t(`${n} réponse${many}`, `${n} answer${plural}`);
  return node.cost === null ? uses : `${uses} · ${price(node.cost, l)}`;
}

const Toggle = createContext<(id: string) => void>(() => undefined);

const TraceNode = memo(function TraceNode({ data: { node, dim }, selected }: NodeProps<FlowNode>) {
  const l = useLocale();
  const { t } = l;
  const toggle = useContext(Toggle);
  const kinds = {
    user: "",
    agent: node.open === undefined ? "Agent" : t("Sous-agent", "Sub-agent"),
    llm: t("Modèle", "Model"),
    tool: t("Outil", "Tool"),
    mcp: t("Serveur MCP", "MCP server"),
    more: "",
  };
  const title = nodeTitle(node, l);
  const kind = kinds[node.kind];
  const part = node.share === null ? "" : t(`${share(node.share, 1, l)} du coût`, `${share(node.share, 1, l)} of the cost`);
  return (
    <div
      className={`node trace ${node.kind} ${node.active ? "active" : ""} ${selected ? "selected" : ""} ${dim ? "dim" : ""}`}
      title={[kind, title, part, node.last].filter(Boolean).join("\n")}
    >
      <Handle type="target" position={Position.Left} />
      <span className="node-icon">
        <Icon name={ICONS[node.kind]} />
      </span>
      <span className="node-text">
        <strong>{title}</strong>
        <span>{figures(node, l)}</span>
        {node.last ? <code>{oneLine(node.last)}</code> : kind && <small>{kind}</small>}
      </span>
      {node.errors > 0 && (
        <span className="node-errors">
          {node.errors} {t(node.errors > 1 ? "échecs" : "échec", "failed")}
        </span>
      )}
      {node.open !== undefined && (
        <button
          type="button"
          className="node-toggle nodrag nopan"
          aria-expanded={node.open}
          aria-label={node.open ? t(`Replier : ${title}`, `Fold: ${title}`) : t(`Déplier : ${title}`, `Unfold: ${title}`)}
          title={node.open ? t("Replier", "Fold") : t("Déplier", "Unfold")}
          onClick={(e) => {
            e.stopPropagation();
            toggle(node.id);
          }}
        >
          <Icon name={node.open ? "minus" : "plus"} />
        </button>
      )}
      {node.share !== null && node.share >= 0.02 && <i className="node-share" style={{ width: `${node.share * 100}%` }} />}
      <Handle type="source" position={Position.Right} />
    </div>
  );
});
const nodeTypes = { trace: TraceNode };

interface Props {
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  selected: string | null;
  onSelect: (id: string | null) => void;
  onToggle: (id: string) => void;
  /** Card looked for from a list. */
  target?: string | null;
  /** Cards that answer a search: the others are dimmed. Missing when nothing is looked for. */
  found?: ReadonlySet<string>;
}

export default function GraphView({ graph, selected, onSelect, onToggle, target, found }: Props) {
  const l = useLocale();
  const { t } = l;
  const nodes = useMemo<FlowNode[]>(
    () =>
      graph.nodes.map((node) => ({
        id: node.id,
        type: "trace",
        position: { x: node.x, y: node.y },
        data: { node, dim: found !== undefined && !found.has(node.id) },
        width: node.width,
        height: HEIGHT,
        selected: node.id === selected,
        ariaLabel: `${nodeTitle(node, l)}, ${figures(node, l)}`,
      })),
    [graph, selected, found, l],
  );
  const path = useMemo(() => pathTo(graph.edges, selected), [graph, selected]);
  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((e) => {
        const linked = path.has(e.id) || e.source === selected;
        const color = e.active || linked ? "var(--active)" : "var(--line)";
        const marker = { type: MarkerType.ArrowClosed, color, markerUnits: "userSpaceOnUse", width: 16, height: 16 };
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          animated: e.active,
          zIndex: e.active || linked ? 1 : 0,
          // The arrow back says that the result returns to the model. Shown on demand: on every link, it hides the graph.
          ...((e.active || linked) && { markerEnd: marker, ...(e.loop && { markerStart: marker }) }),
          // The more it is used, the thicker.
          style: { stroke: color, strokeWidth: Math.min(5, 1.25 + Math.log10(Math.max(1, e.count)) * 1.25) },
        };
      }),
    [graph, selected, path],
  );

  if (!nodes.length) return <p className="empty">{t("Aucune activité pour l'instant.", "No activity yet.")}</p>;
  return (
    <Toggle value={onToggle}>
      <Canvas
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        target={target}
        onPick={(node) => {
          if (node?.data.node.kind === "more" && node.data.node.open) onToggle(node.id);
          else onSelect(node?.id ?? null);
        }}
      />
    </Toggle>
  );
}
