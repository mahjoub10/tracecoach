/**
 * What the refusals of the settings really protect.
 * Follows https://code.claude.com/docs/en/permissions: patterns like those of .gitignore, whose start says where they apply.
 * Refusals set by an administrator or a sandbox are not visible here, hence "unconfirmed" rather than "unprotected".
 */
import { isInside, join } from "./files.ts";

/** Reading `.env` in a folder: refused everywhere, in some places only, or nothing seen that refuses it. */
export type Coverage = "full" | "partial" | "unconfirmed";

/** Refusals of one settings file, in their order. */
export interface Refusals {
  deny: string[];
  /** Folder where a pattern that starts with "/" applies. */
  root: string;
}

interface Pattern {
  test: RegExp;
  /** Written with "!": gives back what the relative patterns before it had refused. */
  back: boolean;
  relative: boolean;
  /** A file it refuses, or null when it does not aim at `.env`. */
  example: string | null;
}

/** "C:\Users\me" -> "/c/Users/me", as Claude Code compares them. */
const posix = (path: string) => path.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, disk: string) => `/${disk.toLowerCase()}`);
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const segment = (text: string) =>
  text
    .split("*")
    .map((part) => part.split("?").map(literal).join("[^/]"))
    .join("[^/]*");

/** Where a pattern starts, and what is left of it. */
function anchor(text: string, root: string, cwd: string, home: string): { base: string; rest: string; relative: boolean } {
  if (text.startsWith("//")) return { base: "", rest: text.slice(2), relative: false };
  if (text.startsWith("~/")) return { base: home, rest: text.slice(2), relative: false };
  if (text.startsWith("/")) return { base: root, rest: text.slice(1), relative: false };
  return { base: cwd, rest: text, relative: true };
}

function parse(rule: string, root: string, cwd: string, home: string): Pattern | null {
  if (rule === "Read") return { test: /^/, back: false, relative: false, example: join(cwd, ".env") };
  const written = /^Read\((.+)\)$/.exec(rule)?.[1];
  if (!written) return null;
  const back = written.startsWith("!");
  const text = back ? written.slice(1) : written;
  if (back && /^(?:~?\/)/.test(text)) return null; // gives nothing back
  const { base, rest, relative } = anchor(text, root, cwd, home);
  const folder = rest.endsWith("/");
  const parts = rest.replace(/^\.\//, "").split("/").filter(Boolean);
  // A name alone, or a single folder with all it holds, applies at any depth.
  const anywhere = relative && !rest.startsWith("./") && (parts.length === 1 || (parts.length === 2 && parts[1] === "**"));
  const body = parts.map((part, i) => {
    if (part !== "**") return segment(part) + (i < parts.length - 1 ? "/" : "");
    return i < parts.length - 1 ? "(?:[^/]+/)*" : ".+";
  });
  // "/home/me/app/.env" does not start from the disk but from the settings: a frequent mistake, which protects nothing.
  const mistaken = [cwd, home].some((path) => text.startsWith(`${path}/`));
  const last = parts.at(-1) ?? "";
  const aims = last === "**" || new RegExp(`^${segment(last)}$`).test(".env");
  const above = parts.slice(0, -1).map((part) => (part === "**" ? "x" : part.replaceAll("*", "x").replaceAll("?", "x")));
  return {
    test: new RegExp(`^${literal(base)}/${anywhere ? "(?:[^/]+/)*" : ""}${body.join("")}${folder ? "/.+" : "(?:/.*)?"}$`),
    back,
    relative,
    example: aims && !folder && !mistaken ? `${base}/${[...above, ".env"].join("/")}` : null,
  };
}

/** Later patterns win over earlier ones, inside the same settings file. */
function refuses(patterns: Pattern[], file: string): boolean {
  let [fixed, relative] = [false, false];
  for (const pattern of patterns) {
    if (!pattern.test.test(file)) continue;
    if (pattern.back) relative = false;
    else if (pattern.relative) relative = true;
    else fixed = true;
  }
  return fixed || relative;
}

/** How well `.env` is protected from the Read tool when Claude is started in `folder`. */
export function envCoverage(sources: Refusals[], folder: string, homeFolder: string): Coverage {
  const [cwd, home] = [posix(folder), posix(homeFolder)];
  const files = sources.map(({ deny, root }) => deny.flatMap((rule) => parse(rule, posix(root), cwd, home) ?? []));
  const refused = (file: string) => files.some((patterns) => refuses(patterns, file));
  if ([`${cwd}/.env`, `${cwd}/a/b/.env`].every(refused)) return "full";
  const examples = files.flat().flatMap(({ example, back }) => (example && !back && isInside(example, cwd) ? [example] : []));
  return [`${cwd}/.env`, ...examples].some(refused) ? "partial" : "unconfirmed";
}

const ORDER: Coverage[] = ["unconfirmed", "partial", "full"];
/** The least protected one speaks for all. */
export const weakest = (all: Coverage[]): Coverage => ORDER.find((c) => all.includes(c)) ?? "unconfirmed";
