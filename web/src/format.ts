import type { Locale } from "../../src/shared/locale";

/** Prices of a step are often under a cent: three decimals then. */
export function price(value: number | null, l: Locale): string {
  if (value === null) return l.t("prix inconnu", "unknown price");
  const money = (n: number, digits: number) => l.t(`${l.number(n, digits)} $`, `$${l.number(n, digits)}`);
  if (value > 0 && value < 0.001) return `< ${money(0.001, 3)}`;
  return money(value, value === 0 || value >= 0.1 ? 2 : 3);
}

export const count = (value: number, l: Locale) =>
  new Intl.NumberFormat(l.tag, { notation: "compact", maximumFractionDigits: 1 }).format(value);

export function duration(ms: number | null, l: Locale): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${l.number(ms / 1000, 1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

/** "2 h 05 min", "3 j 4 h": for something that will happen. */
export function delay(ms: number, l: Locale): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}\u00a0${l.t("j", "d")}\u00a0${hours % 24}\u00a0h`;
  return hours ? `${hours}\u00a0h\u00a0${String(minutes % 60).padStart(2, "0")}` : `${minutes}\u00a0min`;
}

const DATES = {
  time: { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" },
  hour: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  day: { weekday: "short", day: "numeric", month: "short" },
  tick: { day: "numeric", month: "short" },
  date: { day: "numeric", month: "short", year: "numeric" },
  moment: { weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  full: { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export const when = (date: string | number, style: keyof typeof DATES, l: Locale) =>
  date ? new Date(date).toLocaleString(l.tag, DATES[style]) : "";

/** "il y a 5 min", "hier": for something that happened. */
export function ago(ms: number, l: Locale, now = Date.now()): string {
  const minutes = Math.round((ms - now) / 60_000);
  const format = new Intl.RelativeTimeFormat(l.tag, { numeric: "auto" });
  if (minutes >= 0) return l.t("à l'instant", "just now");
  if (minutes > -60) return format.format(minutes, "minute");
  if (minutes > -24 * 60) return format.format(Math.round(minutes / 60), "hour");
  return format.format(Math.round(minutes / 1440), "day");
}

/** A small share is not nothing. */
export const share = (part: number, total: number, l: Locale) => {
  const value = total ? part / total : 0;
  return value > 0 && value < 0.005 ? `< ${l.percent(0.01)}` : l.percent(value);
};

export const modelName = (model: string) => model.replace(/^claude-/, "");
export const homePath = (path: string) => path.replace(/^(\/(?:Users|home)\/[^/]+|[A-Z]:\\Users\\[^\\]+)/, "~");
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const basename = (path: string) => path.split(/[\\/]/).at(-1) || path;
