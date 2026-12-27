import { expect, test } from "vitest";
import { excerpt, linesOf } from "../web/src/logic/excerpt";

test("shows the start of a long text, and says when it is all there", () => {
  expect(excerpt("a\nb\n", 3, 100)).toEqual({ text: "a\nb", whole: true });
  expect(excerpt("a\nb\nc\nd", 3, 100)).toEqual({ text: "a\nb\nc", whole: false });
  expect(excerpt("x".repeat(50), 3, 10)).toEqual({ text: "x".repeat(10), whole: false });
  expect(excerpt("", 3, 10)).toEqual({ text: "", whole: true });
  expect(["", "a", "a\n", "a\nb"].map(linesOf)).toEqual([0, 1, 1, 2]);
});
