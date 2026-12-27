/** What the routes share: the engine opened on the user's folders, and the checks made on what the page asks. */
import { setTimeout as wait } from "node:timers/promises";
import { AccountReader } from "../engine/account.ts";
import { isFolder, type Paths, resolve } from "../engine/files.ts";
import { entries, groupOf, isWorkFolder } from "../engine/history.ts";
import { Improvements } from "../engine/improvements.ts";
import { recordAccount } from "../engine/limits.ts";
import { noteFindings } from "../engine/remember.ts";
import { fullReport, report } from "../engine/report.ts";
import { sessionPaths } from "../engine/sessions.ts";
import { readSettings } from "../engine/settings.ts";
import type { Group } from "../engine/stats.ts";
import { locale } from "../shared/locale.ts";
import type { Account, Report } from "../shared/types.ts";
import { HttpError } from "./http.ts";
import { type Job, type Run, Runner } from "./runner.ts";

/** Time given to Claude to create its session. */
const START_MS = 30_000;
const START_POLL_MS = 200;

/** Identifier of the run started from here, taken from the key of its conversation. */
export const runIdOf = (key: unknown): string => String(key).split("/").at(-1)!;

export class Services {
  readonly paths: Paths;
  readonly claude: string;
  readonly runner: Runner;
  readonly improvements: Improvements;
  private readonly accounts: AccountReader;

  constructor(paths: Paths, claude: string) {
    this.paths = paths;
    this.claude = claude;
    this.runner = new Runner(claude);
    this.improvements = new Improvements(paths, claude);
    this.accounts = new AccountReader(claude, paths.home, (account) => recordAccount(paths, account));
  }

  get settings() {
    return readSettings(this.paths);
  }

  get l() {
    return locale(this.settings.lang);
  }

  account(): Promise<Account | null> {
    return this.accounts.get(this.l);
  }

  async groups(): Promise<Group[]> {
    return (await entries(this.paths)).map((e) => e.group);
  }

  /** Reads the conversations and asks for the account ahead of the first page. */
  async warm(): Promise<void> {
    await Promise.all([entries(this.paths), this.account()]);
  }

  /** Conversation started from here; undefined when it comes from the terminal. */
  runOf(key: string): Run | undefined {
    return this.runner.runs.get(runIdOf(key));
  }

  /** File of a conversation; the page only gives its key. */
  pathOf(key: unknown): string {
    const path = typeof key === "string" ? sessionPaths(this.paths.projects).get(key) : undefined;
    if (!path) throw this.unknownConversation();
    return path;
  }

  unknownConversation(): HttpError {
    return new HttpError(404, this.l.t("Conversation inconnue", "Unknown conversation"));
  }

  /** Claude only starts in an existing folder, where the user already works. */
  allowedFolder(folder: unknown): string {
    const path = typeof folder === "string" && folder ? resolve(this.paths.full(folder)) : "";
    if (!path || !isFolder(path) || !isWorkFolder(path, this.paths))
      throw new HttpError(
        422,
        this.l.t("Dossier introuvable, ou hors de tes dossiers de travail", "Folder not found, or outside your work folders"),
      );
    return path;
  }

  /** Report on this conversation, or on all of them (this one stays first: its folder is the reference). */
  async report(key: string | null, everything: boolean): Promise<Report> {
    const l = this.l;
    const data = everything
      ? fullReport(await entries(this.paths), this.paths, l, key)
      : report([groupOf(this.pathOf(key), this.paths)], this.paths, l);
    const notes = everything ? noteFindings(this.paths, l) : [];
    return { ...data, findings: this.improvements.pending([...notes, ...data.findings], l) };
  }

  /** Starts Claude and waits for its session to exist, so that it can be followed. */
  async launch(job: Job): Promise<{ session: string }> {
    const run = await this.runner.start(job, this.l.t);
    const limit = Date.now() + START_MS;
    while (Date.now() < limit) {
      const key = [...sessionPaths(this.paths.projects).keys()].find((k) => k.endsWith(`/${run.id}`));
      if (key) return { session: key };
      if (!run.state.running) break;
      await wait(START_POLL_MS);
    }
    await this.runner.stop(run.id);
    throw new HttpError(502, run.state.error || this.l.t("Claude n'a pas créé de conversation", "Claude did not create a conversation"));
  }
}
