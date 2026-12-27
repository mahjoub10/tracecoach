/** Tiny web server for this computer only: routes, protections and files. No dependency. */

import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname } from "node:path";
import { isObject, type Json, join, parseJson } from "../engine/files.ts";
import type { Lang } from "../shared/types.ts";
import { KEY_HEADER } from "./access.ts";

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface Request {
  query: URLSearchParams;
  body: Json;
  response: ServerResponse;
  closed: AbortSignal;
}
/** Returns the JSON to send, or nothing when it has written the answer itself. */
type Handler = (request: Request) => unknown;
export type Routes = Record<string, Handler>;
/** Answer to a request that only changes something. */
export const DONE = { ok: true };

const MAX_BODY = 1_000_000;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
/** Only a code editor (our extension) may show the page inside its own window, never a web site. */
const HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors vscode-webview: vscode-file:; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

function sendJson(response: ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(data ?? null));
}

async function readBody(request: IncomingMessage): Promise<Json> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "Request too large");
    chunks.push(chunk);
  }
  const data = parseJson(Buffer.concat(chunks).toString() || "{}");
  if (!isObject(data)) throw new HttpError(400, "Invalid request");
  return data;
}

async function sendFile(response: ServerResponse, web: string, path: string): Promise<void> {
  const name = path === "/" ? "index.html" : /^\/((assets\/)?[\w-]+(\.[\w-]+)+)$/.exec(path)?.[1];
  const data = name ? await readFile(join(web, name)).catch(() => null) : null;
  if (!data) throw new HttpError(404, path === "/" ? "The web page is not built: run npm run bundle" : "Not found");
  response.writeHead(200, { "Content-Type": TYPES[extname(name!)] ?? "application/octet-stream" }).end(data);
}

interface Options {
  routes: Routes;
  /** Routes that anyone may call; the others need the key. */
  open: string[];
  isKey: (key: string) => boolean;
  web: string;
  lang: () => Lang;
  onRequest: () => void;
  /** Status of an expected error, such as a refused improvement. */
  statusOf: (error: unknown) => number | null;
}

export function createApp({ routes, open, isKey, web, lang, onRequest, statusOf }: Options): Server {
  return createServer(async (request, response) => {
    onRequest();
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
    try {
      const host = request.headers.host ?? "";
      // Stops an outside site from reaching this server with "DNS rebinding".
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) throw new HttpError(400, "Invalid host");
      const read = request.method === "GET" || request.method === "HEAD";
      // Another site open in the browser must not be able to start Claude.
      if (!read && request.headers.origin !== `http://${host}`)
        throw new HttpError(403, lang() === "fr" ? "Origine refusée" : "Origin refused");
      const url = new URL(request.url ?? "/", `http://${host}`);
      const name = `${read ? "GET" : request.method} ${url.pathname}`;
      const route = routes[name];
      if (!route) {
        if (read && !url.pathname.startsWith("/api/")) return await sendFile(response, web, url.pathname);
        throw new HttpError(404, "Not found");
      }
      if (!open.includes(name) && !isKey(String(request.headers[KEY_HEADER] ?? "")))
        throw new HttpError(
          401,
          lang() === "fr" ? "Accès refusé : ouvre TraceCoach avec /coach:open" : "Access refused: open TraceCoach with /coach:open",
        );
      const closed = new AbortController();
      response.on("close", () => closed.abort());
      const data = await route({ query: url.searchParams, body: read ? {} : await readBody(request), response, closed: closed.signal });
      if (!response.headersSent) sendJson(response, 200, data);
    } catch (error) {
      if (response.headersSent) return void response.end();
      const status = error instanceof HttpError ? error.status : statusOf(error);
      if (status === null) console.error(error);
      sendJson(response, status ?? 500, { error: error instanceof Error ? error.message : String(error) });
    }
  });
}
