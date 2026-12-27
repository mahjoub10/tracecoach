import { useState } from "react";
import type { Coach, Comparison, PlannedFinding } from "../../../../src/shared/types";
import { api, errorText } from "../../api";
import { ComparisonActions, ComparisonChart, headline } from "../../components/Comparisons";
import { FindingCard } from "../../components/FindingCard";
import { ErrorText, Pending, Section } from "../../components/ui";
import { useLocale } from "../../hooks";
import { GuideSteps, type Message, ReplayStep } from "./GuideSteps";
import { SearchCosts } from "./SearchCosts";

interface Props {
  sessionKey: string;
  onOpen: (session: string) => void;
  coach: Coach | null;
  error: string;
  onReload: () => void;
  comparisons: Comparison[];
  /** Empties the page, with this question ready to send. */
  onReplay: (session: string, turn: number, fresh?: boolean) => void;
  /** Every message of the conversation. */
  messages: Message[];
}

/** What this very conversation teaches, and how to do better next time, one step after the other. */
export function Advice({ sessionKey, coach, onOpen, error, onReload, comparisons, onReplay, messages }: Props) {
  const l = useLocale();
  const { t } = l;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  if (!coach)
    return (
      <Pending error={error} onRetry={onReload}>
        {t("Analyse de la conversation…", "Reading the conversation…")}
      </Pending>
    );

  const accept = async ({ id }: PlannedFinding) => {
    if (!id) return;
    setBusy(true);
    setFailure("");
    try {
      await api.accept({ session: sessionKey, everything: false }, id);
      onReload();
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const replay = (turn: number) => onReplay(sessionKey, turn);

  return (
    <div className="page">
      <ErrorText>{failure}</ErrorText>
      {comparisons.map((c) => (
        <Section key={`${c.source} ${c.turn}`} title={t("Avant et après", "Before and after")} note={`« ${c.question} »`}>
          <p className="big" role="status">
            {headline(c, l)}
          </p>
          <ComparisonChart comparison={c} current={sessionKey} onOpen={onOpen} />
          <ComparisonActions comparison={c} onReplay={onReplay} />
        </Section>
      ))}
      {coach.searches.length > 0 ? (
        <>
          <SearchCosts searches={coach.searches} />
          <GuideSteps coach={coach} busy={busy} onAccept={accept} onReplay={replay} />
          <p className="muted">
            {t(
              "Estimation au tarif API : mêmes tokens avec Haiku, plus une réponse du modèle principal pour lancer le sous-agent. Pour une ou deux commandes, un sous-agent n'est pas rentable. Les fichiers que Claude modifie ensuite ne sont pas comptés : il doit les lire lui-même.",
              "Estimate at API prices: the same tokens with Haiku, plus one answer of the main model to start the sub-agent. For one or two commands, a sub-agent is not worth it. Files that Claude changes afterwards are not counted: it has to read them itself.",
            )}
          </p>
        </>
      ) : (
        <Section title={t("Pas de recherche coûteuse ici", "No costly search here")}>
          <p className="muted">
            {t(
              "Aucun message de cette conversation n'aurait coûté moins cher avec un sous-agent de recherche.",
              "No message of this conversation would have cost less with a search sub-agent.",
            )}
          </p>
          {messages.length > 0 && comparisons.length === 0 && <ReplayStep messages={messages} onReplay={replay} />}
        </Section>
      )}
      {coach.tips.length > 0 && <h2>{t("Autres conseils pour cette conversation", "Other advice for this conversation")}</h2>}
      {coach.tips.map((f) => (
        <FindingCard key={f.rule + f.target} finding={f} busy={busy} onAccept={() => accept(f)} />
      ))}
    </div>
  );
}
