/** The same question before and after the accepted improvements. */

import type { Locale } from "../../../src/shared/locale";
import type { Comparison, TurnCost } from "../../../src/shared/types";
import { ago, count, duration, price } from "../format";
import { useLocale } from "../hooks";
import { change, finished, verdictOf } from "../logic/comparison";
import { LinkButton, Table } from "./ui";

const MAX_TRIES = 4;
/** Below 5 %, two tries of the same question are worth the same. */
const SAME = 0.05;

/** The result in a few words. */
export function headline(comparison: Comparison, l: Locale): string {
  const { t } = l;
  const last = comparison.tries.at(-1);
  if (last?.running) return t("Claude répond à la même question…", "Claude is answering the same question…");
  if (last?.error) return t("Le dernier essai n'est pas allé au bout", "The last try did not finish");
  const verdict = verdictOf(comparison);
  if (!verdict) return t("Pas encore de résultat", "No result yet");
  if (verdict.change <= -SAME)
    return t(`${l.percent(-verdict.change)} moins cher qu'avant`, `${l.percent(-verdict.change)} cheaper than before`);
  if (verdict.change >= SAME)
    return t(`${l.percent(verdict.change)} plus cher qu'avant`, `${l.percent(verdict.change)} more expensive than before`);
  return t("À peu près le même prix qu'avant", "About the same price as before");
}

/** Before and after of one figure, and whether it is better: smaller always is, here. */
function Tile({
  label,
  before,
  after,
  show,
}: {
  label: string;
  before: number | null;
  after: number | null;
  show: (value: number) => string;
}) {
  const l = useLocale();
  const { t } = l;
  const gap = change(before, after);
  const same = gap === null || Math.abs(gap) < SAME;
  const better = !same && gap < 0;
  return (
    <div className="tile">
      <span className="muted">{label}</span>
      <p>
        <span className="muted">{before === null ? "—" : show(before)}</span> → <strong>{after === null ? "—" : show(after)}</strong>
      </p>
      <span className={`badge ${same ? "unknown" : better ? "good" : "bad"}`}>
        <i aria-hidden="true">{same ? "=" : better ? "▼" : "▲"}</i>
        {same
          ? t("À peu près pareil", "About the same")
          : better
            ? t(`Mieux : ${l.percent(-gap)} de moins`, `Better: ${l.percent(-gap)} less`)
            : t(`Moins bien : ${l.percent(gap)} de plus`, `Worse: ${l.percent(gap)} more`)}
      </span>
    </div>
  );
}

/** The first time, or one try of the same question. */
interface Side {
  name: string;
  session: string | null;
  used: TurnCost | null;
  /** Why there is no result yet. */
  state: string;
  at: string;
  /** Improvements accepted just before; null for the first time. */
  actions: string[] | null;
}

function sidesOf({ original, source, tries }: Comparison, { t }: Locale): Side[] {
  const first = Math.max(0, tries.length - MAX_TRIES);
  return [
    { name: t("Avant", "Before"), session: source, used: original, state: "", at: original?.at ?? "", actions: null },
    ...tries.slice(first).map((one, i) => ({
      name: t(`Essai ${first + i + 1}`, `Try ${first + i + 1}`),
      session: one.session,
      used: finished(one) ? one.used : null,
      state: one.running ? t("en cours…", "running…") : (one.error ?? ""),
      at: one.used?.at ?? "",
      actions: one.actions,
    })),
  ];
}

const secondsText = (seconds: number, l: Locale) => duration(seconds * 1000, l);

/** The three figures of the last finished try, against the first time. `number`: which try it is. */
function Tiles({ original, last, number }: { original: TurnCost; last: TurnCost; number: number }) {
  const l = useLocale();
  const { t } = l;
  return (
    <>
      <h3>{t(`Avant → Essai ${number}`, `Before → Try ${number}`)}</h3>
      <div className="tiles">
        <Tile label={t("Prix", "Price")} before={original.cost} after={last.cost} show={(v) => price(v, l)} />
        <Tile label={t("Durée", "Duration")} before={original.seconds} after={last.seconds} show={(v) => secondsText(v, l)} />
        <Tile
          label={t("Ajouté à la conversation", "Added to the conversation")}
          before={original.added}
          after={last.added}
          show={(v) => `${count(v, l)} tokens`}
        />
      </div>
    </>
  );
}

function Changes({ actions }: { actions: string[] | null }) {
  const { t } = useLocale();
  if (!actions) return <span className="muted">{t("La première fois", "The first time")}</span>;
  if (!actions.length) return <span className="muted">{t("Aucune amélioration encore en place", "No improvement still in place")}</span>;
  return (
    <ul>
      {actions.map((action, i) => (
        <li key={i}>+ {action}</li>
      ))}
    </ul>
  );
}

interface SideRowProps {
  side: Side;
  /** Highest price of the table, for the length of the bars. */
  highest: number;
  current?: string | null;
  onOpen: (session: string) => void;
}

