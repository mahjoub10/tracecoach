/**
 * Improvements accepted by the user: apply, check, undo.
 * The only module that writes in the Claude Code configuration. It only applies solutions made by the diagnostic, and keeps
 * a journal of each change so that it can be undone. A file is only rewritten with its former text kept in the journal.
 */
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import type { Locale } from "../shared/locale.ts";
import type { FindingKind, FixMode, Improvement, PlannedFinding } from "../shared/types.ts";
import { BUNDLE } from "./bundle.ts";
import { run } from "./claude.ts";
import {
  basename,
  dirname,
  exists,
  isInside,
  isObject,
  type Json,
  join,
  type Paths,
  parseJson,
  readStrict,
  readText,
  resolve,
  writeFile,
} from "./files.ts";
import { isWorkFolder } from "./history.ts";
import { Conflict, contains, merge, pick, unmerge } from "./patch.ts";
import { argumentsOf } from "./shell.ts";
import { allOrNothing, type Transaction } from "./transaction.ts";

export { merge, unmerge } from "./patch.ts";

/** The improvement cannot be applied or undone safely. */
export class Refused extends Error {}

export type Installable = Pick<PlannedFinding, "rule" | "action" | "kind" | "solution">;

interface Entry {
  id: string;
  rule: string;
  action: string;
  kind: FindingKind;
  mode: FixMode;
  path: string | null;
  code: string;
  date: string;
  /** Values replaced by a merge. */
  before?: Json;
  /** Whole text replaced by a rewrite. */
  former?: string;
  /** The file did not exist before an addition. */
  created?: boolean;
  /** Script copied along. */
  script?: string;
  /** Installed, and removed, with this other improvement. */
  parent?: string;
}

/** Changes with the content: only what the user has seen can be applied. */
export function solutionId({ rule, solution }: Installable): string {
  return createHash("sha256")
    .update(JSON.stringify([rule, solution!.path, solution!.code, ...(solution!.also ? [solution!.also.path, solution!.also.code] : [])]))
    .digest("hex")
    .slice(0, 16);
}

const newEntry = (finding: Installable, mode: FixMode): Entry => ({
  id: solutionId(finding),
  rule: finding.rule,
  action: finding.action,
  kind: finding.kind,
  mode,
  path: finding.solution!.path,
  code: finding.solution!.code,
  date: new Date().toISOString(),
});

const show = (data: unknown) => `${JSON.stringify(data, null, 2)}\n`;

/** What goes with an improvement, what stays, and the scripts that nothing uses any more. */
function split(entries: Entry[], id: string): { gone: Entry[]; kept: Entry[]; scripts: string[] } {
  const goes = (e: Entry) => e.id === id || e.parent === id;
  const [gone, kept] = [entries.filter(goes), entries.filter((e) => !goes(e))];
  const scripts = gone.flatMap((e) => (e.script && !kept.some((k) => k.script === e.script) ? [e.script] : []));
  return { gone, kept, scripts: [...new Set(scripts)] };
}

export class Improvements {
  private readonly paths: Paths;
  private readonly claude: string;
  private readonly journal: string;
  /** Bundled scripts, next to the program. */
  private readonly bundle: string;
  /** One change at a time. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(paths: Paths, claude: string, bundle = BUNDLE) {
    this.paths = paths;
    this.claude = claude;
    this.bundle = bundle;
    this.journal = join(paths.data, "journal.json");
  }

  private entries(l: Locale): Entry[] {
    const unreadable = l.t(`Journal illisible : ${this.journal}`, `Unreadable journal: ${this.journal}`);
    const text = this.read(this.journal, unreadable);
    if (text === null) return [];
    const data = parseJson(text);
    if (!Array.isArray(data)) throw new Refused(unreadable);
    return data;
  }

  /** Text of a file, null if it does not exist. One that cannot be read must never pass for a missing one. */
  private read(path: string, unreadable: string): string | null {
    try {
      return readStrict(path);
    } catch (error) {
      throw new Refused(unreadable, { cause: error });
    }
  }

  private unreadable(path: string, { t }: Locale): string {
    return t(`${basename(path)} est illisible : rien n'a été modifié`, `${basename(path)} is unreadable: nothing was changed`);
  }

  private text(path: string, l: Locale): string | null {
    return this.read(path, this.unreadable(path, l));
  }

  private settings(path: string, l: Locale): Json {
    const text = this.text(path, l);
    if (text === null) return {};
    const data = parseJson(text);
    if (!isObject(data)) throw new Refused(this.unreadable(path, l));
    return data;
  }

  /** Follows links, so that a link inside the home folder cannot lead elsewhere. */
  private target(path: string, l: Locale): string {
    const wanted = resolve(this.paths.full(path));
    let known = wanted;
    while (!exists(known) && dirname(known) !== known) known = dirname(known);
    const real = join(realpathSync(known), wanted.slice(known.length));
    const allowed = [this.paths.home, this.paths.claude].filter(exists).map((f) => realpathSync(f));
    if (!allowed.some((folder) => isInside(real, folder)) && !isWorkFolder(real, this.paths))
      throw new Refused(l.t("Ce fichier est hors de tes dossiers de travail", "This file is outside your work folders"));
    return real;
  }

