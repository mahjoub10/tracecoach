import { useLocale } from "../hooks";
import { type View, viewNames } from "../navigation";
import { Icon } from "./Icon";

/** By intention: follow the work, spend less, know more. */
const GROUPS = [
  ["home", "live", "history"],
  ["usage", "improve"],
  ["toolbox", "learn"],
] as const satisfies View[][];
const MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);

/** A conversation moved less than a minute ago. */
export function LiveDot() {
  const { t } = useLocale();
  return (
    <i
      className="nav-live"
      role="img"
      aria-label={t("Activité récente", "Recent activity")}
      title={t("Une conversation a bougé il y a moins d'une minute", "A conversation moved less than a minute ago")}
    />
  );
}

export interface MenuProps {
  view: View;
  /** Something is happening in the live view. */
  busy: boolean;
  onPalette: () => void;
  onSettings: () => void;
}

export function Menu({ view, busy, onPalette, onSettings }: MenuProps) {
  const l = useLocale();
  const { t } = l;
  const names = viewNames(l);
  const labels = [t("Suivre", "Follow"), t("Économiser", "Save"), t("Découvrir", "Discover")];
  return (
    <nav aria-label={t("Vues", "Views")}>
      <a className="brand" href="#home">
        <img src="/icon.svg" alt="" />
        <span>TraceCoach</span>
      </a>
      {GROUPS.map((views, i) => (
        <div key={views[0]} className="nav-group" role="group" aria-label={labels[i]}>
          <small aria-hidden="true">{labels[i]}</small>
          {views.map((id) => (
            <a key={id} href={`#${id}`} aria-current={view === id ? "page" : undefined}>
              <Icon name={id} />
              <span>{names[id]}</span>
              {id === "live" && busy && <LiveDot />}
            </a>
          ))}
        </div>
      ))}
      <span className="spacer" />
      <button type="button" title={t("Aller à (Cmd ou Ctrl + K)", "Go to (Cmd or Ctrl + K)")} onClick={onPalette}>
        <Icon name="search" />
        <span>{t("Aller à…", "Go to…")}</span>
        <kbd>{MAC ? "⌘ K" : "Ctrl K"}</kbd>
      </button>
      <button type="button" title={t("Réglages", "Settings")} onClick={onSettings}>
        <Icon name="settings" />
        <span>{t("Réglages", "Settings")}</span>
      </button>
    </nav>
  );
}
