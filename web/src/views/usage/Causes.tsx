import type { UsageReport } from "../../../../src/shared/types";
import { price, share } from "../../format";
import { useLocale } from "../../hooks";

/** Why the money went, the largest cause first. */
export function Causes({ data }: { data: UsageReport }) {
  const l = useLocale();
  const { t, percent } = l;
  const causes = data.causes.filter((c) => c.cost > 0).sort((a, b) => b.cost - a.cost);
  return (
    <>
      <div className="split" role="img" aria-label={causes.map((c) => `${c.label} ${percent(c.cost / data.total)}`).join(", ")}>
        {causes.map((c) => (
          <i key={c.id} className={`cause-${c.id}`} style={{ flexGrow: c.cost }} title={`${c.label} : ${percent(c.cost / data.total)}`} />
        ))}
      </div>
      <ul className="causes">
        {causes.map((c) => (
          <li key={c.id}>
            <i className={`key cause-${c.id}`} aria-hidden="true" />
            <strong className="num">{percent(c.cost / data.total)}</strong>
            <div>
              <strong>{c.label}</strong>
              <p className="muted">{c.advice}</p>
            </div>
            <span className="num muted">{price(c.cost, l)}</span>
          </li>
        ))}
      </ul>
      <p className="muted">
        {data.cold.count > 0 &&
          t(
            `Le cache a été perdu ${data.cold.count} fois, dont ${data.cold.pauses} après une pause. `,
            `The cache was lost ${data.cold.count} times, ${data.cold.pauses} of them after a break. `,
          )}
        {data.subagents > 0 &&
          t(
            `Les sous-agents représentent ${share(data.subagents, data.total, l)} du total.`,
            `Sub-agents make up ${share(data.subagents, data.total, l)} of the total.`,
          )}
      </p>
    </>
  );
}