  private async mcp(args: string[], l: Locale): Promise<void> {
    const done = await run(this.claude, ["mcp", ...args], this.paths.home, 30);
    if (!done) throw new Refused(l.t("La commande claude mcp n'a pas répondu", "The claude mcp command did not answer"));
    if (done.code)
      throw new Refused(
        (done.err || done.out).trim().slice(0, 300) || l.t("La commande claude mcp a échoué", "The claude mcp command failed"),
      );
  }

  private addServer(entry: Entry, l: Locale): Promise<void> {
    return this.mcp(argumentsOf(entry.code).slice(2), l);
  }

  private removeServer(entry: Entry, l: Locale): Promise<void> {
    return this.mcp(["remove", this.server(entry), "--scope", "user"], l);
  }

  /** All or nothing: what the journal does not know could not be undone. */
  private change(l: Locale, work: (files: Transaction) => Promise<void>): Promise<void> {
    return allOrNothing(l.t("Tout n'a pas pu être remis en place :", "Not everything could be put back:"), work);
  }

  private alone<V>(work: () => Promise<V>): Promise<V> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Applies the finding the user has seen: its identifier no longer matches if the proposal has changed. */
  async accept(findings: PlannedFinding[], id: unknown, l: Locale): Promise<Improvement> {
    const finding = this.pending(findings, l).find((f) => f.id !== null && f.id === id);
    if (!finding)
      throw new Refused(
        l.t(
          "Cette proposition a changé : relis la nouvelle version avant de l'accepter",
          "This proposal has changed: read the new version before accepting it",
        ),
      );
    return this.apply(finding, l);
  }

  apply(finding: Installable, l: Locale): Promise<Improvement> {
    return this.alone(() => this.install(finding, l));
  }

  private async install(finding: Installable, l: Locale): Promise<Improvement> {
    const { t } = l;
    const { solution } = finding;
    if (!solution?.mode)
      throw new Refused(t("Cette action est une habitude : elle ne s'installe pas", "This action is a habit: it cannot be installed"));
    const entries = this.entries(l);
    if (entries.some((e) => this.same(e, finding) && this.status(e, l) !== "missing"))
      throw new Refused(t("Cette amélioration est déjà en place", "This improvement is already in place"));
    const { also } = solution;
    const memory = also ? this.target(also.path, l) : ""; // checked before anything is written
    const entry = newEntry(finding, solution.mode);
    const added = [entry];
    await this.change(l, async (files) => {
      await this.write(entry, solution.script, files, l);
      if (also && !(this.text(memory, l) ?? "").split("\n").includes(also.code)) {
        const line = newEntry({ ...also, kind: "memory", solution: { ...also, label: "", mode: "append" } }, "append");
        added.push({ ...line, date: entry.date, created: files.append(memory, also.code), parent: entry.id });
      }
      const replaced = (e: Entry) => added.some((a) => a.rule === e.rule && a.path === e.path);
      files.write(this.journal, show([...entries.filter((e) => !replaced(e)), ...added]));
    });
    return this.view(entry, l);
  }

  /** Does what the entry says, and completes it with what undoing it will need. */
  private async write(entry: Entry, script: string | undefined, files: Transaction, l: Locale): Promise<void> {
    const { mode, code, path } = entry;
    const { t } = l;
    if (mode === "mcp") {
      await this.addServer(entry, l);
      files.onRollback(() => this.removeServer(entry, l));
      return;
    }
    const target = this.target(path!, l);
    switch (mode) {
      case "create":
        if (exists(target))
          throw new Refused(t(`${path} existe déjà : il n'a pas été modifié`, `${path} already exists: it was not changed`));
        files.write(target, code);
        break;
      case "rewrite": {
        const former = this.text(target, l);
        if (former === null) throw new Refused(t(`${path} est introuvable`, `${path} was not found`));
        entry.former = former;
        files.write(target, code);
        break;
      }
      case "merge": {
        const [current, patch] = [this.settings(target, l), JSON.parse(code) as Json];
        entry.before = pick(current, patch);
        if (script) {
          entry.script = script;
          this.copyScript(script, files, l);
        }
        files.write(target, show(merge(current, patch)));
        break;
      }
      case "append":
        entry.created = files.append(target, code);
    }
  }

  /** Copies a bundled script next to the data of the tool, where an update of the plugin does not move it. */
  private copyScript(script: string, files: Transaction, l: Locale): void {
    const text = readText(join(this.bundle, script));
    if (!text) throw new Refused(l.t("Le script à installer est introuvable", "The script to install was not found"));
    files.write(join(this.paths.data, script), text);
  }

  private same(entry: Entry, { rule, solution }: Installable): boolean {
    return entry.rule === rule && entry.path === (solution?.path ?? null);
  }

