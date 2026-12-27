import { useState } from "react";
import type { Ask } from "../../../src/shared/types";
import { api, errorText } from "../api";
import { useLocale } from "../hooks";
import { ErrorText } from "./ui";

const OTHER = "";

interface CardProps {
  ask: Ask;
  busy: boolean;
  onReply: (allow: boolean, answers?: Record<string, string>) => void;
  /** Allows this action, then the next ones without asking. */
  onAuto: () => void;
}

/** Request for permission: shows the exact action before choosing. */
function Permission({ ask, busy, onReply, onAuto }: CardProps) {
  const { t } = useLocale();
  return (
    <>
      <h2>
        {ask.tool === "ExitPlanMode"
          ? t("Claude demande à commencer ce plan", "Claude asks to start this plan")
          : t(`Claude demande l'autorisation : ${ask.tool}`, `Claude asks for permission: ${ask.tool}`)}
      </h2>
      <pre tabIndex={0}>{ask.detail}</pre>
      <div className="row">
        <button type="button" className="primary" disabled={busy} onClick={() => onReply(true)}>
          {t("Autoriser cette fois", "Allow this time")}
        </button>
        <button type="button" disabled={busy} onClick={onAuto}>
          {t("Autoriser et passer en auto", "Allow and switch to auto")}
        </button>
        <button type="button" className="danger" disabled={busy} onClick={() => onReply(false)}>
          {t("Refuser", "Refuse")}
        </button>
      </div>
    </>
  );
}

function Questions({ ask, busy, onReply }: CardProps) {
  const { t } = useLocale();
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [free, setFree] = useState<Record<string, string>>({});
  const questions = ask.questions ?? [];
  const answerOf = (q: string) =>
    (chosen[q] ?? [])
      .map((label) => (label === OTHER ? (free[q] ?? "").trim() : label))
      .filter(Boolean)
      .join(", ");
  const ready = questions.every((q) => answerOf(q.question));

  function toggle(question: string, label: string, multiple: boolean) {
    setChosen((all) => {
      const now = all[question] ?? [];
      return { ...all, [question]: !multiple ? [label] : now.includes(label) ? now.filter((l) => l !== label) : [...now, label] };
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onReply(true, Object.fromEntries(questions.map((q) => [q.question, answerOf(q.question)])));
      }}
    >
      <h2>{t("Claude te pose une question", "Claude asks you a question")}</h2>
      {questions.map((q, index) => (
        <fieldset key={q.question}>
          <legend>{q.question}</legend>
          {[...q.options, { label: OTHER, description: "" }].map((o) => (
            <label key={o.label}>
              <input
                type={q.multiSelect ? "checkbox" : "radio"}
                name={`${ask.id}-${index}`}
                checked={(chosen[q.question] ?? []).includes(o.label)}
                onChange={() => toggle(q.question, o.label, q.multiSelect ?? false)}
              />{" "}
              {o.label === OTHER ? (
                t("Autre", "Other")
              ) : (
                <>
                  <strong>{o.label}</strong> <span className="muted">{o.description}</span>
                </>
              )}
            </label>
          ))}
          {(chosen[q.question] ?? []).includes(OTHER) && (
            <input
              aria-label={t(`Autre réponse : ${q.question}`, `Other answer: ${q.question}`)}
              value={free[q.question] ?? ""}
              onChange={(e) => setFree((all) => ({ ...all, [q.question]: e.target.value }))}
            />
          )}
        </fieldset>
      ))}
      <div className="row">
        <button type="submit" className="primary" disabled={busy || !ready}>
          {t("Répondre", "Answer")}
        </button>
        <button type="button" disabled={busy} onClick={() => onReply(false)}>
          {t("Ne pas répondre", "Do not answer")}
        </button>
      </div>
    </form>
  );
}

/** What Claude is waiting for from the user, one request at a time. */
export function Asks({ session, asks, onAuto }: { session: string; asks: Ask[]; onAuto: () => Promise<void> }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ask] = asks;
  if (!ask) return null;

  async function reply(allow: boolean, answers?: Record<string, string>, auto = false) {
    setBusy(true);
    setError("");
    try {
      if (auto) await onAuto();
      await api.answer(session, ask!.id, allow, answers);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  const Card = ask.questions ? Questions : Permission;
  return (
    <div className="ask" role="alertdialog" aria-label={t("Claude attend ta réponse", "Claude is waiting for your answer")}>
      <Card key={ask.id} ask={ask} busy={busy} onReply={reply} onAuto={() => reply(true, undefined, true)} />
      {asks.length > 1 && (
        <p className="muted">
          {t(`Encore ${asks.length - 1} demande(s) après celle-ci.`, `${asks.length - 1} more request(s) after this one.`)}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
