/** A server on a made-up home folder, and the installed Chrome to look at it. The conversations of the user are never read. */
import { appendFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import type { Paths } from "../../src/engine/files";
import { serve } from "../../src/server/serve";
import { fakeClaude, home, lines, write } from "../helpers";

const WEB = resolve("plugin/dist/web");
export const DESK = { width: 1366, height: 800 };
export const PHONE = { width: 390, height: 844 };

export const openBrowser = (): Promise<Browser> =>
  chromium.launch({ channel: "chrome" }).catch((error) => {
    throw new Error(`Google Chrome is needed for these tests: ${error.message.split("\n")[0]}`);
  });

let clock = Date.now() - 3_600_000;
function timestamp(): string {
  clock += 1000;
  return new Date(clock).toISOString();
}

export const asks = (text: string, cwd: string) => ({ type: "user", timestamp: timestamp(), cwd, message: { content: text } });

/** A tool call with its answer from the model, then its result. */
export function uses(id: string, name: string, input: object, failed = false, output = failed ? "Exit code 1" : "ok"): object[] {
  const usage = { input_tokens: 100, cache_read_input_tokens: 30_000, output_tokens: 200 };
  return [
    {
      type: "assistant",
      timestamp: timestamp(),
      message: { id: `m-${id}`, model: "claude-sonnet-5-6", usage, content: [{ type: "tool_use", id, name, input }] },
    },
    {
      type: "user",
      timestamp: timestamp(),
      message: { content: [{ type: "tool_result", tool_use_id: id, is_error: failed, content: output }] },
    },
  ];
}

export const ends = () => ({ type: "system", subtype: "turn_duration", timestamp: timestamp() });

/** The server, that can be cut and started again on the same port. */
export class World {
  readonly paths: Paths = home();
  private port = 0;
  private stop: (() => Promise<void>) | null = null;
  private ticket = () => "";

  constructor() {
    write(join(this.paths.data, "settings.json"), { lang: "fr" });
  }

  async start(): Promise<void> {
    const claude = fakeClaude(this.paths.home, "process.exit(0);");
    const server = await serve(this.paths, { port: this.port, claude, web: WEB });
    this.port = server.port;
    this.stop = server.close;
    this.ticket = server.ticket;
  }

  async cut(): Promise<void> {
    await this.stop?.();
    this.stop = null;
  }

  private file = (name: string) => join(this.paths.projects, `p/${name}.jsonl`);
  conversation(name: string, ...rows: object[]): void {
    write(this.file(name), lines(...rows));
  }

  add(name: string, ...rows: object[]): void {
    appendFileSync(this.file(name), lines(...rows));
  }

  subagent(name: string, id: string, parentTool: string, ...rows: object[]): void {
    const path = join(this.paths.projects, `p/${name}/subagents/agent-${id}`);
    write(`${path}.jsonl`, lines(...rows));
    write(`${path}.meta.json`, { agentType: "explorer", toolUseId: parentTool, finished: true });
  }

  /** Address of a view, or of a conversation. The ticket lets a new browser in. */
  url({ view = "", session = "" }: { view?: string; session?: string }): string {
    const query = new URLSearchParams({ ticket: this.ticket(), ...(session && { session: `p/${session}` }) });
    return `http://127.0.0.1:${this.port}/?${query}${view && `#${view}`}`;
  }
}

/** Pretends that the reader goes to another tab, or comes back. */
export const setVisible = (page: Page, visible: boolean): Promise<void> =>
  page.evaluate(
    (state) => {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    visible ? "visible" : "hidden",
  );
