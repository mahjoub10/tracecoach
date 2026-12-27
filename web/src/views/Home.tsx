import { useState } from "react";
import type {
  Guide,
  Overview,
  PlannedFinding,
  Report,
  Retention,
  SessionInfo,
  SessionList,
  SessionRow,
  UsageReport,
} from "../../../src/shared/types";
import { api, errorText, type Scope, usageOf } from "../api";
import { FindingCard } from "../components/FindingCard";
import { Limits } from "../components/Limits";
import { Badge, LinkButton, Meter, Page, Pending, Section } from "../components/ui";
import { ago, homePath, price } from "../format";
import { useLoad, useLocale } from "../hooks";
import type { View } from "../navigation";

const SHOWN_SESSIONS = 6;
const EVERYTHING: Scope = { session: null, everything: true };

/** Outside of the page: what they gave is still there when it is opened again. */
const everyReport = () => api.report(EVERYTHING);

type Loaded<T> = ReturnType<typeof useLoad<T>>;
type Go = (view: View) => void;

/** Nothing to show yet on this computer. */
function Welcome({ onGo }: { onGo: Go }) {
  const { t } = useLocale();
  return (
    <Page title={t("Bienvenue", "Welcome")}>
      <Section title={t("Aucune conversation sur cet ordinateur", "No conversation on this computer")}>
        <p>
          {t(
            "Lance claude dans un terminal, ou écris une première demande depuis la vue En direct. Cette page se remplira toute seule.",
            "Run claude in a terminal, or write a first request from the Live view. This page will fill itself.",
          )}
        </p>
        <div className="row">
          <button type="button" className="primary" onClick={() => onGo("live")}>
            {t("Écrire une demande", "Write a request")}
          </button>
        </div>
      </Section>
    </Page>
  );
}

function AccountLimits({ overview }: { overview: Loaded<Overview> }) {
  const { t } = useLocale();
  if (!overview.data)
    return (
      <Section title={t("Limites de ton abonnement", "Limits of your subscription")}>
        <Pending error={overview.error} onRetry={overview.reload}>
          {t("Lecture de ton compte…", "Reading your account…")}
        </Pending>
      </Section>
    );
  const { account } = overview.data;
  if (account?.limits.length) return <Limits account={account} />;
  return (
    <p className="notice">
      {t(
        "Les limites de ton abonnement ne sont pas disponibles. Vérifie avec claude, puis /usage.",
        "The limits of your subscription are not available. Check with claude, then /usage.",
      )}
    </p>
  );
}

/** Claude Code erases old conversations without saying so. */
function RetentionNotice({ retention: { soon, days, chosen }, onGo }: { retention: Retention; onGo: Go }) {
  const { t } = useLocale();
  if (!soon || chosen) return null;
  return (
    <p className="notice">
      {t(
        `${soon} conversation(s) seront supprimées par Claude Code dans moins d'une semaine : il les efface après ${days} jours, sans prévenir.`,
        `${soon} conversation(s) will be deleted by Claude Code within a week: it erases them after ${days} days, without warning.`,
      )}{" "}
      <LinkButton onClick={() => onGo("improve")}>{t("Les garder plus longtemps", "Keep them longer")}</LinkButton>
    </p>
  );
}

/** The first piece of advice, one that can be installed when there is one. */
function NextStep({ report, onGo }: { report: Loaded<Report>; onGo: Go }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const problems = report.data?.findings.filter((f) => f.level !== "good") ?? [];
  const top = problems.find((f) => f.id) ?? problems[0];
  const others = problems.length - 1;

  async function accept({ id, action }: PlannedFinding) {
    setBusy(true);
    try {
      await api.accept(EVERYTHING, id!);
      setMessage(t(`Ajouté : ${action}. À annuler depuis Améliorer.`, `Added: ${action}. You can undo it from Improve.`));
      report.reload();
    } catch (e) {
      setMessage(errorText(e));
    }
    setBusy(false);
  }

  return (
    <Section
      title={t("À faire maintenant", "Do this now")}
      tools={others > 0 && <LinkButton onClick={() => onGo("improve")}>{t(`${others} autres conseils`, `${others} more tips`)}</LinkButton>}
    >
      <p role="status" className="done">
        {message}
      </p>
      {top ? (
        <FindingCard finding={top} busy={busy || report.loading} onAccept={() => accept(top)} />
      ) : report.data ? (
        <p>{t("Rien à corriger. Continue comme ça.", "Nothing to fix. Keep it up.")}</p>
      ) : (
        <Pending error={report.error} onRetry={report.reload}>
          {t("Analyse…", "Analysing…")}
        </Pending>
      )}
    </Section>
  );
}

