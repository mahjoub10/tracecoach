import { useState } from "react";
import { api, errorText } from "../api";
import { price, when } from "../format";
import { useLocale } from "../hooks";
import { type Compact, MAIN, type Session, type TurnSummary } from "../logic/session";
import { Text } from "./Answer";
import { CostSplit } from "./CostSplit";
import { Step } from "./Step";
import { Meter } from "./ui";

/** Shows where the conversation was compacted, and what Claude still remembers of it. */
function CompactMark({ compact, index, sessionKey }: { compact: Compact; index: number; sessionKey: string }) {
  const { t, tokens } = useLocale();
  const [summary, setSummary] = useState<string | null>(null);
  const load = () => {
    if (summary === null)
      api.summary(sessionKey).then(
        (all) => setSummary(all[index] ?? t("Résumé introuvable.", "Summary not found.")),
        (e) => setSummary(errorText(e)),
      );
  };
  return (
    <details className="compact" onToggle={load}>
      <summary>
        <strong>{t("Conversation résumée", "Conversation compacted")}</strong>{" "}
        <span className="muted">
          {tokens(compact.before)}
          {compact.after !== null && ` → ${tokens(compact.after)}`}
          {compact.trigger === "auto" && t(", automatiquement", ", automatically")}.{" "}
          {t("Voir ce que Claude a gardé", "See what Claude kept")}
        </span>
      </summary>
      <div className="answer">
        <Text>{summary ?? t("Lecture…", "Reading…")}</Text>
      </div>
    </details>
  );
}

interface Props {
  session: Session;
  sessionKey: string;
  turns: TurnSummary[];
  costs: Map<string, number | null>;
}

/** The price of each message, and of each command it triggered. */
export function Turns({ session, sessionKey, turns, costs }: Props) {
  const l = useLocale();
  const { t } = l;
  if (!turns.length) return <p className="empty">{t("Aucun message pour l'instant.", "No message yet.")}</p>;
  const highest = turns.reduce((n, turn) => Math.max(n, turn.cost ?? 0), 0.0001);
  return (
    <div className="page">
      <CostSplit session={session} />
      <p className="muted">
        {t(
          "Un outil est gratuit en soi : son prix est celui de la réponse du modèle qui l'a demandé, partagée entre ses outils. Un sous-agent inclut tout son travail.",
          "A tool is free in itself: its price is the one of the model answer that asked for it, shared between its tools. A sub-agent includes all its work.",
        )}
      </p>
      {turns.toReversed().map((turn) => (
        <div key={turn.index} className="turn-group">
          {turn.compacts.map((c) => (
            <CompactMark key={c.ts} compact={c} index={session.compacts.indexOf(c)} sessionKey={sessionKey} />
          ))}
          <details className="turn">
            <summary>
              <span className="num">{turn.index || "—"}</span>
              <time>{when(turn.ts, "hour", l)}</time>
              <span className="excerpt">{turn.index ? turn.detail : t("Avant le premier message", "Before the first message")}</span>
              <span className="muted">
                {turn.calls.length} {t(turn.calls.length > 1 ? "outils" : "outil", turn.calls.length === 1 ? "tool" : "tools")}
                {turn.errors > 0 && `, ${turn.errors} ${t(turn.errors > 1 ? "échecs" : "échec", "failed")}`}
              </span>
              <Meter value={turn.cost ?? 0} max={highest} />
              <strong className="num">{price(turn.cost, l)}</strong>
            </summary>
            <ul>
              {turn.calls.map((c) => (
                <Step
                  key={c.id}
                  sessionKey={sessionKey}
                  call={c}
                  cost={costs.get(c.id) ?? null}
                  agent={c.agent === MAIN ? undefined : session.agents.get(c.agent)?.type}
                />
              ))}
              <li className="step">
                <time />
                <strong>{t("Réponses sans outil", "Answers without a tool")}</strong>
                <span className="num" />
                <span className="num">{price(turn.writing, l)}</span>
              </li>
            </ul>
          </details>
        </div>
      ))}
    </div>
  );
}
