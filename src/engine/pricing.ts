/**
 * Price of a model answer, at public API prices (USD per million tokens).
 * Source: https://platform.claude.com/docs/en/about-claude/pricing (read on 2026-12-25).
 * With a Claude subscription this is an indication, not a bill.
 */
import type { Parts } from "../shared/types.ts";
import type { Json } from "./files.ts";

/** `reread` is a multiple of the input price. */
interface Price {
  input: number;
  output: number;
  reread: number;
}
const price = (input: number, output: number, reread = 0.1): Price => ({ input, output, reread });

export const PRICES: Record<string, Price> = {
  "claude-fable-5-2": price(8, 40, 0.025),
  "claude-fable-5-1": price(10, 50, 0.025),
  "claude-fable-5": price(10, 50),
  "claude-opus-5-6": price(4, 20, 0.05),
  "claude-opus-5-5": price(4, 20, 0.05),
  "claude-opus-5": price(5, 25),
  "claude-opus-4-8": price(5, 25),
  "claude-opus-4-7": price(5, 25),
  "claude-opus-4-6": price(5, 25),
  "claude-opus-4-5": price(5, 25),
  "claude-sonnet-5-6": price(2, 10, 0.05),
  "claude-sonnet-5-5": price(2, 10, 0.05),
  "claude-sonnet-5": price(2, 10),
  "claude-sonnet-4-6": price(3, 15),
  "claude-sonnet-4-5": price(3, 15),
  "claude-haiku-5-5": price(0.1, 0.5),
  "claude-haiku-4-5": price(1, 5),
};
/** Models suggested instead of a powerful one. */
export const CHEAPER: Record<string, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-6" };
/** Haiku 5.5 beyond 100,000 input tokens. */
const HAIKU_LONG = price(0.5, 2.5);
const HAIKU_LIMIT = 100_000;
const WEB_SEARCH = 0.01;
const WRITE_5M = 1.25;
const WRITE_1H = 2;

export interface Usage {
  input: number;
  cacheRead: number;
  write5m: number;
  write1h: number;
  output: number;
  searches: number;
  fast: boolean;
  usOnly: boolean;
}

export function parseUsage(raw: Json): Usage {
  const written = raw.cache_creation_input_tokens || 0;
  const long = Math.min(written, raw.cache_creation?.ephemeral_1h_input_tokens || 0);
  return {
    input: raw.input_tokens || 0,
    cacheRead: raw.cache_read_input_tokens || 0,
    write5m: written - long,
    write1h: long,
    output: raw.output_tokens || 0,
    searches: raw.server_tool_use?.web_search_requests || 0,
    fast: raw.speed === "fast",
    usOnly: raw.inference_geo === "us",
  };
}

/** Everything the model read to answer. */
export const contextOf = (u: Usage): number => u.input + u.cacheRead + u.write5m + u.write1h;

/** "claude-haiku-4-5-20251001" -> "claude-haiku-4-5". */
export const priceName = (model: string): string => model.replace(/(-\d{8})?(\[1m\])?$/, "");

function priceOf(model: string, context: number): Price | undefined {
  const name = priceName(model);
  return name === "claude-haiku-5-5" && context > HAIKU_LIMIT ? HAIKU_LONG : PRICES[name];
}

/** Price of one answer, split by cause; null when the model is unknown. */
export function parts(model: string, u: Usage): Parts | null {
  const p = priceOf(model, contextOf(u));
  if (!p) return null;
  const unit = ((u.fast ? 2 : 1) * (u.usOnly ? 1.1 : 1)) / 1_000_000;
  return {
    reread: u.cacheRead * p.reread * p.input * unit,
    write: (u.write5m * WRITE_5M + u.write1h * WRITE_1H) * p.input * unit,
    input: u.input * p.input * unit,
    output: u.output * p.output * unit,
    search: u.searches * WEB_SEARCH,
  };
}

export const total = (p: Parts | null): number | null => (p ? p.reread + p.write + p.input + p.output + p.search : null);

/** Price of sending a whole conversation again when nothing is left in the cache. */
export function coldPrice(model: string, context: number, long: boolean): number | null {
  const p = priceOf(model, context);
  return p ? (context * p.input * (long ? WRITE_1H : WRITE_5M)) / 1_000_000 : null;
}
