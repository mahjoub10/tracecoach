/**
 * Status line of Claude Code: model, size of the conversation, limits and when they reset.
 * Bundled alone (dist/statusline.mjs), because Claude Code runs it very often.
 */
import { readFileSync } from "node:fs";
import type { Locale } from "../shared/locale.ts";
import { locale } from "../shared/locale.ts";
import { isObject, type Json, Paths, parseJson } from "./files.ts";
import { record } from "./limits.ts";
import { readSettings } from "./settings.ts";

const COLORS = { green: 32, yellow: 33, red: 31, dim: 2 };
const paint = (color: keyof typeof COLORS, text: string) => `\u001b[${COLORS[color]}m${text}\u001b[0m`;
const level = (percent: number) => (percent >= 85 ? "red" : percent >= 60 ? "yellow" : "green");

/** "18:40" today, "lun. 18:40" another day. */
function moment(seconds: unknown, l: Locale, now: number): string {
  if (typeof seconds !== "number") return "";
  const date = new Date(seconds * 1000);
  const today = date.toDateString() === new Date(now).toDateString();
  return ` → ${date.toLocaleString(l.tag, { ...(!today && { weekday: "short" }), hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
}

export function statusLine(data: Json, l: Locale, now = Date.now()): string {
  const { t } = l;
  const parts = [data.model?.display_name ?? "Claude"];
  const context = data.context_window ?? {};
  const read = context.total_input_tokens ?? 0;
  if (read) {
    // The price of a step depends on the number of tokens, not on the share of the window.
    const color = read > 150_000 ? "red" : read > 100_000 ? "yellow" : "green";
    const advice = color === "red" ? t(" /clear ou /compact", " /clear or /compact") : "";
    parts.push(paint(color, `${t("contexte", "context")} ${Math.round(read / 1000)}k${advice}`));
  }
  for (const [name, row] of [
    ["5 h", data.rate_limits?.five_hour],
    [t("semaine", "week"), data.rate_limits?.seven_day],
  ] as const) {
    if (typeof row?.used_percentage !== "number") continue;
    parts.push(
      paint(level(row.used_percentage), `${name} ${l.percent(row.used_percentage / 100)}`) + paint("dim", moment(row.resets_at, l, now)),
    );
  }
  if (typeof data.cost?.total_cost_usd === "number") parts.push(paint("dim", l.usd(data.cost.total_cost_usd)));
  return parts.join(paint("dim", " · "));
}

const whole = (value: unknown) => (typeof value === "number" ? Math.round(value) : null);

export function main(): void {
  const data = parseJson(readFileSync(0, "utf8"));
  if (!isObject(data)) return;
  const paths = new Paths();
  console.log(statusLine(data, locale(readSettings(paths).lang)));
  const { five_hour: session, seven_day: week } = data.rate_limits ?? {};
  try {
    record(paths, {
      session: whole(session?.used_percentage),
      sessionReset: whole(session?.resets_at),
      week: whole(week?.used_percentage),
      weekReset: whole(week?.resets_at),
    });
  } catch {
    // The line matters more than the measure.
  }
}
