/** Files changed for one improvement: either all of them, or none. Kept in memory: it does not survive a sudden stop. */
import { rmdirSync, rmSync } from "node:fs";
import { basename, dirname, exists, list, modeOf, readStrict, writeFile } from "./files.ts";

/** A skill also has its own folder. */
function removeFile(file: string): void {
  rmSync(file, { force: true });
  if (basename(file) === "SKILL.md" && exists(dirname(file)) && !list(dirname(file)).length) rmdirSync(dirname(file));
}

export class Transaction {
  private readonly steps: (() => unknown)[] = [];

  /** Says how to take back something just done. */
  onRollback(back: () => unknown): void {
    this.steps.push(back);
  }

  write(file: string, text: string): void {
    const former = readStrict(file);
    const mode = modeOf(file);
    writeFile(file, text);
    this.onRollback(() => (former === null ? removeFile(file) : writeFile(file, former, mode)));
  }

  /** Adds a line at the end; says whether the file had to be created. */
  append(file: string, line: string): boolean {
    const text = readStrict(file);
    this.write(file, `${text ?? ""}${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`);
    return text === null;
  }

  remove(file: string): void {
    const former = readStrict(file);
    if (former === null) return;
    const mode = modeOf(file);
    // Before the removal: the file can be gone although its folder could not be removed.
    this.onRollback(() => writeFile(file, former, mode));
    removeFile(file);
  }

  /** Takes everything back, last step first. A step that fails does not stop the others; each one is only tried once. */
  async rollback(): Promise<void> {
    const failures: unknown[] = [];
    for (let back = this.steps.pop(); back; back = this.steps.pop()) {
      try {
        await back();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, failures.map(messageOf).join("; "));
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Runs `work`; if it fails, takes everything back and throws the same error.
 * If something could not be taken back, throws an AggregateError: the first error is its cause, `incomplete` starts its message.
 */
export async function allOrNothing(incomplete: string, work: (files: Transaction) => Promise<void>): Promise<void> {
  const files = new Transaction();
  try {
    await work(files);
  } catch (cause) {
    try {
      await files.rollback();
    } catch (failed) {
      const { errors, message } = failed as AggregateError;
      throw new AggregateError(errors, `${messageOf(cause)}. ${incomplete} ${message}`, { cause });
    }
    throw cause;
  }
}
