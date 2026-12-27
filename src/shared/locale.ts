/** Texts and numbers in the chosen language. Both languages sit side by side in the code: no key to look up. */
import type { Lang, Status } from "./types.ts";

export type T = (fr: string, en: string) => string;

export interface Locale {
  lang: Lang;
  t: T;
  tag: string;
  usd: (value: number) => string;
  percent: (value: number) => string;
  tokens: (value: number) => string;
  number: (value: number, digits?: number) => string;
}

function build(lang: Lang): Locale {
  const french = lang === "fr";
  const tag = french ? "fr-FR" : "en-US";
  const number = (value: number, digits = 0) =>
    value.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
  return {
    lang,
    tag,
    number,
    t: (fr, en) => (french ? fr : en),
    usd: (value) => (french ? `${number(value, 2)} $` : `$${number(value, 2)}`),
    percent: (value) => `${Math.round(value * 100)}${french ? " %" : "%"}`,
    tokens: (value) => `${Math.round(value / 1000)}${french ? " k" : "k"} tokens`,
  };
}

const LOCALES: Record<Lang, Locale> = { fr: build("fr"), en: build("en") };

export const locale = (lang: Lang): Locale => LOCALES[lang];
export const isLang = (value: unknown): value is Lang => value === "fr" || value === "en";

/** A state is always written, never given by its colour alone. */
export const statusLabel = (status: Status, { t }: Locale): string =>
  ({
    good: t("Dans la norme", "Within the norm"),
    warn: t("À améliorer", "To improve"),
    bad: t("Hors norme", "Outside the norm"),
    unknown: t("Pas assez de données", "Not enough data"),
  })[status];
