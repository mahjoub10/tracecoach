/** Settings of this tool, shared by the plugin and the web page. */
import { isLang } from "../shared/locale.ts";
import type { Settings } from "../shared/types.ts";
import { join, type Paths, readObject, writeFile } from "./files.ts";

const file = (paths: Paths) => join(paths.data, "settings.json");

/** Keeps known and valid values only. */
function clean(data: Record<string, unknown>, base: Settings): Settings {
  const { lang, budget, content } = data;
  return {
    lang: isLang(lang) ? lang : base.lang,
    budget: typeof budget === "number" && Number.isFinite(budget) && budget >= 0 ? budget : base.budget,
    content: typeof content === "boolean" ? content : base.content,
  };
}

export const readSettings = (paths: Paths): Settings => clean(readObject(file(paths)), { lang: "fr", budget: 0, content: false });

export function saveSettings(paths: Paths, change: Record<string, unknown>): Settings {
  const settings = clean(change, readSettings(paths));
  writeFile(file(paths), `${JSON.stringify(settings, null, 2)}\n`);
  return settings;
}
