/** Opens the web page: uses the server when it runs, starts it otherwise. */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { dirname, isObject, type Json, join, type Paths, resolve } from "../engine/files.ts";
import type { T } from "../shared/locale.ts";
import { KEY_HEADER, proofOf, readKey, same } from "./access.ts";
import { APP, VERSION } from "./version.ts";

const PORTS = Array.from({ length: 10 }, (_, i) => 8777 + i);
const IDLE_MINUTES = 30;
const START_MS = 20_000;

/**
 * Answer of our server; {} when another program or another user holds the port, null when it is free.
 * `proven`: it knows our key. A server from before the keys does not say anything about it.
 */
async function health(port: number, key: string): Promise<Json | null> {
  const nonce = randomBytes(16).toString("hex");
  try {
    const data = await (await fetch(`http://127.0.0.1:${port}/api/health?nonce=${nonce}`, { signal: AbortSignal.timeout(2000) })).json();
    if (!isObject(data) || data.app !== APP) return {};
    if (data.proof === undefined) return { ...data, proven: false };
    return same(String(data.proof), proofOf(key, nonce)) ? { ...data, proven: true } : {};
  } catch (error) {
    const cause = (error as Error).cause as { code?: string } | undefined;
    return cause?.code === "ECONNREFUSED" ? null : {};
  }
}

interface Running {
  port: number;
  version: string;
  /** Its program was replaced since it started; a server that does not say so is an old one. */
  stale: boolean;
  /** Claude is working for it. */
  busy: boolean;
  /** Our key, once the server has shown that it knows it: never given to a stranger. */
  key: string | null;
}

export async function running(paths: Paths): Promise<Running | null> {
  const key = readKey(paths);
  const answers = await Promise.all(PORTS.map((port) => health(port, key)));
  const at = answers.findIndex((a) => a?.version);
  if (at < 0) return null;
  const { version, stale, busy, proven } = answers[at]!;
  return { port: PORTS[at]!, version, stale: stale !== false || !proven, busy: busy === true, key: proven ? key : null };
}

async function ask({ port, key }: Pick<Running, "port" | "key">, name: string): Promise<Response | null> {
  const base = `http://127.0.0.1:${port}`;
  const headers = { Origin: base, ...(key && { [KEY_HEADER]: key }) };
  return fetch(`${base}/api/${name}`, { method: "POST", headers, signal: AbortSignal.timeout(8000) }).catch(() => null);
}

export async function stop(found: Pick<Running, "port" | "key">): Promise<boolean> {
  const asked = await ask(found, "quit");
  if (!asked?.ok) return false;
  for (let i = 0; i < 80; i++) {
    if ((await health(found.port, found.key ?? "")) === null) return true;
    await wait(100);
  }
  return false;
}

async function start(log: string, key: string): Promise<number | null> {
  mkdirSync(dirname(log), { recursive: true });
  for (const port of PORTS) {
    if ((await health(port, key)) !== null) continue;
    const output = openSync(log, "w");
    const child = spawn(
      process.execPath,
      [resolve(process.argv[1]!), "serve", "--port", String(port), "--auto-stop", String(IDLE_MINUTES)],
      { stdio: ["ignore", output, output], detached: true, windowsHide: true },
    );
    closeSync(output);
    child.on("error", () => undefined);
    child.unref();
    const limit = Date.now() + START_MS;
    while (Date.now() < limit && child.exitCode === null) {
      if ((await health(port, key))?.proven) return port;
      await wait(100);
    }
    return null;
  }
  return null;
}

function openBrowser(url: string): Promise<boolean> {
  const [command, ...args] =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? ["rundll32", "url.dll,FileProtocolHandler", url]
        : ["xdg-open", url];
  return new Promise((done) => {
    const child = spawn(command!, args, { stdio: "ignore", detached: true, windowsHide: true });
    child.on("error", () => done(false));
    child.on("spawn", () => {
      child.unref();
      done(true);
    });
  });
}

/** The plugin and the editor extension may have different versions: the newest one serves both. */
export function older(a: string, b: string): boolean {
  const [mainA = "", testA] = a.split("-");
  const [mainB = "", testB] = b.split("-");
  const order = mainA.localeCompare(mainB, "en", { numeric: true });
  if (order) return order < 0;
  // A beta comes before the version it prepares.
  if (!testA || !testB) return Boolean(testA) && !testB;
  return testA.localeCompare(testB, "en", { numeric: true }) < 0;
}

/** An old program gives way to this one, but never while Claude works for it: stopping would cut its answer. */
export const replaceable = (found: Pick<Running, "version" | "stale" | "busy">, version: string): boolean =>
  !found.busy && (older(found.version, version) || (found.stale && !older(version, found.version)));

export async function openPage(paths: Paths, session: string | null, browser: boolean, t: T): Promise<string> {
  const log = join(paths.data, "server.log");
  let found = await running(paths);
  if (found && replaceable(found, VERSION) && (await stop(found))) found = null;
  const key = found ? found.key : readKey(paths);
  const port = found?.port ?? (await start(log, key!));
  if (port === null) throw new Error(t(`Le serveur n'a pas démarré. Détails : ${log}`, `The server did not start. Details: ${log}`));
  const { ticket } = ((await (await ask({ port, key }, "ticket"))?.json().catch(() => null)) ?? {}) as { ticket?: string };
  const address = (more: Record<string, string>) => {
    const words = new URLSearchParams({ ...(session && { session }), ...more }).toString();
    return `http://127.0.0.1:${port}/${words && `?${words}`}`;
  };
  const [url, plain] = [address(ticket ? { ticket } : {}), address({})];
  const opened = browser && (await openBrowser(url));
  return opened ? t(`Page ouverte : ${plain}`, `Page opened: ${plain}`) : t(`Ouvre cette adresse : ${url}`, `Open this address: ${url}`);
}
