import type { Model } from "../../../../src/shared/types";
import { Answer } from "../../components/Answer";
import { ModelSelect, Section } from "../../components/ui";
import { useLiveSession, useLocale } from "../../hooks";

interface Props {
  /** Session of the analysis; null before the first one. */
  deep: string | null;
  model: Model;
  onModel: (model: Model) => void;
  busy: boolean;
  onStart: () => void;
  onStop: (session: string) => void;
}

/** The figures read by Claude itself. */
export function DeepAnalysis({ deep, model, onModel, busy, onStart, onStop }: Props) {
  const { t } = useLocale();
  const { run, session } = useLiveSession(deep);
  return (
    <Section
      title={t("Demander une analyse approfondie", "Ask for a deeper analysis")}
      note={t(
        "Claude reçoit ces chiffres, des exemples de commandes et les titres (ou débuts) de tes conversations. Il lit le dossier du projet, sans rien modifier. Cela consomme ton quota.",
        "Claude receives these figures, examples of commands and the titles (or first words) of your conversations. It reads the project folder, without changing anything. This uses your quota.",
      )}
    >
      <div className="row">
        <ModelSelect value={model} onChange={onModel} />
        {run?.running && deep ? (
          <button type="button" className="danger" onClick={() => onStop(deep)}>
            {t("Arrêter", "Stop")}
          </button>
        ) : (
          <button type="button" className="primary" disabled={busy} onClick={onStart}>
            {busy ? t("Lancement…", "Starting…") : t("Lancer l'analyse", "Start the analysis")}
          </button>
        )}
      </div>
      {run && <Answer run={run} session={session} title={t("Analyse approfondie", "Deeper analysis")} />}
    </Section>
  );
}