  /** State of an entry on the disk. Refused if it cannot be known. */
  private check(entry: Pick<Entry, "mode" | "path" | "code" | "former">, l: Locale): Improvement["status"] {
    if (entry.mode === "mcp") return this.server(entry) in (this.settings(this.paths.state, l).mcpServers ?? {}) ? "active" : "missing";
    const target = this.target(entry.path!, l);
    if (entry.mode === "merge") return contains(this.settings(target, l), JSON.parse(entry.code)) ? "active" : "missing";
    const text = this.text(target, l);
    if (text === null || text === entry.former) return "missing";
    if (entry.mode === "append") return text.split("\n").includes(entry.code) ? "active" : "missing";
    return text === entry.code ? "active" : "edited";
  }

  /** The same to show it: what cannot be read is said to be missing. */
  status(entry: Pick<Entry, "mode" | "path" | "code" | "former">, l: Locale): Improvement["status"] {
    try {
      return this.check(entry, l);
    } catch (error) {
      if (error instanceof Refused) return "missing";
      throw error;
    }
  }

  /** claude mcp add NAME … */
  private server(entry: Pick<Entry, "code">): string {
    return argumentsOf(entry.code)[3]!;
  }

  undo(id: string, l: Locale): Promise<void> {
    return this.alone(() => this.uninstall(id, l));
  }

  private async uninstall(id: string, l: Locale): Promise<void> {
    const { t } = l;
    const { gone, kept, scripts } = split(this.entries(l), id);
    const entry = gone.find((e) => e.id === id);
    if (!entry) throw new Refused(t("Amélioration inconnue", "Unknown improvement"));
    // Everything is checked before the first change.
    const states = new Map(gone.map((e) => [e, this.check(e, l)]));
    if (states.get(entry) === "edited")
      throw new Refused(
        t(
          `Tu as modifié ${entry.path} depuis : corrige-le toi-même si tu n'en veux plus`,
          `You have changed ${entry.path} since: change it yourself if you no longer want it`,
        ),
      );
    const active = gone.filter((e) => states.get(e) === "active");
    await this.change(l, async (files) => {
      for (const e of gone) {
        if (e.mode === "merge") this.unmerge(e, files, l);
        else if (e.mode !== "mcp" && active.includes(e)) this.restore(e, files, l);
      }
      for (const script of scripts) files.remove(join(this.paths.data, script));
      // After the files: a command is the hardest step to take back.
      for (const e of active.filter((e) => e.mode === "mcp")) {
        await this.removeServer(e, l);
        files.onRollback(() => this.addServer(e, l));
      }
      files.write(this.journal, show(kept));
    });
  }

  private unmerge({ path, code, before }: Entry, files: Transaction, l: Locale): void {
    const target = this.target(path!, l);
    if (!exists(target)) return;
    try {
      files.write(target, show(unmerge(this.settings(target, l), JSON.parse(code), before ?? {})));
    } catch (error) {
      if (!(error instanceof Conflict)) throw error;
      throw new Refused(
        l.t(
          `Tu as modifié « ${error.key} » dans ${path} depuis : corrige-le toi-même si tu n'en veux plus`,
          `You have changed "${error.key}" in ${path} since: change it yourself if you no longer want it`,
        ),
      );
    }
  }

  /** Puts back a file created, rewritten or completed by an entry. */
  private restore({ mode, path, code, former, created }: Entry, files: Transaction, l: Locale): void {
    const target = this.target(path!, l);
    if (mode === "create") files.remove(target);
    else if (mode === "rewrite") files.write(target, former!);
    else {
      const lines = this.text(target, l)!.split("\n");
      lines.splice(lines.indexOf(code), 1);
      const left = lines.join("\n");
      if (left.trim() || !created) files.write(target, left);
      else files.remove(target);
    }
  }

  private view(e: Entry, l: Locale): Improvement {
    const agent = e.kind === "subagent" ? (/^name: (\S+)/m.exec(e.code)?.[1] ?? null) : null;
    return { id: e.id, action: e.action, kind: e.kind, path: e.path, date: e.date, status: this.status(e, l), agent };
  }

  list(l: Locale): Improvement[] {
    return this.entries(l).map((e) => this.view(e, l));
  }

  /** Findings still to deal with, with the identifier that allows accepting them. */
  pending(findings: PlannedFinding[], l: Locale): PlannedFinding[] {
    const active = this.entries(l).filter((e) => this.status(e, l) !== "missing");
    return findings
      .filter((f) => !f.solution || !active.some((e) => this.same(e, f)))
      .map((f) => ({ ...f, id: f.solution?.mode ? solutionId(f) : null }));
  }

  /** After an update of the plugin, keeps the installed scripts up to date. */
  refresh(l: Locale): void {
    for (const { script } of this.entries(l)) {
      const [fresh, copy] = script ? [readText(join(this.bundle, script)), join(this.paths.data, script)] : [null, ""];
      if (fresh && readText(copy) !== fresh) writeFile(copy, fresh);
    }
  }
}