function ThisWeek({ usage, today, budget, onGo }: { usage: Loaded<UsageReport>; today: number | undefined; budget: number; onGo: Go }) {
  const l = useLocale();
  const { t, percent } = l;
  const { data } = usage;
  const cause = data?.causes.toSorted((a, b) => b.cost - a.cost)[0];
  return (
    <Section
      title={t("Cette semaine", "This week")}
      tools={<LinkButton onClick={() => onGo("usage")}>{t("Tout le détail", "All the details")}</LinkButton>}
    >
      {data ? (
        <>
          <p className="big">
            {price(data.total, l)} <small className="muted">{t("au tarif API", "at API prices")}</small>
          </p>
          {cause && data.total > 0 && (
            <p>
              {t("Première cause : ", "Main cause: ")}
              <strong>{cause.label}</strong>, {percent(cause.cost / data.total)}.
            </p>
          )}
          <p className="muted">
            {today !== undefined && t(`Aujourd'hui : ${price(today, l)}.`, `Today: ${price(today, l)}.`)}
            {budget > 0 && t(` Budget : ${price(budget, l)} par jour.`, ` Budget: ${price(budget, l)} a day.`)}
          </p>
        </>
      ) : (
        <Pending error={usage.error} onRetry={usage.reload}>
          {t("Calcul…", "Working it out…")}
        </Pending>
      )}
    </Section>
  );
}

function Level({ guide, onGo }: { guide: Loaded<Guide | null>; onGo: Go }) {
  const { t } = useLocale();
  if (!guide.data)
    return guide.loading || guide.error ? (
      <Section title={t("Ton niveau", "Your level")}>
        <Pending error={guide.error} onRetry={guide.reload}>
          {t("Calcul…", "Working it out…")}
        </Pending>
      </Section>
    ) : null;
  const { level, score, total, next } = guide.data;
  return (
    <Section
      title={t("Ton niveau", "Your level")}
      tools={<LinkButton onClick={() => onGo("learn")}>{t("Progresser", "Make progress")}</LinkButton>}
    >
      <p className="big">{level}</p>
      <Meter value={score} max={total} />
      <p className="muted">
        {t(`${score} bonnes pratiques sur ${total} évaluées`, `${score} good practices out of ${total} judged`)}
        {next !== null && next > 0 && t(`, encore ${next} pour le niveau suivant`, `, ${next} more for the next level`)}.
      </p>
    </Section>
  );
}

/** `row` is known once the report is ready. */
function LatestSession({ info, row, onOpen }: { info: SessionInfo; row: SessionRow | undefined; onOpen: (session: string) => void }) {
  const l = useLocale();
  return (
    <li>
      <button type="button" onClick={() => onOpen(info.key)}>
        <span className="excerpt">
          <strong>{info.title || l.t("Sans titre", "Untitled")}</strong> <span className="muted">{homePath(info.cwd)}</span>
        </span>
        {row && row.verdict !== "unknown" && <Badge status={row.verdict} />}
        <span className="muted">{ago(info.modified * 1000, l)}</span>
        <span className="num">{row ? price(row.cost, l) : ""}</span>
      </button>
    </li>
  );
}

interface Props {
  list: SessionList | null;
  onGo: Go;
  onOpen: (session: string) => void;
}

/** The state of Claude at a glance, and the one thing to do next. Each part shows up as soon as it is ready. */
export function Home({ list, onGo, onOpen }: Props) {
  const { t } = useLocale();
  const overview = useLoad(api.overview, true);
  const guide = useLoad(api.guide, true);
  const report = useLoad(everyReport, true);
  const usage = useLoad(usageOf.week, true);

  if (list && !list.sessions.length) return <Welcome onGo={onGo} />;
  const all = [overview, guide, report, usage];
  const loading = all.some((one) => one.loading);
  const refresh = () => {
    for (const { reload } of all) reload();
  };
  return (
    <Page
      title={t("Accueil", "Home")}
      tools={
        <button type="button" onClick={refresh} disabled={loading}>
          {loading ? t("Actualisation…", "Refreshing…") : t("Actualiser", "Refresh")}
        </button>
      }
    >
      <AccountLimits overview={overview} />
      {overview.data && <RetentionNotice retention={overview.data.retention} onGo={onGo} />}
      <div className="columns">
        <NextStep report={report} onGo={onGo} />
        <div>
          <ThisWeek usage={usage} today={overview.data?.spending.today} budget={list?.settings.budget ?? 0} onGo={onGo} />
          <Level guide={guide} onGo={onGo} />
        </div>
      </div>
      <Section
        title={t("Dernières conversations", "Latest conversations")}
        tools={<LinkButton onClick={() => onGo("history")}>{t("Toutes", "All")}</LinkButton>}
      >
        {list ? (
          <ul className="rows">
            {list.sessions.slice(0, SHOWN_SESSIONS).map((s) => (
              <LatestSession key={s.key} info={s} row={report.data?.sessions.find((r) => r.key === s.key)} onOpen={onOpen} />
            ))}
          </ul>
        ) : (
          <p className="empty">{t("Lecture de tes conversations…", "Reading your conversations…")}</p>
        )}
      </Section>
    </Page>
  );
}
