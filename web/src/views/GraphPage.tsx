import type { SessionList } from "../../../src/shared/types";
import { Inspector } from "../components/Inspector";
import { GraphView } from "../components/lazyGraphs";
import { useGraph, useLiveSession, useLocale } from "../hooks";
import { ConnectionLost } from "./live/LiveHead";

/** The live graph of a conversation, alone in its tab. */
export function GraphPage({ list, requested }: { list: SessionList | null; requested: string | null }) {
  const { t } = useLocale();
  const key = requested ?? list?.sessions[0]?.key ?? null;
  const content = list?.settings.content ?? false;
  const live = useLiveSession(key, content);
  const { session, graph, costs, selected, setSelected, toggle, node } = useGraph(live, key);
  const title = list?.sessions.find((s) => s.key === key)?.title || t("Graphe en direct", "Live graph");
  return (
    <div className="live alone">
      <header className="live-head">
        <title>{title}</title>
        <h1>{title}</h1>
        {!live.connected && <ConnectionLost />}
      </header>
      <div className={node ? "live-body" : "live-body single"}>
        <div className="view">
          <GraphView graph={graph} selected={selected} onSelect={setSelected} onToggle={toggle} />
        </div>
        {node && (
          <aside>
            <Inspector
              sessionKey={key ?? ""}
              session={session}
              node={node}
              costs={costs}
              showContent={content}
              onClose={() => setSelected(null)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
