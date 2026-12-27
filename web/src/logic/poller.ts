/** Asks the same thing again and again, without insisting: one request at a time, hardly any while the page is hidden, fewer after failures. */
const EVERY_MS = 5000;
const SLOWEST_MS = 60_000;
/** Hidden page: only tells the server that someone may come back. It stops by itself after half an hour of silence. */
const HIDDEN_MS = 10 * 60_000;

/** Time to wait after this many failures in a row. */
export const waitAfter = (failures: number): number => Math.min(SLOWEST_MS, EVERY_MS * 2 ** Math.max(0, failures - 1));

export class Poller {
  private readonly ask: () => Promise<void>;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private pending = false;
  /** Something changed since the pending request was sent. */
  private again = false;
  private running = false;
  private visible = true;

  /** `ask` must reject when it fails. */
  constructor(ask: () => Promise<void>) {
    this.ask = ask;
  }

  start(visible: boolean): void {
    this.running = true;
    this.visible = visible;
    this.now();
  }

  stop(): void {
    this.running = false;
    this.again = false;
    clearTimeout(this.timer);
  }

  /** The page is hidden, or back on the screen. */
  show(visible: boolean): void {
    this.visible = visible;
    if (visible) this.now();
    else if (!this.pending) this.plan();
  }

  /** Asks right now, or as soon as the pending request is over. */
  now(): void {
    if (this.pending) this.again = true;
    else void this.run();
  }

  private async run(): Promise<void> {
    clearTimeout(this.timer);
    this.pending = true;
    try {
      await this.ask();
      this.failures = 0;
    } catch {
      this.failures += 1;
    }
    this.pending = false;
    if (!this.running) return;
    if (this.again) {
      this.again = false;
      void this.run();
    } else this.plan();
  }

  private plan(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.now(), this.visible ? waitAfter(this.failures) : HIDDEN_MS);
  }
}
