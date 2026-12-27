import { expect, test } from "vitest";
import { older, replaceable } from "../src/server/launcher";
import { frame, pageUrl, webLink } from "../vscode/src/page";

test("finds the address given by the program, in both languages", () => {
  expect(pageUrl("Ouvre cette adresse : http://127.0.0.1:8777/\n")).toBe("http://127.0.0.1:8777/");
  expect(pageUrl("Open this address: http://127.0.0.1:8778/?session=a%2Fb")).toBe("http://127.0.0.1:8778/?session=a%2Fb");
  expect(pageUrl("The server did not start")).toBeNull();
});

test("opens web addresses only", () => {
  expect(webLink({ type: "open", url: "https://example.com" })).toBe("https://example.com");
  for (const message of [
    null,
    "x",
    { type: "open", url: "file:///etc/hosts" },
    { type: "open", url: "command:x" },
    { type: "other", url: "https://a.b" },
  ])
    expect(webLink(message)).toBeNull();
});

test("the tab can only hold our server", () => {
  const html = frame('http://127.0.0.1:8777/?a=1&b="2');
  expect(html).toContain("frame-src http://127.0.0.1:8777;");
  expect(html).toContain('src="http://127.0.0.1:8777/?a=1&amp;b=&quot;2"');
});

test("only an older server is replaced", () => {
  expect(older("2.9.0", "2.10.0")).toBe(true);
  expect(older("2.0.0", "2.0.0")).toBe(false);
  expect(older("3.0.0", "2.10.0")).toBe(false);
  const inOrder = ["1.0.0-beta.2", "1.0.0-beta.10", "1.0.0", "1.0.1-beta.1"];
  for (const [i, a] of inOrder.entries()) expect(inOrder.map((b) => older(a, b))).toEqual(inOrder.map((_, j) => i < j));
});

test("a server left from before an update is replaced, unless Claude works for it or it is newer", () => {
  const server = { version: "2.0.0", stale: false, busy: false };
  expect(replaceable(server, "2.0.0")).toBe(false);
  expect(replaceable(server, "2.1.0")).toBe(true);
  expect(replaceable({ ...server, stale: true }, "2.0.0")).toBe(true);
  expect(replaceable({ ...server, stale: true, busy: true }, "2.1.0")).toBe(false);
  expect(replaceable({ ...server, stale: true }, "1.9.0")).toBe(false);
});
