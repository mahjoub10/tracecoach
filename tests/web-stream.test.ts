import { afterEach, expect, test, vi } from "vitest";
import { follow, readEvents } from "../web/src/stream";

const bytes = new TextEncoder().encode('event: reset\ndata: {}\n\n: ping\n\nevent: batch\ndata: [{"text":"é\\n\\n"}]\n\n');
const body = (size: number) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test.each([1, 2, 7, 1000])("reads the events, cut every %i bytes", async (size) => {
  const seen: unknown[] = [];
  await readEvents(body(size), (name, data) => seen.push([name, data]));
  expect(seen).toEqual([
    ["reset", {}],
    ["batch", [{ text: "é\n\n" }]],
  ]);
});

test("connects again after a cut, not after a refusal, and never puts the key in the address", async () => {
  vi.useFakeTimers();
  const answers = [new Response(body(50)), new Response("", { status: 401 })];
  const fetch = vi.fn(async (_url: string, _options: RequestInit) => answers.shift()!);
  vi.stubGlobal("fetch", fetch);
  const lost = vi.fn();
  const stop = follow("/api/stream?session=a", () => undefined, lost);
  await vi.advanceTimersByTimeAsync(3100);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(lost).toHaveBeenCalledTimes(2);
  for (const [url, options] of fetch.mock.calls) {
    expect(url).toBe("/api/stream?session=a");
    expect(options.headers).toHaveProperty("X-TraceCoach-Key");
  }
  stop();
});
