/** `settings [NAME VALUE]`: read or change a setting of the coach. */
import { Refused } from "../engine/improvements.ts";
import { readSettings, saveSettings } from "../engine/settings.ts";
import { type Locale, locale } from "../shared/locale.ts";
import type { Settings } from "../shared/types.ts";
import type { Desk } from "./context.ts";

/** What the words typed mean; `saveSettings` ignores the values that make no sense. */
function changeOf(name: string, value: string, { t }: Locale): Record<string, unknown> {
  switch (name) {
    case "lang":
      return { lang: value };
    case "budget":
      return { budget: value === "" ? Number.NaN : Number(value.replace(",", ".")) };
    case "content":
      return { content: { on: true, off: false }[value] };
    default:
      throw new Refused(t(`Réglage inconnu : ${name}`, `Unknown setting: ${name}`));
  }
}

/** In the language just chosen. */
function settingsText({ lang, budget, content }: Settings): string {
  const { t } = locale(lang);
  const shown = content ? "on" : "off";
  return [
    t(`lang : ${lang} (fr ou en)`, `lang: ${lang} (fr or en)`),
    t(
      `budget : ${budget ? `${budget} $ par jour au tarif API` : "aucun"}`,
      `budget: ${budget ? `$${budget} a day at API prices` : "none"}`,
    ),
    t(`content : ${shown} (textes complets dans la page web)`, `content: ${shown} (full texts in the web page)`),
  ].join("\n");
}

export function changeSettings({ paths, l, words: [name, value = ""] }: Desk): string {
  return settingsText(name ? saveSettings(paths, changeOf(name, value, l)) : readSettings(paths));
}
