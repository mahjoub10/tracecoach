import { useMemo, useState } from "react";
import { GraphFrame } from "../../components/GraphFrame";
import { Icon } from "../../components/Icon";
import { GraphView } from "../../components/lazyGraphs";
import { Segmented } from "../../components/ui";
import { count } from "../../format";
import { useLocale } from "../../hooks";
import { findCards, type Only } from "../../logic/filter";
import type { Conversation } from "./useConversation";

/** Fewer cards than this are seen at a glance. */
const MIN_CARDS = 6;

interface Props {
  current: string;
  conversation: Conversation;
  onSelect: (id: string | null) => void;
  onLocate: (callId: string) => void;
}

/** The graph, with what helps to find something in it. */
export function GraphTab({ current, conversation, onSelect, onLocate }: Props) {
  const l = useLocale();
  const { t } = l;
  const { session, graph, selected, call, toggle } = conversation;
  const [words, setWords] = useState("");
  const [only, setOnly] = useState<Only>("all");
  const found = useMemo(() => findCards(session, graph.nodes, { words, only }), [session, graph, words, only]);
  const latest = [...session.calls.keys()].at(-1);
  const cards = found?.cards.size ?? 0;
  const calls = found?.calls ?? null;
  return (
    <GraphFrame href={`?${new URLSearchParams({ view: "graph", session: current })}`}>
      {graph.nodes.length >= MIN_CARDS && (
        <search className="graph-tools">
          <input
            type="search"
            value={words}
            placeholder={t("Chercher un outil, une commande…", "Find a tool, a command…")}
            aria-label={t("Chercher dans le graphe", "Find in the graph")}
            onChange={(e) => setWords(e.target.value)}
          />
          <Segmented
            label={t("Montrer", "Show")}
            value={only}
            onChange={setOnly}
            options={[
              ["all", t("Tout", "All")],
              ["errors", t("Échecs", "Failures")],
              ["costly", t("Coûteux", "Costly")],
            ]}
          />
          {latest && (
            <button type="button" className="small" onClick={() => onLocate(latest)}>
              <Icon name="live" />
              {t("Dernière activité", "Latest activity")}
            </button>
          )}
          <span role="status" className="muted">
            {found &&
              (cards
                ? t(`${cards} carte(s)`, `${cards} card(s)`) +
                  (calls === null ? "" : t(`, ${count(calls, l)} appel(s)`, `, ${count(calls, l)} call(s)`))
                : t("Rien trouvé", "Nothing found"))}
          </span>
        </search>
      )}
      <GraphView
        key={current}
        graph={graph}
        selected={selected}
        onSelect={onSelect}
        onToggle={toggle}
        target={call ? selected : null}
        found={found?.cards}
      />
    </GraphFrame>
  );
}
