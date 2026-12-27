/** The two steps of a better conversation: install the improvement, then ask again and compare. */
import { type ReactNode, useState } from "react";
import type { Coach, PlannedFinding } from "../../../../src/shared/types";
import { Section } from "../../components/ui";
import { useLocale } from "../../hooks";

/** A message of the conversation that can be asked again. */
export interface Message {
  turn: number;
  text: string;
}

const MAX_LABEL = 60;

function GuideStep({ title, state, children }: { title: string; state: "done" | "now" | "later"; children: ReactNode }) {
  const { t } = useLocale();
  return (
    <li className={`guide-step ${state}`} aria-current={state === "now" ? "step" : undefined}>
      <h3>
        {title}
        {state === "done" && <span className="badge good"> ✓ {t("Fait", "Done")}</span>}
      </h3>
      {children}
    </li>
  );
}

export function ReplayStep({ messages, onReplay }: { messages: Message[]; onReplay: (turn: number) => void }) {
  const { t } = useLocale();
  const [turn, setTurn] = useState(messages[0]!.turn);
  return (
    <>
      <p className="muted">
        {t(
          "La page repart d'une conversation vide, avec ta question déjà écrite. Tu l'envoies quand tu veux, et la comparaison s'affiche à la fin.",
          "The page starts from an empty conversation, with your question already written. Send it when you want: the comparison appears at the end.",
        )}
      </p>
      <div className="row">
        {messages.length > 1 && (
          <select
            aria-label={t("Question à rejouer", "Question to ask again")}
            value={turn}
            onChange={(e) => setTurn(Number(e.target.value))}
          >
            {messages.map((m) => (
              <option key={m.turn} value={m.turn}>
                {`Message ${m.turn} : ${m.text.slice(0, MAX_LABEL)}`}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="primary" onClick={() => onReplay(turn)}>
          {t("Rejouer la question", "Ask the question again")}
        </button>
      </div>
    </>
  );
}

/** Shows what an improvement writes, then installs it. */
function Install({ finding, busy, onAccept }: { finding: PlannedFinding; busy: boolean; onAccept: (finding: PlannedFinding) => void }) {
  const { t } = useLocale();
  const { solution } = finding;
  if (!solution) return null;
  return (
    <>
      <details>
        <summary>{t("Voir exactement ce qui sera écrit", "See exactly what will be written")}</summary>
        {[solution, solution.also].map(
          (part) =>
            part && (
              <div key={part.path}>
                <code>{part.path}</code>
                <pre>{part.code}</pre>
              </div>
            ),
        )}
      </details>
      <div className="row">
        <button type="button" className="primary" disabled={busy || !finding.id} onClick={() => onAccept(finding)}>
          {busy ? t("Installation…", "Installing…") : t("Accepter et tout installer", "Accept and install everything")}
        </button>
        <span className="muted">{t("Annulable dans « Améliorer ».", 'Can be undone in "Improve".')}</span>
      </div>
    </>
  );
}

/** Why the improvement is needed, according to what is already installed. */
function InstallReason({ coach: { agent, delegate } }: { coach: Coach }) {
  const { t } = useLocale();
  if (delegate?.rule === "delegate_web") return `${delegate.evidence} ${delegate.advice}`;
  if (agent)
    return t(
      `Une ligne dans ta mémoire, pour que Claude lance ${agent} de lui-même. Sans elle, il le fait rarement.`,
      `One line in your memory, so that Claude starts ${agent} by itself. Without it, it seldom does.`,
    );
  return t(
    "Un seul clic installe tout : un sous-agent en Haiku, qui cherche et résume sans rien modifier, et une ligne dans ta mémoire pour que Claude s'en serve de lui-même.",
    "One click installs everything: a sub-agent on Haiku, which searches and summarises without changing anything, and one line in your memory so that Claude uses it by itself.",
  );
}

interface Props {
  coach: Coach;
  busy: boolean;
  onAccept: (finding: PlannedFinding) => void;
  onReplay: (turn: number) => void;
}

export function GuideSteps({ coach, busy, onAccept, onReplay }: Props) {
  const { t } = useLocale();
  const ready = coach.agent !== null && coach.delegated;
  const missing = coach.create ?? coach.delegate;
  return (
    <Section title={t("Comment faire mieux", "How to do better")}>
      <ol className="loop guide-steps">
        <GuideStep title={t("Installer l'amélioration", "Install the improvement")} state={ready ? "done" : "now"}>
          {!ready && (
            <>
              <p className="muted">
                <InstallReason coach={coach} />
              </p>
              {missing && <Install finding={missing} busy={busy} onAccept={onAccept} />}
            </>
          )}
        </GuideStep>
        <GuideStep
          title={t("Rejouer la même question et comparer", "Ask the same question again and compare")}
          state={ready ? "now" : "later"}
        >
          <ReplayStep messages={coach.searches} onReplay={onReplay} />
        </GuideStep>
      </ol>
    </Section>
  );
}
