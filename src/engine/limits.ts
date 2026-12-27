/**
 * Remembers how the subscription limits rise over time, to say what made them rise.
 * Claude Code only gives the current percentage: a measure is kept each time it changes.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import type { Account, Jump } from "../shared/types.ts";
import { isObject, join, type Paths, parseJson } from "./files.ts";
import { linesOf, readBytes } from "./jsonl.ts";

export interface Measure {
  ts: string;
  /** Percentage of the 5-hour limit, and the Unix time (s) when it resets. */
  session: number | null;
  sessionReset: number | null;
  week: number | null;
  weekReset: number | null;
}

/** Points of a limit worth a line in the page. */
const STEP = { session: 5, week: 2 } as const;
const file = (paths: Paths) => join(paths.data, "limits.jsonl");
const same = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 120);

export function readMeasures(paths: Paths): Measure[] {
  return [...linesOf(readBytes(file(paths), -500_000))]
    .map((line) => parseJson(line.toString()))
    .filter((row) => isObject(row) && typeof row.ts === "string") as Measure[];
}

export function record(paths: Paths, now: Omit<Measure, "ts">): void {
  if (now.session === null && now.week === null) return;
  const last = parseJson([...linesOf(readBytes(file(paths), -400))].at(-1)?.toString() ?? "") as Measure | undefined;
  if (last && last.session === now.session && last.week === now.week && same(last.sessionReset, now.sessionReset)) return;
  mkdirSync(paths.data, { recursive: true });
  appendFileSync(file(paths), `${JSON.stringify({ ts: new Date().toISOString(), ...now })}\n`);
}

const seconds = (date: string | null | undefined) => (date ? Math.round(Date.parse(date) / 1000) : null);

export function recordAccount(paths: Paths, account: Account): void {
  const [session, week] = ["session", "week"].map((kind) => account.limits.find((l) => l.kind === kind));
  record(paths, {
    session: session ? Math.round(session.percent) : null,
    sessionReset: seconds(session?.resetsAt),
    week: week ? Math.round(week.percent) : null,
    weekReset: seconds(week?.resetsAt),
  });
}

/** Rises of a limit since a date, the largest first. `cost` and `titles` are filled by the caller. */
export function jumps(measures: Measure[], since: number): Omit<Jump, "cost" | "titles">[] {
  const found: Omit<Jump, "cost" | "titles">[] = [];
  for (const limit of ["session", "week"] as const) {
    let start: Measure | null = null;
    for (const m of measures) {
      const value = m[limit];
      if (value === null || Date.parse(m.ts) < since) continue;
      const from = start?.[limit] ?? null;
      if (!start || from === null || value < from || !same(start[`${limit}Reset`], m[`${limit}Reset`])) start = m;
      else if (value - from >= STEP[limit]) {
        found.push({ limit, from: start.ts, to: m.ts, before: from, after: value });
        start = m;
      }
    }
  }
  return found.sort((a, b) => b.after - b.before - (a.after - a.before)).slice(0, 8);
}
