import type {
  CallText,
  Coach,
  Comparison,
  FolderView,
  Guide,
  ImprovementList,
  InventoryItem,
  Mode,
  Model,
  Overview,
  Period,
  Replay,
  Report,
  SearchHit,
  SessionList,
  Settings,
  UsageReport,
} from "../../src/shared/types";
import { keyHeader } from "./access";

/** A list that takes longer than this will not come: another request has better chances. */
const LIST_MS = 30_000;

const english = () => document.documentElement.lang === "en";

async function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    signal,
    ...(body === undefined
      ? { headers: keyHeader() }
      : { method: "POST", headers: { ...keyHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => {
    // The browser only says "Failed to fetch".
    throw new Error(
      english()
        ? "TraceCoach does not answer. If it was stopped, open it again (/coach:open)."
        : "TraceCoach ne répond pas. S'il a été arrêté, rouvre-le (/coach:open).",
    );
  });
  const data = await response.json().catch(() => ({}));
  // The page is newer than the server that still runs: it asks for something unknown there.
  if (response.status === 404 && data?.error === "Not found")
    throw new Error(
      english()
        ? "TraceCoach was updated: open it again to restart it (/coach:open, or the same command as the first time)."
        : "TraceCoach a été mis à jour : ouvre-le à nouveau pour le relancer (/coach:open, ou la même commande que la première fois).",
    );
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : `HTTP ${response.status}`);
  return data as T;
}

const query = (values: Record<string, string | boolean | null>) =>
  new URLSearchParams(Object.entries(values).flatMap(([k, v]) => (v === null ? [] : [[k, String(v)]]))).toString();

export interface CommandInput {
  prompt: string;
  cwd: string;
  mode: Mode;
  model: Model;
  session: string | null;
  /** Question asked again, to compare. */
  replay?: { source: string; turn: number };
}
/** What a report is about: one conversation, or all of them. */
export interface Scope {
  session: string | null;
  everything: boolean;
}
type Done = { ok: true };

export const api = {
  sessions: () => request<SessionList>("/api/sessions", undefined, AbortSignal.timeout(LIST_MS)),
  settings: (change: Partial<Settings>) => request<Settings>("/api/settings", change),
  run: (command: CommandInput) => request<{ session: string }>("/api/run", command),
  answer: (session: string, id: string, allow: boolean, answers: Record<string, string> = {}) =>
    request<Done>("/api/answer", { session, id, allow, answers }),
  folders: (path: string) => request<FolderView>(`/api/folders?${query({ path })}`),
  mode: (session: string, mode: "ask" | "auto") => request<Done>("/api/mode", { session, mode }),
  stop: (session: string) => request<Done>("/api/stop", { session }),
  call: (session: string, id: string) => request<CallText>(`/api/call?${query({ session, id })}`),
  summary: (session: string) => request<string[]>(`/api/summary?${query({ session })}`),
  search: (q: string) => request<SearchHit[]>(`/api/search?${query({ q })}`),
  report: ({ session, everything }: Scope) => request<Report>(`/api/report?${query({ session, everything })}`),
  coach: (session: string) => request<Coach>(`/api/coach?${query({ session })}`),
  /** `turn`: number of the message in the conversation. */
  replay: (session: string, turn: number) => request<Replay>(`/api/replay?${query({ session, turn: String(turn) })}`),
  resetComparison: (source: string, turn: number) => request<Done>("/api/comparisons/reset", { source, turn }),
  comparisons: (session: string | null) => request<Comparison[]>(`/api/comparisons?${query({ session })}`),
  downloadReport: async ({ session, everything }: Scope): Promise<void> => {
    const answer = await fetch(`/api/report.md?${query({ session, everything })}`, { headers: keyHeader() });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    const link = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(await answer.blob()),
      download: "claude-code-report.md",
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  },
  deep: (scope: Scope, model: Model) => request<{ session: string }>("/api/report/deep", { ...scope, model }),
  guide: () => request<Guide | null>("/api/guide"),
  overview: () => request<Overview>("/api/overview"),
  usage: (period: Period) => request<UsageReport>(`/api/usage?${query({ period })}`),
  inventory: () => request<InventoryItem[]>("/api/inventory"),
  improvements: () => request<ImprovementList>("/api/improvements"),
  accept: (scope: Scope, id: string) => request<Done>("/api/improvements/accept", { ...scope, id }),
  undo: (id: string) => request<Done>("/api/improvements/undo", { id }),
  try: (session: string | null, id: string) => request<{ session: string }>("/api/improvements/try", { session, id }),
};

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One function for each period, always the same: the last answers are kept by function. */
export const usageOf: Record<Period, () => Promise<UsageReport>> = {
  session: () => api.usage("session"),
  day: () => api.usage("day"),
  week: () => api.usage("week"),
  month: () => api.usage("month"),
};
