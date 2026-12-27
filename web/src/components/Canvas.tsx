import { Background, Controls, type Edge, type Node, type NodeTypes, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useLocale } from "../hooks";
import { Icon } from "./Icon";
import { useFit } from "./useFit";

interface Props<N extends Node> {
  nodes: N[];
  edges: Edge[];
  nodeTypes: NodeTypes;
  /** Clicked node, or null when clicking beside it. */
  onPick: (node: N | null) => void;
  /** Card to bring in the middle. */
  target?: string | null;
}

function Flow<N extends Node>({ nodes, edges, nodeTypes, onPick, target = null }: Props<N>) {
  const { t } = useLocale();
  const { box, fit, hold, release } = useFit(nodes.map((n) => n.id).join(), target);
  return (
    <ReactFlow
      ref={box}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      edgesFocusable={false}
      minZoom={0.1}
      ariaLabelConfig={{
        "controls.zoomIn.ariaLabel": t("Zoomer", "Zoom in"),
        "controls.zoomOut.ariaLabel": t("Dézoomer", "Zoom out"),
        "controls.fitView.ariaLabel": t("Tout voir", "See everything"),
      }}
      // Moved by hand (there is an event): new cards must not move the view any more.
      onMoveStart={(event) => event && hold()}
      // Unfolding a card is a request to see it.
      onClickCapture={(e) => (e.target as Element).closest(".node-toggle") && release()}
      onKeyDown={(e) => {
        const id = (e.target as HTMLElement).classList.contains("react-flow__node") && (e.target as HTMLElement).dataset.id;
        const node = id && nodes.find((n) => n.id === id);
        if (!node || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        onPick(node);
      }}
      onNodeClick={(_, node) => onPick(node)}
      onPaneClick={() => onPick(null)}
    >
      <Background />
      <Controls showInteractive={false} showFitView={false}>
        <button type="button" className="react-flow__controls-button" title={t("Tout voir", "See everything")} onClick={fit}>
          <Icon name="expand" />
        </button>
      </Controls>
    </ReactFlow>
  );
}

/** Settings shared by the graphs: read only, zoom, automatic framing. */
export function Canvas<N extends Node>(props: Props<N>) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  );
}
