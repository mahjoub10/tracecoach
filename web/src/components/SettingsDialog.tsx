import { useState } from "react";
import type { Settings } from "../../../src/shared/types";
import { errorText } from "../api";
import { useLocale } from "../hooks";
import { applyTheme, readTheme, type Theme } from "../theme";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { ErrorText, Segmented } from "./ui";

const FieldText = ({ label, note }: { label: string; note: string }) => (
  <span>
    {label}
    <small className="muted">{note}</small>
  </span>
);

interface ChoiceProps<V extends string> {
  label: string;
  value: V;
  options: [V, string][];
  onChange: (value: V) => void;
}

const Choice = <V extends string>(props: ChoiceProps<V>) => (
  <div className="field">
    <span>{props.label}</span>
    <Segmented {...props} />
  </div>
);

interface SettingsProps {
  settings: Settings;
  onChange: (change: Partial<Settings>) => Promise<void>;
  onClose: () => void;
}

export function SettingsDialog({ settings, onChange, onClose }: SettingsProps) {
  const { t } = useLocale();
  const [theme, setTheme] = useState(readTheme);
  const [budget, setBudget] = useState(settings.budget ? String(settings.budget) : "");
  const [error, setError] = useState("");
  const change = (values: Partial<Settings>) => {
    setError("");
    onChange(values).catch((e) => setError(errorText(e)));
  };
  const pick = (next: Theme) => {
    applyTheme(next);
    setTheme(next);
  };
  return (
    <Modal label={t("Réglages", "Settings")} className="settings" onClose={onClose}>
      <form method="dialog">
        <header className="row">
          <h2>{t("Réglages", "Settings")}</h2>
          <span className="spacer" />
          <button type="submit" className="round" aria-label={t("Fermer", "Close")}>
            <Icon name="close" />
          </button>
        </header>
        <Choice
          label={t("Langue", "Language")}
          value={settings.lang}
          onChange={(lang) => change({ lang })}
          options={[
            ["fr", "Français"],
            ["en", "English"],
          ]}
        />
        <Choice
          label={t("Thème", "Theme")}
          value={theme}
          onChange={pick}
          options={[
            ["auto", t("Système", "System")],
            ["light", t("Clair", "Light")],
            ["dark", t("Sombre", "Dark")],
          ]}
        />
        <label className="field">
          <FieldText
            label={t("Budget par jour, en $ au tarif API", "Daily budget, in $ at API prices")}
            note={t(
              "Le plugin te prévient à 80 % puis à 100 %. Vide : pas d'alerte.",
              "The plugin warns you at 80% then 100%. Empty: no warning.",
            )}
          />
          <input
            type="number"
            min={0}
            step="any"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            onBlur={() => change({ budget: Number(budget) || 0 })}
          />
        </label>
        <label className="field">
          <FieldText
            label={t("Montrer les textes complets", "Show the full texts")}
            note={t(
              "Messages et réponses, et tout ce que les outils reçoivent et renvoient. Ils peuvent contenir des secrets. Sans ce choix, l'entrée et la sortie d'un outil se lisent au clic, les secrets reconnaissables étant masqués.",
              "Messages and answers, and all that tools receive and return. They may hold secrets. Without it, a click shows the input and output of a tool, with recognisable secrets hidden.",
            )}
          />
          <input type="checkbox" checked={settings.content} onChange={(e) => change({ content: e.target.checked })} />
        </label>
        <ErrorText>{error}</ErrorText>
        <p className="muted">
          {t(
            "Cet outil n'envoie aucune donnée. Seules les demandes que tu fais à Claude quittent cet ordinateur.",
            "This tool sends no data. Only the requests you make to Claude leave this computer.",
          )}
        </p>
      </form>
    </Modal>
  );
}
