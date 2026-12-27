import { useState } from "react";
import { useLocale } from "../hooks";
import { type View, viewNames } from "../navigation";
import { Icon } from "./Icon";
import { LiveDot, type MenuProps } from "./Menu";
import { Modal } from "./Modal";

const MAIN = ["home", "live", "history", "usage"] as const satisfies View[];
const OTHERS = ["improve", "toolbox", "learn"] as const satisfies View[];

/** The menu of a phone, under the thumb: the main views, and the others behind "More". */
export function TabBar({ view, busy, onPalette, onSettings }: MenuProps) {
  const l = useLocale();
  const { t } = l;
  const names = viewNames(l);
  const [more, setMore] = useState(false);
  const elsewhere = OTHERS.some((id) => id === view);
  const leave = (then?: () => void) => () => {
    setMore(false);
    then?.();
  };
  return (
    <nav className="tab-bar" aria-label={t("Vues", "Views")}>
      {MAIN.map((id) => (
        <a key={id} href={`#${id}`} aria-current={view === id ? "page" : undefined}>
          <Icon name={id} />
          <span>{id === "usage" ? t("Conso", "Usage") : names[id]}</span>
          {id === "live" && busy && <LiveDot />}
        </a>
      ))}
      <button type="button" aria-haspopup="dialog" className={elsewhere ? "current" : ""} onClick={() => setMore(true)}>
        <Icon name="more" />
        <span>{t("Plus", "More")}</span>
      </button>
      {more && (
        <Modal label={t("Plus", "More")} className="sheet" onClose={() => setMore(false)}>
          {OTHERS.map((id) => (
            <a key={id} href={`#${id}`} aria-current={view === id ? "page" : undefined} onClick={leave()}>
              <Icon name={id} />
              {names[id]}
            </a>
          ))}
          <button type="button" onClick={leave(onPalette)}>
            <Icon name="search" />
            {t("Aller à…", "Go to…")}
          </button>
          <button type="button" onClick={leave(onSettings)}>
            <Icon name="settings" />
            {t("Réglages", "Settings")}
          </button>
        </Modal>
      )}
    </nav>
  );
}
