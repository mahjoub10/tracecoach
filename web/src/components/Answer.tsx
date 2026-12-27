import { useEffect, useMemo, useRef } from "react";
import Markdown, { type Components } from "react-markdown";
import type { RunState } from "../../../src/shared/types";
import { price } from "../format";
import { useLocale } from "../hooks";
import { type Session, summarizeTurns, totals } from "../logic/session";

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  img: ({ alt }) => <span>{alt}</span>, // no remote picture is loaded
};

export const Text = ({ children }: { children: string }) => <Markdown components={components}>{children}</Markdown>;

export function Answer({ run, session, title }: { run: RunState; session: Session; title: string }) {
  const l = useLocale();
  const { t } = l;
  // Worked out from the conversation, like the total above it: the figure given by Claude Code counts copies differently.
  const [cost, total] = useMemo(() => [summarizeTurns(session).at(-1)?.cost ?? null, totals(session).cost], [session]);
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current && run.running) box.current?.scrollTo(0, box.current.scrollHeight);
  }, [run.text, run.running]);
  const status = run.running
    ? t("En cours…", "Working…")
    : run.stopped
      ? t("Arrêté.", "Stopped.")
      : run.error
        ? t(`Erreur : ${run.error}`, `Error: ${run.error}`)
        : t("Terminé.", "Done.");
  return (
    <section className="panel">
      <h2>{title}</h2>
      <p className="muted" role="status">
        {status}
        {cost !== null && t(` Cette demande : ${price(cost, l)}.`, ` This request: ${price(cost, l)}.`)}
        {cost !== null &&
          session.turns.length > 1 &&
          t(` Toute la conversation : ${price(total, l)}.`, ` Whole conversation: ${price(total, l)}.`)}
        {run.denied.length > 0 &&
          t(` Refusé par le mode choisi : ${run.denied.join(", ")}.`, ` Denied by the chosen mode: ${run.denied.join(", ")}.`)}
      </p>
      <div
        className="answer"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        <Text>{run.text}</Text>
      </div>
    </section>
  );
}
