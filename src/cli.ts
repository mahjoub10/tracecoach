#!/usr/bin/env node
/** Command line, used by the `coach` plugin and from a terminal. */
import { parseArgs } from "node:util";
import { type Commands, type Context, commands, remind } from "./commands/index.ts";
import { findClaude } from "./engine/claude.ts";
import { Paths } from "./engine/files.ts";
import { Refused } from "./engine/improvements.ts";
import { sessionKey } from "./engine/sessions.ts";
import { readSettings } from "./engine/settings.ts";
import { PERIODS } from "./engine/usage.ts";
import { openPage, running, stop } from "./server/launcher.ts";
import { serve } from "./server/serve.ts";
import { VERSION } from "./server/version.ts";
import { isLang, locale } from "./shared/locale.ts";

const HELP = `tracecoach ${VERSION}: see, understand and improve how you use Claude Code

  open [--no-browser]      open the web page (default)
  close                    stop the server
  review                   your level, limits and one piece of advice
  limits [PERIOD]          where your usage went: ${PERIODS.join(", ")}
  replay [N]               the last message, step by step (2 = the one before)
  find WORDS               search your past conversations
  challenge [NAME]         choose or follow a challenge
  fix                      improvements you can install
  accept ID, undo ID       install or remove one
  remember SCOPE TEXT      suggest a line of memory: project or global
  forget ID                drop this suggestion
  settings [NAME VALUE]    lang fr|en, budget USD, content on|off
  serve [--port N]         run the server here

  --session ID             conversation to look at
  --folder PATH            project to remember something for (default: here)
  --lang fr|en             language of this answer
`;

const NODE = 22;
if (Number.parseInt(process.versions.node, 10) < NODE) {
  // The reminder runs after each answer: it stays silent.
  if (process.argv[2] === "reminder") process.exit(0);
  console.error(
    `TraceCoach needs Node ${NODE} or later. This one is ${process.version}: ${process.execPath}\nTraceCoach demande Node ${NODE} ou plus récent : https://nodejs.org`,
  );
  process.exit(1);
}

const {
  values: options,
  positionals: [command = "open", ...words],
} = parseArgs({
  allowPositionals: true,
  options: {
    session: { type: "string", default: "" },
    lang: { type: "string" },
    folder: { type: "string", default: process.cwd() },
    port: { type: "string", default: "8777" },
    "auto-stop": { type: "string", default: "0" },
    "no-browser": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
    version: { type: "boolean", short: "v", default: false },
  },
});

const paths = new Paths();
const l = locale(isLang(options.lang) ? options.lang : readSettings(paths).lang);
const { t } = l;
const context: Context = { paths, l, claude: findClaude(), session: options.session, words, folder: options.folder };

/** Their text goes to Claude, which must know the language to answer in. */
const { status, ...texts } = commands(context);
const forClaude: Commands = {
  ...texts,
  open: () => openPage(paths, sessionKey(paths.projects, options.session), !options["no-browser"], t),
  close: async () => {
    const found = await running(paths);
    return found && (await stop(found)) ? t("Serveur arrêté.", "Server stopped.") : t("Aucun serveur à arrêter.", "No server to stop.");
  },
};
const others: Commands = {
  status: status!,
  reminder: () => remind(context),
  serve: async () => {
    const { port, ticket, close } = await serve(paths, { port: Number(options.port), autoStop: Number(options["auto-stop"]) });
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void close());
    return t(`Ouvre : http://127.0.0.1:${port}/?ticket=${ticket()}`, `Open: http://127.0.0.1:${port}/?ticket=${ticket()}`);
  },
};

const work = Object.hasOwn(forClaude, command) ? forClaude[command] : Object.hasOwn(others, command) ? others[command] : undefined;
if (options.version) console.log(VERSION);
else if (options.help || !work) {
  console.log(HELP);
  if (!options.help) process.exitCode = 2;
} else {
  try {
    const text = await work();
    if (text) console.log(text);
  } catch (error) {
    const { message } = error as Error;
    console.log(error instanceof Refused ? t(`Refusé : ${message}`, `Refused: ${message}`) : message);
    process.exitCode = 1;
  }
  const lang = options.lang ? l.lang : readSettings(paths).lang; // may just have been changed
  if (options.session && work === forClaude[command])
    console.log(`\n(Answer the user in ${lang === "fr" ? "French, with « tu »" : "English"}.)`);
}
