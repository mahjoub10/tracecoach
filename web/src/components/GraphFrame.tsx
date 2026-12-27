import { type ReactNode, useEffect, useState } from "react";
import { useLocale } from "../hooks";
import { Icon } from "./Icon";

/** Buttons shared by the graphs: enlarge over the whole window, or open in a separate tab (`href`, missing when already there). */
export function GraphFrame({ href, children }: { href?: string; children: ReactNode }) {
  const { t } = useLocale();
  const [large, setLarge] = useState(false);
  useEffect(() => {
    if (!large) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setLarge(false);
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [large]);
  const size = large ? t("Réduire (Échap)", "Reduce (Esc)") : t("Agrandir", "Enlarge");
  const tab = t("Ouvrir dans un onglet", "Open in a tab");
  return (
    <div className={`frame ${large ? "large" : ""}`}>
      {children}
      {href && (
        <div className="frame-tools">
          <button type="button" className="round" aria-pressed={large} aria-label={size} title={size} onClick={() => setLarge(!large)}>
            <Icon name={large ? "close" : "expand"} />
          </button>
          <a className="button round" href={href} target="_blank" rel="noreferrer" aria-label={tab} title={tab}>
            <Icon name="tab" />
          </a>
        </div>
      )}
    </div>
  );
}
