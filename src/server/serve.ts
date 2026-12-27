/** Puts the server together: services, web page, and stop when nobody is watching. */
import { statSync } from "node:fs";
import { BUNDLE } from "../engine/bundle.ts";
import { findClaude } from "../engine/claude.ts";
import { join, type Paths } from "../engine/files.ts";
import { Refused } from "../engine/improvements.ts";
import { proofOf, readKey, same, Tickets } from "./access.ts";
import { createApp, DONE, HttpError, type Routes } from "./http.ts";
import { apiRoutes } from "./routes/index.ts";
import { Services } from "./services.ts";
import { APP, VERSION } from "./version.ts";

/** Date of the program on the disk: it changes when TraceCoach is updated while the server runs. */
const programDate = (): number => statSync(process.argv[1] ?? "", { throwIfNoEntry: false })?.mtimeMs ?? 0;

interface ServeOptions {
  port: number;
  claude?: string;
  web?: string;
  /** Minutes without any page open before stopping; 0 = never. */
  autoStop?: number;
}

export async function serve(
  paths: Paths,
  { port, claude = findClaude(), web = join(BUNDLE, "web"), autoStop = 0 }: ServeOptions,
): Promise<{ port: number; ticket: () => string; close: () => Promise<void> }> {
  const services = new Services(paths, claude);
  const started = programDate();
  const key = readKey(paths);
  const isKey = (given: string) => same(given, key);
  const tickets = new Tickets();
  let last = Date.now();
  const close = async () => {
    clearInterval(timer);
    await services.runner.close();
    server.close();
    server.closeAllConnections();
  };
  const routes: Routes = {
    ...apiRoutes(services),
    "GET /api/health": ({ query }) => ({
      app: APP,
      version: VERSION,
      stale: programDate() !== started,
      busy: services.runner.busy > 0,
      proof: proofOf(key, query.get("nonce") ?? ""),
    }),
    "POST /api/ticket": () => ({ ticket: tickets.create() }),
    /** The page shows its ticket, or the key it kept from an earlier visit. */
    "POST /api/enter": ({ body }) => {
      const invited = tickets.use(String(body.ticket ?? ""));
      if (!invited && !isKey(String(body.key ?? ""))) throw new HttpError(401, "Access refused");
      return { key };
    },
    "POST /api/quit": () => {
      setTimeout(close, 50);
      return DONE;
    },
  };
  const server = createApp({
    routes,
    open: ["GET /api/health", "POST /api/enter"],
    isKey,
    web,
    lang: () => services.settings.lang,
    onRequest: () => {
      last = Date.now();
    },
    statusOf: (error) => (error instanceof Refused ? 409 : null),
  });
  // An open page keeps asking the server: silence means that nobody is watching any more.
  const timer = setInterval(() => {
    if (autoStop && Date.now() - last > autoStop * 60_000 && !services.runner.busy) void close();
  }, 15_000);
  await new Promise<void>((done, fail) => {
    server.once("error", (error) => {
      clearInterval(timer);
      fail(error);
    });
    server.listen(port, "127.0.0.1", done);
  });
  services.improvements.refresh(services.l);
  void services.warm().catch(console.error);
  const address = server.address();
  return { port: typeof address === "object" && address ? address.port : port, ticket: () => tickets.create(), close };
}
