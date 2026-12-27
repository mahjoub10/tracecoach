/**
 * Measures compared with a norm; the worst one gives the verdict.
 *
 * Only the cost per day comes from the official documentation (code.claude.com/docs/en/costs, read on 2026-12-26:
 * $13 on average, under $30 for 90% of users). The other thresholds are markers chosen for this project: adjust them here.
 */
import type { Locale } from "../shared/locale.ts";
import type { Metric, Status } from "../shared/types.ts";
import { riskyCommands, secretReads } from "./rules/safety.ts";
import { slowCalls } from "./rules/speed.ts";
import { combine, count, type Group, localDay, longShare, median, type Stats } from "./stats.ts";

const ORDER: Status[] = ["unknown", "good", "warn", "bad"];
/** Below these, a measure would say nothing. */
const MIN_ANSWERS = 10;
const MIN_WAITS = 5;
const MIN_CALLS = 20;
const MIN_VERDICT_ANSWERS = 3;

/** Smaller is better: good up to `good`, outside the norm beyond `limit`. */
const grade = (value: number, good: number, limit: number): Status => (value <= good ? "good" : value <= limit ? "warn" : "bad");

function costMetrics(stats: Stats, { t, usd, percent }: Locale): Metric[] {
  const metrics: Metric[] = [];
  const days = new Set([...stats.answers.values()].map((a) => localDay(a.ts)).filter(Boolean));
  if (days.size) {
    const daily = stats.cost / days.size;
    metrics.push({
      id: "daily_cost",
      domain: t("Coût", "Cost"),
      label: t("Coût par jour actif", "Cost per active day"),
      value: usd(daily),
      norm: t("13 $ en moyenne, 30 $ au plus", "$13 on average, $30 at most"),
      status: grade(daily, 13, 30),
      official: true,
    });
  }
  if (stats.answers.size >= MIN_ANSWERS)
    metrics.push({
      id: "cache",
      domain: t("Coût", "Cost"),
      label: t("Lecture depuis le cache", "Read from the cache"),
      value: percent(stats.cacheRate),
      norm: t("au moins 80 %", "at least 80%"),
      status: grade(1 - stats.cacheRate, 0.2, 0.4),
      official: false,
    });
  if (stats.cost) {
    const share = longShare(stats);
    metrics.push({
      id: "long_share",
      domain: t("Contexte", "Context"),
      label: t("Part du coût en conversation très longue", "Share of cost in very long conversations"),
      value: percent(share),
      norm: t("20 % au plus", "20% at most"),
      status: grade(share, 0.2, 0.4),
      official: false,
    });
  }
  return metrics;
}

function speedMetrics(stats: Stats, { t, percent, number }: Locale): Metric[] {
  const metrics: Metric[] = [];
  const calls = [...stats.calls.values()];
  if (stats.waits.length >= MIN_WAITS) {
    const wait = median(stats.waits);
    metrics.push({
      id: "wait",
      domain: t("Vitesse", "Speed"),
      label: t("Réponse du modèle (médiane)", "Model answer (median)"),
      value: `${number(wait, 1)} s`,
      norm: t("10 s au plus", "10 s at most"),
      status: grade(wait, 10, 30),
      official: false,
    });
  }
  if (calls.length >= MIN_CALLS) {
    const slow = slowCalls(stats).length / calls.length;
    const failed = count(calls, (c) => c.error) / calls.length;
    metrics.push(
      {
        id: "slow",
        domain: t("Vitesse", "Speed"),
        label: t("Outils de plus d'une minute", "Tools over a minute"),
        value: percent(slow),
        norm: t("5 % au plus", "5% at most"),
        status: grade(slow, 0.05, 0.15),
        official: false,
      },
      {
        id: "failed",
        domain: t("Fiabilité", "Reliability"),
        label: t("Outils en échec", "Failed tools"),
        value: percent(failed),
        norm: t("10 % au plus", "10% at most"),
        status: grade(failed, 0.1, 0.2),
        official: false,
      },
    );
  }
  return metrics;
}

function safetyMetrics(stats: Stats, { t }: Locale): Metric[] {
  if (!stats.calls.size) return [];
  const [risky, secrets] = [riskyCommands(stats, t).length, secretReads(stats)];
  const common = { domain: t("Sécurité", "Safety"), norm: t("0, ou voulues", "0, or intended"), official: false };
  const status = (found: number) => grade(found, 0, Number.POSITIVE_INFINITY);
  return [
    { ...common, id: "risky", label: t("Commandes sensibles", "Sensitive commands"), value: String(risky), status: status(risky) },
    {
      ...common,
      id: "secrets",
      label: t("Lectures de fichiers de secrets", "Reads of secret files"),
      value: String(secrets),
      status: status(secrets),
    },
  ];
}

/** Measures taken from the sessions; one without enough data is left out. */
export const usageMetrics = (stats: Stats, l: Locale): Metric[] => [
  ...costMetrics(stats, l),
  ...speedMetrics(stats, l),
  ...safetyMetrics(stats, l),
];

/** Measures of the configuration. */
export function setupMetrics(groups: Group[], { t }: Locale): Metric[] {
  const [, config] = combine(groups);
  const safe = config.env === "full";
  const env = { full: t("oui", "yes"), partial: t("en partie", "in part"), unconfirmed: t("non confirmé", "not confirmed") };
  const bypass = config.mode === "bypassPermissions";
  const loaded = count(groups, ([, c]) => Object.keys(c.claudeMd).length > 0);
  const [yes, active, safety] = [t("oui", "yes"), t("actives", "on"), t("Sécurité", "Safety")];
  return [
    {
      id: "env",
      domain: safety,
      label: t("Fichiers .env protégés", ".env files protected"),
      value: env[config.env],
      norm: yes,
      status: safe ? "good" : "warn",
      official: false,
    },
    {
      id: "permissions",
      domain: safety,
      label: t("Autorisations", "Permissions"),
      value: bypass ? t("désactivées", "off") : active,
      norm: active,
      status: bypass ? "bad" : "good",
      official: false,
    },
    {
      id: "memory",
      domain: t("Mémoire", "Memory"),
      label: t("Sessions avec un CLAUDE.md chargé", "Sessions with a CLAUDE.md loaded"),
      value: t(`${loaded} sur ${groups.length}`, `${loaded} of ${groups.length}`),
      norm: t("au moins 80 %", "at least 80%"),
      status: grade(1 - loaded / groups.length, 0.2, 1),
      official: false,
    },
  ];
}

export function verdict(stats: Stats, metrics: Metric[]): Status {
  if (stats.answers.size < MIN_VERDICT_ANSWERS) return "unknown";
  return metrics.reduce<Status>((worst, m) => (ORDER.indexOf(m.status) > ORDER.indexOf(worst) ? m.status : worst), "good");
}
