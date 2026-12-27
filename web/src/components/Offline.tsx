import { when } from "../format";
import { useLocale } from "../hooks";
import { Modal } from "./Modal";
import { Pending } from "./ui";

/** The server no longer answers: says how old what is on the screen is. */
export function Offline({ error, updated, onRetry }: { error: string; updated: number | null; onRetry: () => void }) {
  const l = useLocale();
  const { t } = l;
  return (
    <div className="notice offline row" role="alert">
      <span>
        {error}{" "}
        {updated !== null &&
          t(`Dernières données reçues à ${when(updated, "time", l)}.`, `Latest data received at ${when(updated, "time", l)}.`)}
      </span>
      <span className="spacer" />
      <button type="button" onClick={onRetry}>
        {t("Réessayer", "Try again")}
      </button>
    </div>
  );
}

/** Stands for the settings while they are not known; they replace it as soon as they arrive. */
export function NoSettings({ error, onRetry, onClose }: { error: string; onRetry: () => void; onClose: () => void }) {
  const { t } = useLocale();
  return (
    <Modal label={t("Réglages", "Settings")} className="settings" onClose={onClose}>
      <form method="dialog">
        <h2>{t("Réglages", "Settings")}</h2>
        {error && (
          <p>
            {t(
              "Tes réglages sont gardés par TraceCoach, qui ne répond pas.",
              "Your settings are kept by TraceCoach, which does not answer.",
            )}
          </p>
        )}
        <Pending error={error} onRetry={onRetry}>
          {t("Lecture de tes réglages…", "Reading your settings…")}
        </Pending>
        <div className="row">
          <span className="spacer" />
          <button type="submit">{t("Fermer", "Close")}</button>
        </div>
      </form>
    </Modal>
  );
}
