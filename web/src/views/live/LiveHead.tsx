import type { SessionInfo } from "../../../../src/shared/types";
import { Icon } from "../../components/Icon";
import { ago } from "../../format";
import { useLocale } from "../../hooks";

export type WorkStatus = "waiting" | "running" | "idle";

export function ConnectionLost() {
  const { t } = useLocale();
  return (
    <span className="error" role="status">
      {t("Connexion perdue, nouvelle tentative…", "Connection lost, trying again…")}
    </span>
  );
}

interface Props {
  status: WorkStatus;
  /** Conversation on the screen; undefined for an empty page. */
  shown: SessionInfo | undefined;
  connected: boolean;
  follow: boolean;
  onFollow: (follow: boolean) => void;
  onPick: () => void;
  /** Missing when the page is already empty. */
  onNew?: () => void;
}

/** State of the work, choice of the conversation. */
export function LiveHead({ status, shown, connected, follow, onFollow, onPick, onNew }: Props) {
  const l = useLocale();
  const { t } = l;
  const labels: Record<WorkStatus, string> = {
    waiting: t("Attend ta réponse", "Waiting for you"),
    running: t("Claude travaille", "Claude is working"),
    idle: t("Au repos", "Idle"),
  };
  return (
    <header className="live-head">
      <span className={`dot ${status}`}>{labels[status]}</span>
      <button
        type="button"
        className="title-pick"
        aria-haspopup="dialog"
        title={t("Changer de conversation", "Change conversation")}
        onClick={onPick}
      >
        <strong className="excerpt">
          {shown ? shown.title || t("Sans titre", "Untitled") : t("Nouvelle conversation", "New conversation")}
        </strong>
        {shown && <span className="muted">{ago(shown.modified * 1000, l)}</span>}
        <Icon name="down" />
      </button>
      {onNew && (
        <button type="button" className="small" onClick={onNew}>
          <Icon name="plus" />
          {t("Nouvelle conversation", "New conversation")}
        </button>
      )}
      <label>
        <input type="checkbox" checked={follow} onChange={(e) => onFollow(e.target.checked)} />{" "}
        {t("Suivre la plus récente", "Follow the latest")}
      </label>
      {!connected && <ConnectionLost />}
    </header>
  );
}
