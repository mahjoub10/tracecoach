/** Conversations of this computer: list, live reading, search, and settings of the page. */
import { setTimeout as wait } from "node:timers/promises";
import { search } from "../../engine/search.ts";
import { compactSummaries, listSessions } from "../../engine/sessions.ts";
import { saveSettings } from "../../engine/settings.ts";
import { readCall, SessionTail } from "../../engine/transcripts.ts";
import type { CallText, SessionList } from "../../shared/types.ts";
import { HttpError, type Request, type Routes } from "../http.ts";
import type { Services } from "../services.ts";

const POLL_MS = 300;
/** Quiet reads before saying that the connection is alive. */
const PING_EVERY = 50;
const MAX_QUERY = 200;

/** Sends the past of the session, then everything new. */
async function follow(services: Services, { query, response, closed }: Request): Promise<void> {
  const key = query.get("session") ?? "";
  const tail = new SessionTail(services.pathOf(key), services.settings.content);
  const run = services.runOf(key);
  const send = (name: string, data: unknown) => response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
  send("reset", {});
  let quiet = 0;
  let seenVersion = -1;
  while (!closed.aborted) {
    if (run && run.version !== seenVersion) {
      seenVersion = run.version;
      send("run", run.view());
    }
    const events = tail.poll();
    if (events.length) send("batch", events);
    quiet = events.length ? 0 : quiet + 1;
    if (quiet && quiet % PING_EVERY === 0) response.write(": ping\n\n");
    await wait(POLL_MS);
  }
}

/** One call, asked by a click. Recognisable secrets are hidden, unless the user chose to see the full texts. */
function callText(services: Services, query: URLSearchParams): CallText {
  const id = query.get("id");
  const found = id ? readCall(services.pathOf(query.get("session")), id, !services.settings.content) : null;
  if (!found) throw new HttpError(404, services.l.t("Cet appel est introuvable", "This call cannot be found"));
  return found;
}

export const sessionRoutes = (services: Services): Routes => {
  const { paths } = services;
  return {
    "GET /api/sessions": (): SessionList => ({
      home: paths.home,
      settings: services.settings,
      sessions: listSessions(paths.projects),
    }),
    "GET /api/stream": (request) => follow(services, request),
    "GET /api/call": ({ query }) => callText(services, query),
    "GET /api/summary": ({ query }) => compactSummaries(services.pathOf(query.get("session"))),
    "GET /api/search": ({ query }) => search(paths, (query.get("q") ?? "").slice(0, MAX_QUERY)),
    "POST /api/settings": ({ body }) => saveSettings(paths, body),
  };
};
