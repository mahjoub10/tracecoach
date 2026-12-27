/**
 * Who may talk to the server: other users of the computer can reach its port, but not read this key.
 * The key never appears in an address, which other programs can see: a ticket, good for one use, stands for it.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { join, type Paths, readText, writeFile } from "../engine/files.ts";

export const KEY_HEADER = "x-tracecoach-key";
const TICKET_MS = 10 * 60_000;

/** Kept from one start to the next, so that an open page still works; readable by its owner only. */
export function readKey(paths: Paths): string {
  const file = join(paths.data, "key");
  const known = readText(file)?.trim();
  if (known && /^[\da-f]{64}$/.test(known)) return known;
  writeFile(file, `${randomBytes(32).toString("hex")}\n`);
  return readText(file)!.trim(); // read again: another process may have written its own meanwhile
}

export function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Shows that a server knows the key, without giving it. */
export const proofOf = (key: string, nonce: string): string => createHmac("sha256", key).update(nonce).digest("hex");

export class Tickets {
  private readonly open = new Map<string, number>();

  create(): string {
    for (const [ticket, end] of this.open) if (end < Date.now()) this.open.delete(ticket);
    const ticket = randomBytes(16).toString("hex");
    this.open.set(ticket, Date.now() + TICKET_MS);
    return ticket;
  }

  use(ticket: string): boolean {
    const end = this.open.get(ticket);
    this.open.delete(ticket);
    return end !== undefined && end >= Date.now();
  }
}
