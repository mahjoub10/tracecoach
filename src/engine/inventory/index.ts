/**
 * Everything Claude Code has on this computer: tools, MCP, skills, sub-agents, plugins, hooks, commands, memory.
 *
 * Two sources: what Claude Code announces in its transcripts (`announced.ts`), and the configuration files (`files.ts`).
 * It returns names, descriptions, hook commands and permission rules (recognisable secrets hidden).
 * Never the addresses and headers of MCP servers, the values of variables, nor the content of memories.
 */
import type { Locale } from "../../shared/locale.ts";
import type { InventoryItem, ItemKind } from "../../shared/types.ts";
import { run } from "../claude.ts";
import { basename, dirname, isObject, type Paths, parseJson } from "../files.ts";
import { sessionPaths } from "../sessions.ts";
import { median, sessionStats } from "../stats.ts";
import { type Announced, catalog } from "./announced.ts";
import { configItems, memoryItems, projectFiles } from "./files.ts";
import { type Item, item, type Origin, short } from "./item.ts";
import { mcpItems } from "./mcp.ts";
import { tools } from "./texts.ts";

/** Kinds whose every use leaves a trace. */
const TRACED = new Set<ItemKind>(["tool", "mcp", "skill", "subagent"]);

/** How many times each element was used, judging by the transcripts still present. */
export class Used {
  private readonly found = new Map<string, { uses: number; last: string }>();

  add(kind: ItemKind, name: string, day: string): void {
    const old = this.found.get(`${kind}|${name}`) ?? { uses: 0, last: "" };
    this.found.set(`${kind}|${name}`, { uses: old.uses + 1, last: day > old.last ? day : old.last });
  }

  uses(kind: ItemKind, name: string): number {
    return this.found.get(`${kind}|${name}`)?.uses ?? 0;
  }

  last(kind: ItemKind, name: string): string {
    return this.found.get(`${kind}|${name}`)?.last ?? "";
  }

  static read(root: string): Used {
    const used = new Used();
    for (const path of sessionPaths(root).values()) {
      const stats = sessionStats(path);
      for (const call of stats.calls.values()) {
        used.add("tool", call.name, call.start);
        if (call.name === "Skill") used.add("skill", call.detail.split(" · ")[0]!, call.start);
      }
      for (const kind of stats.agents.values()) used.add("subagent", kind, stats.started);
    }
    return used;
  }
}

const origins = ({ t }: Locale): Record<Origin, string> => ({
  builtin: t("intégré", "built in"),
  mine: t("ajouté par toi", "added by you"),
  project: t("projet", "project"),
  connector: t("connecteur claude.ai", "claude.ai connector"),
  plugin: "plugin",
  bundled: t("fourni avec Claude", "comes with Claude"),
  account: t("compte claude.ai", "claude.ai account"),
  claude: t("écrites par Claude", "written by Claude"),
  installed: t("installé", "installed"),
});

async function plugins(claude: string, home: string, { t }: Locale): Promise<Item[]> {
  const listed = parseJson((await run(claude, ["plugin", "list", "--json"], home, 20))?.out ?? "");
  return (Array.isArray(listed) ? listed : [])
    .filter((p) => isObject(p) && p.id)
    .map((p) =>
      item("plugin", p.displayName || p.id, p.id.endsWith("@builtin") ? "builtin" : "installed", {
        description: short(p.summary || p.description || ""),
        note: p.enabled ? t("actif", "on") : t("désactivé", "off"),
      }),
    );
}

/** Tools, sub-agents and skills that come with Claude Code or the claude.ai account. */
function announcedItems(known: Announced, ownSkills: Set<string>, { t }: Locale): Item[] {
  const texts = tools(t);
  return [
    ...[...known.tool]
      .filter(([name]) => !name.startsWith("mcp__"))
      .map(([name, text]) => item("tool", name, "builtin", { description: texts[name] ?? short(text) })),
    ...[...known.agent].map(([name, text]) => item("subagent", name, "builtin", { description: short(text) })),
    ...[...known.skill]
      .filter(([name]) => !ownSkills.has(name))
      .map(([name, text]) =>
        item("skill", name, name.startsWith("anthropic-skills:") ? "account" : "builtin", { description: short(text) }),
      ),
  ];
}

/** Elements of a project are not counted: a transcript does not say which project a name comes from. */
function countUses(found: Item, used: Used, stopTimes: number[], { t }: Locale): void {
  if (found.origin === "project") return;
  found.counted = TRACED.has(found.kind);
  if (found.kind === "hook" && found.name === "Stop" && stopTimes.length) {
    found.counted = true;
    found.uses = stopTimes.length;
    found.note += t(`, ${median(stopTimes).toFixed(0)} ms en général`, `, usually ${median(stopTimes).toFixed(0)} ms`);
  } else if (found.kind !== "mcp") {
    // already counted, tool by tool
    found.uses = used.uses(found.kind, found.name);
    found.last = used.last(found.kind, found.name);
  }
}

export async function inventory(paths: Paths, claude: string, l: Locale): Promise<InventoryItem[]> {
  const projects = await projectFiles(paths.home);
  const [known, used] = [catalog(paths.projects), Used.read(paths.projects)];
  const own = configItems(paths.claude, "", "mine", l);
  const items = [
    ...announcedItems(known, new Set(own.filter((i) => i.kind === "skill").map((i) => i.name)), l),
    ...mcpItems(paths, projects, known, used, l),
    ...own,
    ...projects.filter((p) => basename(p) === ".claude").flatMap((p) => configItems(p, dirname(p), "project", l)),
    ...(await plugins(claude, paths.home, l)),
    ...memoryItems(paths, projects, l),
  ];
  const stopTimes = [...known.stopHook.values()].map(Number);
  for (const found of items) countUses(found, used, stopTimes, l);
  const names = origins(l);
  return items
    .map((i) => ({ ...i, origin: names[i.origin], where: i.where && paths.short(i.where) }))
    .sort((a, b) => b.uses - a.uses || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
}
