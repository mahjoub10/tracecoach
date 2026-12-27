import { useState } from "react";
import { count, when } from "../../format";
import { useLocale } from "../../hooks";
import { type ContextState, PARTS, sampleSteps } from "../../logic/context";
import type { Shown } from "./ContextBar";

const BARS = 60;

/** Size of the conversation at each step, as bars. */
export function ContextGrowth({ state, names }: { state: ContextState; names: Record<Shown, string> }) {
  const l = useLocale();
  const { t } = l;
  const [over, setOver] = useState<number | null>(null);
  const steps = sampleSteps(state.steps, BARS);
  const highest = steps.reduce((n, s) => Math.max(n, s.total), 1);
  const shown = steps[over ?? steps.length - 1]!;
  const falls = state.steps.filter((s) => s.compacted).length;
  return (
    <figure className="bars">
      <figcaption>
        <strong>{count(shown.total, l)} tokens</strong>{" "}
        <span className="muted">
          {over === null ? t("maintenant", "now") : `${when(shown.ts, "full", l)}, message ${shown.turn}`}
          {over !== null &&
            ` · ${PARTS.filter((p) => shown.sizes[p] >= 500)
              .map((p) => `${names[p]} ${count(shown.sizes[p], l)}`)
              .join(" · ")}`}
        </span>
      </figcaption>
      <div
        className="plot"
        role="img"
        aria-label={t(
          `Taille de la conversation à chaque étape, jusqu'à ${count(highest, l)} tokens`,
          `Size of the conversation at each step, up to ${count(highest, l)} tokens`,
        )}
        onMouseLeave={() => setOver(null)}
      >
        {steps.map((step, i) => (
          <div
            key={step.ts + String(i)}
            className={`slot stacked ${over === null || over === i ? "on" : ""} ${step.compacted ? "fall" : ""}`}
            onMouseEnter={() => setOver(i)}
          >
            {PARTS.toReversed().map((part) => (
              <i key={part} className={`part-${part}`} style={{ height: `${(100 * step.sizes[part]) / highest}%` }} />
            ))}
          </div>
        ))}
      </div>
      <div className="axis muted">
        <span className="first">{when(steps[0]!.ts, "full", l)}</span>
        <span className="last">{when(steps.at(-1)!.ts, "full", l)}</span>
      </div>
      {falls > 0 && (
        <p className="muted">
          {t(
            `Trait pointillé : Claude Code a résumé la conversation (${falls} fois). Des détails ont pu être perdus.`,
            `Dashed line: Claude Code summarised the conversation (${falls} ${falls > 1 ? "times" : "time"}). Some details may be lost.`,
          )}
        </p>
      )}
    </figure>
  );
}
