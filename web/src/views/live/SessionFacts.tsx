import { useMemo } from "react";
import { count, delay, price, share } from "../../format";
import { useLocale, useNow } from "../../hooks";
import type { ContextState } from "../../logic/context";
import { cacheState, type Session, totals } from "../../logic/session";
import { ContextBar, worthCleaning } from "./ContextBar";

/** Below this size, sending everything again costs next to nothing. */
const SMALL_CONTEXT = 20_000;

/** Says whether the next message is cheap, and how long it stays so. */
function CacheChip({ session }: { session: Session }) {
  const l = useLocale();
  const { t } = l;
  const cache = cacheState(session, useNow(5));
  if (!cache || cache.context < SMALL_CONTEXT) return null;
  const cold = cache.cold === null ? "" : price(cache.cold, l);
  const why = t(
    `Claude garde ta conversation en mémoire quelques minutes. Après, le prochain message la renvoie en entier${cold && ` : environ ${cold}`}.`,
    `Claude keeps your conversation in memory for a few minutes. After that, the next message sends it all again${cold && `: about ${cold}`}.`,
  );
  return (
    <div title={why}>
      <dt>{t("Cache", "Cache")}</dt>
      <dd className={cache.left > 0 ? "" : "warn"}>
        {cache.left > 0
          ? t(`actif encore ${delay(cache.left, l)}`, `active for ${delay(cache.left, l)}`)
          : t(`expiré : ${cold} au prochain message`, `expired: ${cold} on the next message`)}
      </dd>
    </div>
  );
}

function ContextChip({ context, max, onOpen }: { context: ContextState; max: number | null; onOpen: () => void }) {
  const l = useLocale();
  const { t } = l;
  const cluttered = share(context.waste, context.total, l);
  // The only known limit is the size at which Claude Code summarised the past conversations.
  const used = max ? ` (${share(context.total, max, l)})` : "";
  const why = max
    ? t(` ${count(max, l)} : taille où Claude Code résume d'habitude.`, ` ${count(max, l)}: size at which Claude Code usually summarises.`)
    : "";
  return (
    <div>
      <dt>{t("Contexte", "Context")}</dt>
      <dd>
        <button
          type="button"
          className="small context-chip"
          title={t("Voir ce qui remplit la conversation.", "See what fills the conversation.") + why}
          onClick={onOpen}
        >
          <ContextBar state={context} max={max} />
          {count(context.total, l)} tokens{used}
          {worthCleaning(context) && <span className="warn">{t(`${cluttered} encombré`, `${cluttered} clutter`)}</span>}
        </button>
      </dd>
    </div>
  );
}

interface Props {
  session: Session;
  context: ContextState | null;
  max: number | null;
  onContext: () => void;
  /** Shows where the cost comes from. */
  onCost: () => void;
  /** Lists the calls that failed. */
  onFailures: () => void;
}

/** Figures of the conversation, on one line. */
export function SessionFacts({ session, context, max, onContext, onCost, onFailures }: Props) {
  const l = useLocale();
  const { t } = l;
  const { cost, turns, calls, errors, agents } = useMemo(() => totals(session), [session]);
  return (
    <dl className="facts-line">
      <div>
        <dt>{t("Coût API estimé", "Estimated API cost")}</dt>
        <dd>
          <button type="button" className="link" title={t("Voir la répartition", "See how it is shared")} onClick={onCost}>
            {price(cost, l)}
          </button>
        </dd>
      </div>
      <div>
        <dt>Messages</dt>
        <dd>{count(turns, l)}</dd>
      </div>
      <div>
        <dt>{t("Appels d'outils", "Tool calls")}</dt>
        <dd>{count(calls, l)}</dd>
        {errors > 0 && (
          <dd>
            <button type="button" className="small failures" onClick={onFailures}>
              {t(`${errors} ${errors > 1 ? "échecs" : "échec"}`, `${errors} failed`)}
            </button>
          </dd>
        )}
      </div>
      <div>
        <dt>{t("Sous-agents", "Sub-agents")}</dt>
        <dd>{count(agents, l)}</dd>
      </div>
      {context && <ContextChip context={context} max={max} onOpen={onContext} />}
      <CacheChip session={session} />
    </dl>
  );
}
