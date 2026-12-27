import { expect, test } from "vitest";
import { Latest } from "../web/src/logic/latest";

test("ignores an answer older than the one shown", async () => {
  const [answers, shown] = [new Latest(), [] as string[]];
  const [old, recent] = [Promise.withResolvers<string>(), Promise.withResolvers<string>()];
  const both = [old, recent].map(({ promise }) => answers.take(promise, (v) => shown.push(v)));
  recent.resolve("recent");
  await both[1];
  old.resolve("old");
  await both[0];
  expect(shown).toEqual(["recent"]);
});

test("ignores a list asked before a change, not the next one", async () => {
  const answers = new Latest();
  let lang = "fr";
  const show = (value: string) => {
    lang = value;
  };
  const before = Promise.withResolvers<string>();
  const late = answers.take(before.promise, show);
  answers.outdate();
  lang = "en"; // saved
  before.resolve("fr");
  await late;
  expect(lang).toBe("en");
  await answers.take(Promise.resolve("de"), show);
  expect(lang).toBe("de");
});

test("a request that failed does not stop the next one", async () => {
  const [answers, shown] = [new Latest(), [] as string[]];
  await expect(answers.take(Promise.reject(Error("stopped")), () => undefined)).rejects.toThrow("stopped");
  await answers.take(Promise.resolve("back"), (v) => shown.push(v));
  expect(shown).toEqual(["back"]);
});
