import { expect, test } from "vitest";
import type { Json } from "../src/engine/files";
import { Conflict, merge, pick, unmerge } from "../src/engine/patch";

const VALUES = [undefined, null, false, 0, "", "text", {}, { other: 1 }, { a: 1 }, { a: null }, { a: {} }, [], ["x"], ["y", "x"]];
const PATCHES = [null, true, "text", { a: 1 }, { a: { b: ["x"] } }, { a: ["x"] }, ["x"], ["x", "z"]];
const cases = VALUES.flatMap((value) =>
  PATCHES.map((patch): [Json, Json] => [value === undefined ? { kept: 1 } : { kept: 1, key: value }, { key: patch }]),
);

test.each(cases)("%j comes back after %j", (initial, patch) => {
  expect(unmerge(merge(initial, patch), patch, pick(initial, patch))).toEqual(initial);
});

test("keeps what the user added to a value of another type, and says so", () => {
  const [initial, patch] = [{ line: null }, { line: { type: "command" } }];
  const before = pick(initial, patch);
  expect(() => unmerge({ line: { type: "command", color: "red" } }, patch, before)).toThrow(Conflict);
  // Nothing of ours is left there: nothing to take back.
  for (const line of [{ color: "red" }, {}, "mine", null]) expect(unmerge({ line }, patch, before)).toEqual({ line });
  expect(unmerge({}, patch, before)).toEqual({});
});
