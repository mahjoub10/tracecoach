import { Icon } from "../../components/Icon";
import { Segmented } from "../../components/ui";
import { useLocale } from "../../hooks";

export type Tab = "graph" | "context" | "advice" | "messages" | "files";

interface Props {
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** Number of tips on this conversation. */
  advices: number;
  /** Missing when there is nothing to play again. */
  onReplay?: () => void;
  aside: boolean;
  onAside: (show: boolean) => void;
}

export function LiveTabs({ tab, onTab, advices, onReplay, aside, onAside }: Props) {
  const { t } = useLocale();
  const advice = t("Conseils", "Advice");
  return (
    <div className="row live-tabs">
      <Segmented
        label={t("Vue", "View")}
        value={tab}
        onChange={onTab}
        options={[
          ["graph", t("Graphe", "Graph")],
          ["context", t("Contexte", "Context")],
          ["advice", advices ? `${advice} (${advices})` : advice],
          ["messages", t("Messages et coûts", "Messages and costs")],
          ["files", t("Fichiers", "Files")],
        ]}
      />
      <span className="spacer" />
      {onReplay && (
        <button type="button" className="small" onClick={onReplay}>
          <Icon name="play" />
          {t("Rejouer", "Replay")}
        </button>
      )}
      <button type="button" className="small" aria-pressed={aside} onClick={() => onAside(!aside)}>
        <Icon name="panel" />
        {t("Détails", "Details")}
      </button>
    </div>
  );
}
