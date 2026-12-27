import { useState } from "react";
import type { Account, Period, UsageReport } from "../../../src/shared/types";
import { api, usageOf } from "../api";
import { Bars } from "../components/Bars";
import { Limits } from "../components/Limits";
import { Page, Pending, Section, Segmented } from "../components/ui";
import { price, when } from "../format";
import { useLoad, useLocale } from "../hooks";
import { Causes } from "./usage/Causes";
import { Jumps } from "./usage/Jumps";
import { CostByModel, CostlySessions } from "./usage/Rankings";
import { StartingContext } from "./usage/StartingContext";

function OverTime({ timeline, byDay }: { timeline: UsageReport["timeline"]; byDay: boolean }) {
  const l = useLocale();
  const { t } = l;
  const bars = timeline.map(({ at, cost }) => ({
    key: at,
    value: cost,
    label: when(at, byDay ? "day" : "hour", l),
    short: when(at, byDay ? "tick" : "hour", l),
  }));
  return (
    <Section title={t("Dans le temps", "Over time")}>
      <Bars title={t("Coût dans le temps", "Cost over time")} bars={bars} />
    </Section>
  );
}

/** Everything about one period. */
function PeriodReport({ data, onOpen }: { data: UsageReport; onOpen: (session: string) => void }) {
  const l = useLocale();
  const { t } = l;
  const { total, since, exact, period } = data;
  const spent = total > 0;
  const start = when(since, "full", l);
  return (
    <>
      <Section
        title={t(`${price(total, l)} depuis ${start}`, `${price(total, l)} since ${start}`)}
        note={
          exact
            ? undefined
            : t("Début estimé : Claude Code n'a pas donné l'heure exacte.", "Estimated start: Claude Code did not give the exact time.")
        }
      >
        {spent ? <Causes data={data} /> : <p className="muted">{t("Rien sur cette période.", "Nothing over this period.")}</p>}
      </Section>
      {spent && <OverTime timeline={data.timeline} byDay={period === "week" || period === "month"} />}
      {data.sessions.length > 0 && <CostlySessions data={data} onOpen={onOpen} />}
      <Jumps jumps={data.jumps} measures={data.measures} />
      {data.models.length > 0 && <CostByModel data={data} />}
    </>
  );
}

/** How the week is shared, and what a whole one would be worth. */
function WeekNote({ account, weekValue }: { account: Account; weekValue: number | null }) {
  const { t, percent } = useLocale();
  const value = weekValue && Math.round(weekValue);
  return (
    <p className="muted">
      {t("Cette semaine : ", "This week: ")}
      {account.weekShares.map((s) => `${s.name} ${percent(s.percent / 100)}`).join(", ")}.{" "}
      {t("Les limites sont partagées entre claude.ai et Claude Code.", "Limits are shared between claude.ai and Claude Code.")}
      {weekValue &&
        t(
          ` Une semaine entière vaudrait environ ${value} $ au tarif API : estimation grossière, juste seulement si tu utilises Claude Code sur cet ordinateur uniquement.`,
          ` A whole week would be worth about $${value} at API prices: a rough estimate, right only if you use Claude Code on this computer alone.`,
        )}
    </p>
  );
}

/** Where did my limit go? */
export function Usage({ onOpen }: { onOpen: (session: string) => void }) {
  const { t } = useLocale();
  const [period, setPeriod] = useState<Period>("week");
  const { data, error, loading, reload } = useLoad(usageOf[period], true);
  const summary = useLoad(api.overview, true);
  const overview = summary.data;
  const account = overview?.account;
  return (
    <Page
      title={t("Où part ta limite ?", "Where does your limit go?")}
      intro={t(
        "Prix publics de l'API. Avec un abonnement, ce n'est pas une facture : c'est la meilleure mesure de ce que chaque chose consomme.",
        "Public API prices. With a subscription, this is not a bill: it is the best measure of what each thing uses up.",
      )}
      tools={
        <Segmented
          label={t("Période", "Period")}
          value={period}
          onChange={setPeriod}
          options={[
            ["session", "5 h"],
            ["day", t("Jour", "Day")],
            ["week", t("Semaine", "Week")],
            ["month", t("30 jours", "30 days")],
          ]}
        />
      }
    >
      {account && <Limits account={account} />}
      {!overview && (
        <Section title={t("Limites de ton abonnement", "Limits of your subscription")}>
          <Pending error={summary.error} onRetry={summary.reload}>
            {t("Lecture de ton compte…", "Reading your account…")}
          </Pending>
        </Section>
      )}
      {data ? (
        <div className={loading ? "stale" : ""}>
          <PeriodReport data={data} onOpen={onOpen} />
        </div>
      ) : (
        <Section title={t("Sur cette période", "Over this period")}>
          <Pending error={error} onRetry={reload}>
            {t("Lecture de tes conversations…", "Reading your conversations…")}
          </Pending>
        </Section>
      )}
      {account && account.context.length > 0 && <StartingContext account={account} />}
      {account && account.weekShares.length > 0 && <WeekNote account={account} weekValue={overview.weekValue} />}
    </Page>
  );
}
