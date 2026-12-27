/** MCP servers seen in the transcripts or configured, with their tools. */
import type { Locale } from "../../shared/locale.ts";
import { basename, dirname, type Paths, readObject } from "../files.ts";
import type { Announced } from "./announced.ts";
import type { Used } from "./index.ts";
import { type Item, item, type Origin, part, short } from "./item.ts";

const LOGIN_TOOLS = new Set(["authenticate", "complete_authentication"]);

/** Name of a server as it appears in mcp__SERVER__tool. */
const slug = (server: string) => server.replace(/[^\w-]/g, "_");

const originOf = (name: string): Origin =>
  /^(claude\.ai |claude_ai_)/.test(name) ? "connector" : /^plugin[:_]/.test(name) ? "plugin" : "bundled";

/** Readable name of a server known only by its tools. */
const label = (server: string) =>
  server.startsWith("claude_ai_") ? `claude.ai ${server.slice("claude_ai_".length).replaceAll("_", " ")}` : server;

/** Servers configured by the user or announced by Claude Code. */
function declared(paths: Paths, known: Announced): Map<string, Item> {
  const servers = new Map<string, Item>();
  const add = (name: string, origin: Origin, where = "") => {
    if (!servers.has(slug(name))) servers.set(slug(name), item("mcp", name, origin, { where }));
  };
  const state = readObject(paths.state);
  for (const name of Object.keys(state.mcpServers ?? {})) add(name, "mine");
  for (const [folder, data] of Object.entries<any>(state.projects ?? {}))
    for (const name of Object.keys(data.mcpServers ?? {})) add(name, "mine", folder);
  for (const name of [...known.server.keys(), ...(state.claudeAiMcpEverConnected ?? [])]) add(name, originOf(name));
  return servers;
}

export function mcpItems(paths: Paths, projects: string[], known: Announced, used: Used, { t }: Locale): Item[] {
  const servers = declared(paths, known);
  for (const [name, text] of known.tool) {
    const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? [];
    if (!server || !tool) continue;
    if (!servers.has(server)) servers.set(server, item("mcp", label(server), originOf(server)));
    const found = servers.get(server)!;
    const uses = used.uses("tool", name);
    found.parts.push(part(tool, short(text), uses));
    found.uses += uses;
    if (used.last("tool", name) > found.last) found.last = used.last("tool", name);
  }
  for (const server of servers.values()) {
    if (!server.parts.length) server.note = t("aucun outil vu dans les traces", "no tool seen in the transcripts");
    else if (server.parts.every((p) => LOGIN_TOOLS.has(p.name))) server.note = t("à connecter", "to connect");
  }
  // The same server may exist in several projects.
  const local = projects
    .filter((p) => basename(p) === ".mcp.json")
    .flatMap((path) =>
      Object.keys(readObject(path).mcpServers ?? {}).map((name) =>
        item("mcp", name, "project", { where: dirname(path), note: t("actif seulement dans ce dossier", "active in this folder only") }),
      ),
    );
  return [...servers.values(), ...local];
}
