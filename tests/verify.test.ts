import { expect, test } from "vitest";
import { parseRow } from "../src/engine/transcripts";
import { checksOf, works } from "../src/engine/verify";
import { bash, events, type Loose } from "./helpers";

const kinds = (command: string, scripts = {}) => checksOf(bash(command, { seconds: 1 }), scripts).map((c) => c.kind);
const proof = (command: string, more = {}) => checksOf(bash(command, { seconds: 1, ...more }))[0]?.proof;

test.each([
  ["npm test", "test"],
  ["cd web && CI=1 npm run test:unit", "test"],
  ["npm --prefix web run build", "build"],
  ["pnpm lint", "lint"],
  ["npx --yes vitest run a.test.ts", "test"],
  ["timeout 60 uv run pytest -q", "test"],
  ["python3 -m pytest", "test"],
  ["python manage.py test", "test"],
  ["npx tsc --noEmit", "types"],
  ["npx @biomejs/biome check .", "lint"],
  ["npx biome check .", "lint"],
  ["ruff check .", "lint"],
  ["./gradlew :app:test", "test"],
  ["./mvnw -q verify", "all"],
  ["cargo clippy", "lint"],
  ["go vet ./...", "lint"],
  ["make check", "all"],
  ["docker compose exec -T app pytest -q", "test"],
  ["bash scripts/run-tests.sh", "test"],
  ["./scripts/check.sh", "all"],
  ["node --test", "test"],
  ["if npm test; then echo ok; fi", "test"],
  // Not a check, although the word is there.
  ["echo test", null],
  ['echo "npm test"', null],
  ["grep -r test src", null],
  ["cat test.py", null],
  ["ls build", null],
  ["mkdir -p build/test", null],
  ["git commit -m 'npm test'", null],
  ["git checkout test", null],
  ["npm install vitest", null],
  ["npx playwright install", null],
  ["pytest --version", null],
  ["ruff format .", null],
  ["test -f a.ts", null],
])("%s: %s", (command, kind) => expect(kinds(command)).toEqual(kind ? [kind] : []));

test("follows the scripts of the project", () => {
  const scripts = {
    test: 'echo "Error: no test specified"',
    quality: "biome check . && tsc",
    all: "npm run quality",
    loop: "npm run loop",
  };
  expect(kinds("npm test", scripts)).toEqual([]);
  expect(kinds("npm run quality", scripts)).toEqual(["all"]);
  expect(kinds("npm run all", scripts)).toEqual(["all"]);
  expect(kinds("npm run loop", scripts)).toEqual([]);
  expect(kinds("npm run toString", scripts)).toEqual([]);
});

test("trusts the result only when it speaks for the check", () => {
  expect(proof("npm test")).toBe("passed");
  expect(proof("npm test", { error: true })).toBe("failed");
  expect(proof("npm test 2>&1 && git status")).toBe("passed");
  expect(proof("set -o pipefail; npm test | tail -5")).toBe("passed");
  for (const command of ["npm test 2>&1 | tail -5", "npm test || true", "npm test; echo done", "npm test &", "true || npm test"])
    expect(proof(command), command).toBe("unknown");
  expect(proof("npm test", { seconds: null })).toBe("unknown");
  expect(proof("npm test", { error: true, unsettled: true })).toBe("unknown");
});

test("tells a failure from a command refused, stopped or sent to the background", () => {
  const end = (content: string, is_error: boolean, toolUseResult: unknown = null) =>
    parseRow({ type: "user", toolUseResult, message: { content: [{ type: "tool_result", tool_use_id: "a", is_error, content }] } })[0];
  expect(end("Exit code 1\nfailed", true)).not.toHaveProperty("unsettled");
  expect(end("ok", false, { interrupted: false })).not.toHaveProperty("unsettled");
  expect(end("The user doesn't want to proceed", true)).toMatchObject({ error: true, unsettled: true });
  expect(end("", false, { interrupted: true })).toMatchObject({ unsettled: true });
  expect(end("Command running in background with ID: x", false)).toMatchObject({ unsettled: true });
  expect(end("", false, { backgroundTaskId: "x" })).toMatchObject({ unsettled: true });
});

/** A conversation written as "edit a", "ok npm test", "ko npm test", "run npm test" (no result yet). */
function work(...steps: string[]) {
  return works(
    events(
      { kind: "prompt", detail: "go" },
      ...steps.flatMap((step, i): Loose[] => {
        const [how, ...rest] = step.split(" ");
        const agent = how === "sub" ? "x" : "main";
        const [name, detail] = how === "edit" ? ["Edit", `/${rest[0]}.ts`] : ["Bash", rest.join(" ")];
        const start: Loose = { kind: "tool_start", id: `${i}`, name, detail, agent };
        return how === "run" ? [start] : [start, { kind: "tool_end", id: `${i}`, error: how === "ko", size: 1, agent }];
      }),
    ),
    {},
  )[0];
}

test("judges what comes after the last change", () => {
  expect(work("ok npm test")).toBeUndefined(); // nothing changed
  expect(work("ok npm test", "edit a", "edit b")).toEqual({ files: 2, proof: "none" });
  expect(work("edit a", "ok echo test")).toMatchObject({ proof: "none" });
  expect(work("ko npm test", "edit a", "ok npm test")).toMatchObject({ proof: "passed" }); // test first
  expect(work("edit a", "ko npm test", "edit a", "ok npm test")).toMatchObject({ proof: "passed" });
  expect(work("edit a", "edit b", "edit c", "ok npm test", "edit a")).toEqual({ files: 1, proof: "none" });
  expect(work("edit a", "ko npm test")).toMatchObject({ proof: "failed" });
  expect(work("edit a", "ko npm test", "ok npm run lint")).toMatchObject({ proof: "failed" });
  expect(work("edit a", "ko npm test", "ok npm run check")).toMatchObject({ proof: "passed" });
  expect(work("edit a", "run npm test")).toMatchObject({ proof: "unknown" });
  expect(work("edit a", "sub npm test")).toMatchObject({ proof: "passed" }); // by a sub-agent
});

test("waits for the end of the work", () => {
  const ts = "2026-01-01T12:00:00Z";
  const all: Loose[] = [
    { kind: "prompt", detail: "go", ts },
    { kind: "tool_start", id: "1", name: "Edit", detail: "/a.ts", ts },
  ];
  const after = (minutes: number) => Date.parse(ts) + minutes * 60_000;
  expect(works(events(...all), {}, after(1))).toEqual([]);
  expect(works(events(...all), {}, after(60))).toHaveLength(1);
  expect(works(events(...all, { kind: "turn_end", ts }), {}, after(1))).toHaveLength(1);
});