function SideRow({ side: { name, session, used, state, at, actions }, highest, current, onOpen }: SideRowProps) {
  const l = useLocale();
  const { t } = l;
  return (
    <tr className={actions ? "" : "before"}>
      <td>
        <strong>{name}</strong>
        <div className="muted nowrap">{at && ago(Date.parse(at), l)}</div>
      </td>
      <td>
        <Changes actions={actions} />
      </td>
      <td className="price">
        {used ? (
          <>
            {price(used.cost, l)}
            <i aria-hidden="true" style={{ width: `${highest ? (100 * used.cost) / highest : 0}%` }} />
          </>
        ) : (
          state || "—"
        )}
      </td>
      <td className="num">{used?.seconds != null ? secondsText(used.seconds, l) : "—"}</td>
      <td>{used ? [...used.models, ...used.helpers].join(" + ") : "—"}</td>
      <td className="nowrap">
        {session && session === current && <span className="muted">{t("à l'écran", "on screen")}</span>}
        {session && session !== current && <LinkButton onClick={() => onOpen(session)}>{t("Lire", "Read")}</LinkButton>}
      </td>
    </tr>
  );
}

/** What the figures say, and what they do not. */
function ReadingGuide({ turn, helped }: { turn: number; helped: boolean }) {
  const { t } = useLocale();
  return (
    <details>
      <summary>{t("Comment lire ce résultat", "How to read this result")}</summary>
      <ul className="muted">
        <li>{t("Plus petit est toujours mieux, pour les trois chiffres.", "Smaller is always better, for the three figures.")}</li>
        <li>
          {t(
            "Un seul essai peut varier : rejoue, et lis les réponses. Moins cher ne vaut rien si la réponse est moins bonne.",
            "A single try can vary: ask again, and read the answers. Cheaper is worth nothing if the answer is worse.",
          )}
        </li>
        <li>
          {t(
            "La durée compte le temps passé à attendre tes autorisations.",
            "The duration includes the time spent waiting for your permissions.",
          )}
        </li>
        {!helped && (
          <li>
            {t(
              "Claude n'a pas lancé de sous-agent au dernier essai : l'écart vient d'autre chose.",
              "Claude did not start a sub-agent in the last try: the difference comes from something else.",
            )}
          </li>
        )}
        {turn > 1 && (
          <li>
            {t(
              `À l'origine, c'était le message ${turn} d'une conversation déjà remplie, plus chère à relire : une partie du gain vient de là.`,
              `It was first message ${turn} of a conversation already filled, more expensive to read again: part of the gain comes from there.`,
            )}
          </li>
        )}
      </ul>
    </details>
  );
}

interface Props {
  comparison: Comparison;
  /** Conversation already on the screen. */
  current?: string | null;
  onOpen: (session: string) => void;
}

export function ComparisonChart({ comparison, current, onOpen }: Props) {
  const l = useLocale();
  const { t } = l;
  const { original, turn, tries } = comparison;
  const sides = sidesOf(comparison, l);
  const highest = Math.max(0, ...sides.map((s) => s.used?.cost ?? 0));
  const last = tries.filter(finished).at(-1)?.used;
  const verdict = verdictOf(comparison);
  const worse = verdict !== null && verdict.change >= SAME;
  return (
    <div className="comparison">
      {last && original && <Tiles original={original} last={last} number={tries.findLastIndex(finished) + 1} />}
      <Table
        head={[
          "",
          t("Ce qui a changé avant", "What changed before"),
          t("Prix", "Price"),
          [t("Durée", "Duration"), "num"],
          t("Qui a travaillé", "Who worked"),
          t("Réponse", "Answer"),
        ]}
      >
        {sides.map((side) => (
          <SideRow key={side.name} side={side} highest={highest} current={current} onOpen={onOpen} />
        ))}
      </Table>
      {worse && tries.some((one) => one.actions.length > 0) && (
        <p>
          {t(
            "Rejoue une fois pour vérifier. Si c'est encore plus cher, annule la dernière amélioration dans « Améliorer ».",
            'Ask once more to check. If it is still more expensive, undo the last improvement in "Improve".',
          )}
        </p>
      )}
      <ReadingGuide turn={turn} helped={verdict?.helped ?? true} />
    </div>
  );
}

interface ActionsProps {
  comparison: Comparison;
  onReplay: (session: string, turn: number, fresh?: boolean) => void;
}

/** One more try, or a new start whose answer becomes the new reference. */
export function ComparisonActions({ comparison, onReplay }: ActionsProps) {
  const { t } = useLocale();
  const { source, turn, tries } = comparison;
  const running = tries.at(-1)?.running;
  const ask = t(
    "Effacer ces essais et poser la question comme si c'était la première fois ? Les conversations restent dans l'historique.",
    "Erase these tries and ask the question as if it were the first time? The conversations stay in the history.",
  );
  return (
    <div className="row">
      <button type="button" className="primary" disabled={running} onClick={() => onReplay(source, turn)}>
        {t("Rejouer encore", "Ask again")}
      </button>
      <button type="button" disabled={running} onClick={() => confirm(ask) && onReplay(source, turn, true)}>
        {t("Repartir de zéro", "Start from scratch")}
      </button>
    </div>
  );
}
