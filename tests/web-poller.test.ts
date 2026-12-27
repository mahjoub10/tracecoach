import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Poller, waitAfter } from "../web/src/logic/poller";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);

test("asks every five seconds, and hardly ever while the page is hidden", async () => {
  const ask = vi.fn(async () => undefined);
  const poller = new Poller(ask);
  poller.start(true);
  await seconds(11);
  expect(ask).toHaveBeenCalledTimes(3);
  poller.show(false);
  await seconds(599);
  expect(ask).toHaveBeenCalledTimes(3);
  await seconds(1); // the server stops after half an hour without any request
  expect(ask).toHaveBeenCalledTimes(4);
  poller.show(true); // at once
  expect(ask).toHaveBeenCalledTimes(5);
  await seconds(5);
  expect(ask).toHaveBeenCalledTimes(6);
  poller.stop();
  await seconds(900);
  expect(ask).toHaveBeenCalledTimes(6);
});

test("never sends a second request before the end of the first", async () => {
  let [current, most, count] = [0, 0, 0];
  const poller = new Poller(async () => {
    count++;
    most = Math.max(most, ++current);
    await new Promise((done) => setTimeout(done, 12_000));
    current--;
  });
  poller.start(true);
  await seconds(1);
  poller.now(); // a conversation was just started: the list being read may not hold it
  poller.now();
  await seconds(11);
  expect(count).toBe(2);
  await seconds(60);
  expect(most).toBe(1);
  poller.stop();
});

test("waits longer after each failure, then starts again as before", async () => {
  expect([0, 1, 2, 3, 4, 5, 20].map(waitAfter)).toEqual([5000, 5000, 10_000, 20_000, 40_000, 60_000, 60_000]);
  let down = true;
  const ask = vi.fn(async () => {
    if (down) throw new Error("stopped");
  });
  const poller = new Poller(ask);
  poller.start(true);
  await seconds(36);
  expect(ask).toHaveBeenCalledTimes(4); // 0, 5, 15, 35
  down = false;
  poller.now(); // "Try again"
  await seconds(10);
  expect(ask).toHaveBeenCalledTimes(7);
  poller.stop();
});

test("a page opened hidden asks once, for its first content", async () => {
  const ask = vi.fn(async () => undefined);
  const poller = new Poller(ask);
  poller.start(false);
  await seconds(60);
  expect(ask).toHaveBeenCalledTimes(1);
  poller.stop();
});
