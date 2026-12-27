import { chmodSync, existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import * as io from "../src/engine/files";
import { allOrNothing, Transaction } from "../src/engine/transaction";
import { home, write } from "./helpers";

const unix = process.platform !== "win32";
const mode = (path: string) => statSync(path).mode & 0o777;
afterEach(() => void vi.restoreAllMocks());

test("takes everything back, last step first, even when a step fails", async () => {
  const files = new Transaction();
  const calls: number[] = [];
  files.onRollback(() => calls.push(1));
  files.onRollback(() => {
    calls.push(2);
    throw Error("at once");
  });
  files.onRollback(async () => {
    calls.push(3);
    throw Error("later");
  });
  await expect(files.rollback()).rejects.toMatchObject({ errors: [Error("later"), Error("at once")] });
  expect(calls).toEqual([3, 2, 1]);
  await files.rollback(); // nothing is played twice
  expect(calls).toEqual([3, 2, 1]);
});

test("gives the first error, with what could not be taken back", async () => {
  const cause = Error("first");
  const failing = (back: () => unknown) =>
    allOrNothing("Left:", async (files) => {
      files.onRollback(back);
      throw cause;
    });
  await expect(failing(() => undefined)).rejects.toBe(cause);
  const failure = Error("stuck");
  await expect(
    failing(() => {
      throw failure;
    }),
  ).rejects.toMatchObject({ message: "first. Left: stuck", cause, errors: [failure] });
});

test("puts back contents and permissions", async () => {
  const folder = home().home;
  const [changed, removed] = [write(join(folder, "a.md"), "a"), write(join(folder, "skill/SKILL.md"), "b")];
  for (const file of [changed, removed]) chmodSync(file, 0o640);
  const files = new Transaction();
  files.write(changed, "new");
  files.write(join(folder, "c.md"), "c");
  files.remove(removed);
  expect(existsSync(join(folder, "skill"))).toBe(false);
  await files.rollback();
  expect([readFileSync(changed, "utf8"), readFileSync(removed, "utf8")]).toEqual(["a", "b"]);
  expect(existsSync(join(folder, "c.md"))).toBe(false);
  if (unix) expect([mode(changed), mode(removed)]).toEqual([0o640, 0o640]);
});

test.skipIf(!unix || process.getuid?.() === 0)("never takes an unreadable file for a missing one", () => {
  const file = write(join(home().home, "CLAUDE.md"), "important");
  chmodSync(file, 0o000);
  const spy = vi.spyOn(io, "writeFile");
  const files = new Transaction();
  expect(() => files.append(file, "line")).toThrow("EACCES");
  expect(() => files.write(file, "text")).toThrow("EACCES");
  expect(() => files.remove(file)).toThrow("EACCES");
  expect(spy).not.toHaveBeenCalled();
  chmodSync(file, 0o600);
  expect(readFileSync(file, "utf8")).toBe("important");
});
