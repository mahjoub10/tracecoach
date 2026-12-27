import { join } from "node:path";
import { expect, test } from "vitest";
import { header } from "../src/engine/inventory/files";
import { inventory } from "../src/engine/inventory/index";
import { short } from "../src/engine/inventory/item";
import { en, fakeClaude, home, lines, SECRET, write } from "./helpers";

const attachment = (data: object) => ({ type: "attachment", attachment: data });
const call = (toolUseId: string, name: string, input = {}) => ({
  type: "call-started",
  timestamp: "2026-01-01T00:00:00Z",
  toolUseId,
  name,
  input,
});

test("lists everything Claude Code has, without secrets", async () => {
  const paths = home();
  const at = (path: string, content: unknown) => write(join(paths.home, path), content);
  at(
    ".claude/projects/p/s.jsonl",
    lines(
      { type: "api-request-shape", shape: { tools: [{ name: "NewTool", description: "Runs (e.g. this). More" }] } },
      attachment({
        type: "deferred_tools_delta",
        addedNames: ["mcp__claude_ai_Mail__authenticate", "mcp__db__query", "Monitor"],
        addedLines: ["Monitor: Watches.", "mcp__db__query"],
      }),
      attachment({ type: "skill_listing", names: ["dataviz"], content: "- dataviz: Charts: all\nmore" }),
      attachment({ type: "agent_listing_delta", builtInTypes: ["Explore"], addedLines: ["- Explore: Searches.", "- lost: x"] }),
      { type: "system", subtype: "stop_hook_summary", uuid: "u", hookInfos: [{ command: "x", durationMs: 150 }] },
      call("1", "mcp__db__query"),
      call("2", "Skill", { skill: "dataviz", args: "x" }),
    ),
  );
  at(".claude.json", { mcpServers: { db: { env: { KEY: SECRET } } } });
  at(".claude/agents/a.md", `---\nname: reader\ndescription: Reads all.\nmodel: haiku\n---\n${SECRET}`);
  at(".claude/settings.json", {
    hooks: { Stop: [{ hooks: [{ command: `TOKEN=${SECRET} send.py` }] }] },
    env: { KEY: SECRET },
    apiKeyHelper: SECRET,
    model: "sonnet",
    permissions: { deny: ["Read(.env)"], defaultMode: "auto" },
  });
  at("code/app/.mcp.json", { mcpServers: { web: { url: `https://x?key=${SECRET}` } } });
  at("code/app/.claude/commands/joke.md", "Tell");
  at("code/app/CLAUDE.md", "a\nb");
  at("code/node_modules/x/CLAUDE.md", "ignored");
  const claude = fakeClaude(paths.home, 'console.log(JSON.stringify([{ id: "coach@x", enabled: true, description: "Coach." }]))');

  const items = await inventory(paths, claude, en);
  const found = Object.fromEntries(items.map((i) => [`${i.kind} ${i.name}`, i]));
  expect(Object.keys(found).sort()).toEqual([
    "command /joke",
    "hook Stop",
    "mcp claude.ai Mail",
    "mcp db",
    "mcp web",
    "memory CLAUDE.md",
    "plugin coach@x",
    "setting apiKeyHelper",
    "setting env",
    "setting model",
    "setting permissions.defaultMode",
    "setting permissions.deny",
    "skill dataviz",
    "subagent Explore",
    "subagent reader",
    "tool Monitor",
    "tool NewTool",
  ]);
  expect(found["tool NewTool"]!.description).toBe("Runs (e.g. this).");
  expect(found["mcp db"]).toMatchObject({ uses: 1, origin: "added by you" });
  expect(found["mcp claude.ai Mail"]!.note).toMatch(/connect/);
  expect(found["mcp web"]!.where).toBe("~/code/app");
  expect(found["skill dataviz"]!.uses).toBe(1);
  expect(found["subagent reader"]!.note).toContain("haiku");
  expect(found["hook Stop"]).toMatchObject({ uses: 1, note: expect.stringContaining("150 ms") });
  expect(found["hook Stop"]!.parts[0]!.description).toContain("send.py");
  expect(found["setting model"]!.description).toContain("sonnet");
  expect(found["setting permissions.deny"]!.parts[0]!.name).toBe("Read(.env)");
  expect(JSON.stringify(items)).not.toContain(SECRET);
});

test("reads the header of a skill", () => {
  const file = write(join(home().home, "x.md"), '---\nname: "a"\ndescription: >-\n  One sentence\n  on two lines.\nmodel: haiku\n---\n');
  expect(header(file)).toEqual({ name: "a", description: "One sentence on two lines.", model: "haiku" });
  expect(short("x".repeat(500))).toHaveLength(220);
});
