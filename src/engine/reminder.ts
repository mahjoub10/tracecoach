/** Reminders of the Stop hook, shown to the user only: they cost no token. */

import type { Locale } from "../shared/locale.ts";
import { isFile, isObject, type Json, join, type Paths, parseJson, readObject, readText, writeFile } from "./files.ts";
import { linesOf, readBytes } from "./jsonl.ts";
import { isLasting } from "./remember.ts";
import { readSettings } from "./settings.ts";
import { localDay, sessionStats } from "./stats.ts";
import { isHuman, MAIN, parseRow, textsOf } from "./transcripts.ts";
import { spentToday } from "./usage.ts";

const STEPS = [100_000, 200_000, 400_000];
const TAIL = 1_000_000;
/** The spending of the day is read again at most every five minutes. */
const PAUSE = 5 * 60_000;
const BUDGET_STEPS = [80, 100];

/** Tokens read by the last answer of the main conversation. */
function lastContext(path: string): number {
  for (const line of [...linesOf(readBytes(path, -TAIL))].reverse()) {
    if (!line.includes('"usage"')) continue;
    const row = parseJson(line.toString());
    const answer = isObject(row) ? parseRow(row).find((e) => e.kind === "llm" && e.agent === MAIN) : undefined;
    if (answer?.kind === "llm") return answer.context;
  }
  return 0;
}

/** Says once per step that the conversation is getting heavy. */
export function sizeReminder(event: Json, memory: string, { t, tokens }: Locale): string | null {
  const [path, session] = [String(event.transcript_path ?? ""), String(event.session_id ?? "")];
  if (!/^[\w-]+$/.test(session) || !isFile(path)) return null;
  const context = lastContext(path);
  const step = STEPS.findLast((s) => context >= s) ?? 0;
  const file = join(memory, `${session}.txt`);
  const seen = Number(readText(file) ?? 0);
  if (step === seen) return null;
  writeFile(file, String(step)); // goes down after /compact: the reminder can be used again
  if (step < seen) return null;
  return t(
    `Coach : cette conversation fait ${tokens(context)}, relus à chaque étape. Nouveau sujet : /clear. Même sujet : /compact.`,
    `Coach: this conversation is ${tokens(context)}, read again at every step. New topic: /clear. Same topic: /compact.`,
  );
}

/** Says once a day, at 80% then 100%, that the daily budget chosen by the user is reached. */
export function budgetReminder(paths: Paths, memory: string, { t, usd }: Locale, now = Date.now()): string | null {
  const { budget } = readSettings(paths);
  if (!budget) return null;
  const file = join(memory, "budget.json");
  const old = readObject(file);
  const today = localDay(now);
  if (now - (old.checked ?? 0) < PAUSE) return null;
  const spent = spentToday(paths, (path) => sessionStats(path).answers, now);
  const step = BUDGET_STEPS.findLast((s) => spent >= (budget * s) / 100) ?? 0;
  const seen = old.day === today ? old.step : 0;
  writeFile(file, JSON.stringify({ day: today, step: Math.max(step, seen), checked: now }));
  if (step <= seen) return null;
  return t(
    `Coach : ${usd(spent)} dépensés aujourd'hui au tarif API, pour un budget de ${usd(budget)}. Détail : /coach:limits.`,
    `Coach: ${usd(spent)} spent today at API prices, for a budget of ${usd(budget)}. Details: /coach:limits.`,
  );
}

/** Suggests saving the last message when it sounds like a lasting instruction and Claude has not suggested it itself. */
export function memoryReminder(event: Json, memory: string, { t }: Locale): string | null {
  const [path, session] = [String(event.transcript_path ?? ""), String(event.session_id ?? "")];
  if (!/^[\w-]+$/.test(session) || !isFile(path)) return null;
  for (const line of [...linesOf(readBytes(path, -TAIL))].reverse()) {
    if (line.includes("coach.mjs") && line.includes(" remember ")) return null;
    if (!line.includes('"user"')) continue;
    const row = parseJson(line.toString());
    if (!isObject(row) || row.type !== "user" || !isObject(row.message)) continue;
    const text = textsOf(row.message).texts.join("\n");
    if (!text || !isHuman(row, text)) continue;
    const file = join(memory, `${session}-memory.txt`);
    const id = String(row.uuid ?? row.timestamp ?? "");
    if (!isLasting(text) || readText(file) === id) return null;
    writeFile(file, id);
    return t(
      "Coach : ton message ressemble à une consigne durable. Pour la garder, dans ce projet ou partout : /coach:remember.",
      "Coach: your message sounds like a lasting instruction. To keep it, in this project or everywhere: /coach:remember.",
    );
  }
  return null;
}
