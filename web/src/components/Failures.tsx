import { useLocale } from "../hooks";
import { MAIN, type Session, type TurnSummary } from "../logic/session";
import { Step } from "./Step";

interface Props {
  session: Session;
  sessionKey: string;
  turns: TurnSummary[];
  costs: Map<string, number | null>;
  /** Shows a call in the graph. */
  onLocate: (callId: string) => void;
  /** Back to every message. */
  onClear: () => void;
}

/** Only the calls that failed, under the message that led to them, the latest first. */
export function Failures({ session, sessionKey, turns, costs, onLocate, onClear }: Props) {
  const { t } = useLocale();
  const failed = turns.filter((turn) => turn.errors > 0).toReversed();
  const total = failed.reduce((n, turn) => n + turn.errors, 0);
  return (
    <div className="page">
      <div className="row">
        <div role="status">
          <h2>{t(`${total} ${total > 1 ? "appels" : "appel"} en échec`, `${total} failed ${total === 1 ? "call" : "calls"}`)}</h2>
        </div>
        <span className="spacer" />
        <button type="button" onClick={onClear}>
          {t("Afficher tous les messages", "Show all messages")}
        </button>
      </div>
      <p className="muted">
        {t(
          "Claude corrige souvent un échec tout seul. Le même qui revient mérite une ligne dans CLAUDE.md. Une commande que tu as refusée compte aussi comme un échec.",
          "Claude often fixes a failure by itself. The same one coming back deserves a line in CLAUDE.md. A command you refused also counts as a failure.",
        )}
      </p>
      {failed.map((turn) => (
        <section key={turn.index} className="block">
          <h3 className="excerpt">
            {turn.index
              ? t(`Message ${turn.index} : `, `Message ${turn.index}: `) + turn.detail
              : t("Avant le premier message", "Before the first message")}
          </h3>
          <ul>
            {turn.calls
              .filter((call) => call.error)
              .map((call) => (
                <Step
                  key={call.id}
                  sessionKey={sessionKey}
                  call={call}
                  cost={costs.get(call.id) ?? null}
                  agent={call.agent === MAIN ? undefined : session.agents.get(call.agent)?.type}
                  onLocate={() => onLocate(call.id)}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
