import { useState } from "react";
import { price } from "../format";
import { useLocale } from "../hooks";

interface Bar {
  key: string;
  label: string;
  short: string;
  value: number;
}

/** Price over time. The table below the chart gives the same figures without a mouse. */
export function Bars({ bars, title }: { bars: Bar[]; title: string }) {
  const l = useLocale();
  const [over, setOver] = useState<number | null>(null);
  const highest = bars.reduce((n, b) => Math.max(n, b.value), 0);
  if (!highest) return <p className="muted">{l.t("Rien sur cette période.", "Nothing over this period.")}</p>;
  const every = Math.ceil(bars.length / 8);
  const best = bars.findIndex((b) => b.value === highest);
  const shown = over ?? best;
  return (
    <figure className="bars">
      <figcaption>
        <strong>{price(bars[shown]!.value, l)}</strong>{" "}
        <span className="muted">
          {bars[shown]!.label}
          {over === null && l.t(", le plus élevé", ", the highest")}
        </span>
      </figcaption>
      <div className="plot" role="img" aria-label={title} onMouseLeave={() => setOver(null)}>
        {bars.map((b, i) => (
          <div key={b.key} className={`slot ${i === shown ? "on" : ""}`} onMouseEnter={() => setOver(i)}>
            <i style={{ height: `${(100 * b.value) / highest}%` }} />
          </div>
        ))}
      </div>
      <div className="axis muted" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.key}>{i % every === 0 ? b.short : ""}</span>
        ))}
      </div>
      <details>
        <summary>{l.t("Voir les chiffres", "See the figures")}</summary>
        <table>
          <tbody>
            {bars
              .filter((b) => b.value > 0)
              .map((b) => (
                <tr key={b.key}>
                  <td>{b.label}</td>
                  <td className="num">{price(b.value, l)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
