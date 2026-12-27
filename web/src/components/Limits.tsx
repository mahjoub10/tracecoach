import type { Account } from "../../../src/shared/types";
import { delay, when } from "../format";
import { useLocale, useNow } from "../hooks";
import { Meter } from "./ui";

const HOURS: Record<string, number> = { session: 5, week: 168 };

/** Limits of the subscription, and whether the current pace fits until the reset. */
export function Limits({ account }: { account: Account }) {
  const l = useLocale();
  const { t, percent } = l;
  const now = useNow(30);
  return (
    <div className="limits">
      {account.limits.map((limit) => {
        const reset = limit.resetsAt ? Date.parse(limit.resetsAt) : null;
        const hours = HOURS[limit.kind.split(":")[0]!];
        const passed = reset && hours ? 1 - (reset - now) / (hours * 3_600_000) : 0;
        // Too early in the period, the pace means nothing.
        const pace = passed > 0.15 && limit.percent >= 10 ? limit.percent / passed : null;
        const tone = limit.percent >= 90 ? "bad" : limit.percent >= 70 || (pace ?? 0) > 110 ? "warn" : "";
        return (
          <article className="limit" key={limit.label}>
            <h3>{limit.label}</h3>
            <p className="big">{t(`Reste ${percent(1 - limit.percent / 100)}`, `${percent(1 - limit.percent / 100)} left`)}</p>
            <Meter value={limit.percent} tone={tone} />
            <p className="muted">
              {percent(limit.percent / 100)} {t("utilisés.", "used.")}{" "}
              {reset &&
                t(
                  `Remise à zéro ${when(reset, "moment", l)}, dans ${delay(reset - now, l)}.`,
                  `Resets ${when(reset, "moment", l)}, in ${delay(reset - now, l)}.`,
                )}
            </p>
            {pace !== null && (
              <p className={pace > 110 ? "warn" : "muted"}>
                {pace > 110
                  ? t(
                      "À ce rythme, tu atteindras la limite avant la remise à zéro.",
                      "At this pace, you will reach the limit before it resets.",
                    )
                  : t("À ce rythme, tu tiendras jusqu'à la remise à zéro.", "At this pace, you will last until it resets.")}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
