/** What is written on the disk: .claude folders, settings, hooks and memories. */
import { readdir, stat } from "node:fs/promises";
import type { Locale } from "../../shared/locale.ts";
import type { ItemKind } from "../../shared/types.ts";
import { mask, oneLine } from "../describe.ts";
import {
  basename,
  countLines,
  dirname,
  exists,
  isObject,
  type Json,
  join,
  list,
  type Paths,
  readObject,
  readText,
  walk,
} from "../files.ts";
import { type Item, item, type Origin, part, short } from "./item.ts";
import { hooks, rules } from "./texts.ts";

const SKIPPED = new Set([
  "Library",
  "Applications",
  "Movies",
  "Music",
  "Pictures",
  "Public",
  "AppData",
  "node_modules",
  "venv",
  "target",
  "dist",
  "build",
  "__pycache__",
]);
const MAX_DEPTH = 8;
const MEMORY_FILES = new Set(["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md"]);
const SHOWN_SETTINGS = new Set(["model", "theme", "effortLevel", "outputStyle", "language", "autoUpdatesChannel"]);

/** Header of a skill, a sub-agent or a command. */
export function header(path: string): Record<string, string> {
  const block = /^---\n([\s\S]*?)\n---/.exec((readText(path) ?? "").slice(0, 20_000).replaceAll("\r\n", "\n"));
  const found: Record<string, string> = {};
  for (const m of block?.[1]?.matchAll(/^([\w-]+):[ \t]*(.*(?:\n[ \t]+.*)*)/gm) ?? []) {
    found[m[1]!] = oneLine(m[2]!.replace(/^[|>][-+]?\s/, "")).replace(/^["']+|["']+$/g, "");
  }
  return found;
}

/**
 * .claude folders, .mcp.json and CLAUDE.md files of the projects in the home folder.
 * Links and other disks (network, containers) are not followed. Asynchronous: the server keeps answering meanwhile.
 */
export async function projectFiles(home: string): Promise<string[]> {
  const found: string[] = [];
  const disk = (await stat(home)).dev;
  let level = [home];
  for (let depth = 0; level.length && depth <= MAX_DEPTH; depth++) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 64) {
      await Promise.all(
        level.slice(i, i + 64).map(async (folder) => {
          const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
          for (const e of entries) {
            const path = join(folder, e.name);
            if (e.isDirectory()) {
              if (e.name === ".claude" && depth) found.push(path);
              const other = depth === 0 && (await stat(path).catch(() => null))?.dev !== disk;
              if (!e.name.startsWith(".") && !SKIPPED.has(e.name) && !other) next.push(path);
            } else if (e.isFile() && (e.name === ".mcp.json" || MEMORY_FILES.has(e.name))) found.push(path);
          }
        }),
      );
    }
    level = next;
  }
  return found.sort();
}

interface Place {
  where: string;
  origin: Origin;
  note: string;
}

/** Settings of a settings.json, hooks aside; a value is only shown when it is harmless. */
function settingItems(settings: Json, place: Place, { t }: Locale): Item[] {
  const make = (name: string, description: string, parts: string[] = []) =>
    item("setting", name, place.origin, { ...place, description, parts: parts.map((p) => part(p)) });
  const value = (text: unknown) => t(`valeur : ${String(text).slice(0, 80)}`, `value: ${String(text).slice(0, 80)}`);
  return Object.entries(settings).flatMap(([key, data]) => {
    if (key === "hooks") return [];
    if (key === "permissions" && isObject(data)) {
      return Object.entries(data).map(([name, list]) =>
        Array.isArray(list)
          ? make(
              `permissions.${name}`,
              rules(t)[name] ?? "",
              list.map((r) => mask(String(r)).slice(0, 200)),
            )
          : make(`permissions.${name}`, value(mask(String(list)))),
      );
    }
    if (key === "env" && isObject(data))
      return [make("env", t("Variables d'environnement (noms seulement).", "Environment variables (names only)."), Object.keys(data))];
    const harmless = typeof data === "boolean" || typeof data === "number" || SHOWN_SETTINGS.has(key);
    return [make(key, harmless ? value(data) : t("défini (valeur masquée)", "set (value hidden)"))];
  });
}

function hookItems(events: Json, place: Place, { t }: Locale): Item[] {
  return Object.entries(events).map(([event, groups]) => {
    const commands = (Array.isArray(groups) ? groups : [])
      .filter(isObject)
      .flatMap((group) =>
        (group.hooks ?? []).map((hook: Json) =>
          part(group.matcher || t("toujours", "always"), mask(String(hook.command || hook.type)).slice(0, 300)),
        ),
      );
    return item("hook", event, place.origin, { ...place, description: hooks(t)[event] ?? "", parts: commands });
  });
}

/** Content of a .claude folder: skills, sub-agents, commands, hooks and settings. */
export function configItems(folder: string, where: string, origin: Origin, l: Locale): Item[] {
  const markdown = (name: string) =>
    walk(join(folder, name))
      .filter((p) => p.endsWith(".md"))
      .sort();
  const described = (kind: ItemKind, name: string, data: Record<string, string>, note = "") =>
    item(kind, name, origin, { description: short(data.description ?? ""), where, note });
  const items = list(join(folder, "skills"))
    .map((f) => join(f.path, "SKILL.md"))
    .filter(exists)
    .map((path) => {
      const data = header(path);
      return described("skill", data.name || basename(dirname(path)), data);
    });
  for (const path of markdown("agents")) {
    const data = header(path);
    const model = data.model ?? l.t("celui de la session", "the one of the session");
    items.push(described("subagent", data.name || basename(path, ".md"), data, l.t(`modèle : ${model}`, `model: ${model}`)));
  }
  for (const path of markdown("commands")) items.push(described("command", `/${basename(path, ".md")}`, header(path)));
  for (const file of ["settings.json", "settings.local.json"]) {
    const settings = readObject(join(folder, file));
    const place = { where, origin, note: file };
    items.push(...hookItems(settings.hooks ?? {}, place, l), ...settingItems(settings, place, l));
  }
  return items;
}

/** CLAUDE.md files and automatic notes: their size, never their content. */
export function memoryItems(paths: Paths, projects: string[], { t }: Locale): Item[] {
  const own = join(paths.claude, "CLAUDE.md");
  const files = [...(exists(own) ? [own] : []), ...projects.filter((p) => MEMORY_FILES.has(basename(p)))];
  const items = files.map((path) => {
    const lines = countLines(readText(path) ?? "");
    return item("memory", basename(path), dirname(path) === paths.claude ? "mine" : "project", {
      description: t(`${lines} lignes`, `${lines} lines`),
      where: dirname(path),
    });
  });
  for (const project of list(paths.projects)) {
    const notes = list(join(project.path, "memory")).filter((f) => f.name.endsWith(".md") && f.name !== "MEMORY.md").length;
    if (notes)
      items.push(
        item("memory", t("Notes automatiques", "Automatic notes"), "claude", {
          description: `${notes} note(s)`,
          where: join(project.path, "memory"),
        }),
      );
  }
  return items;
}
