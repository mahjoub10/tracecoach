/** Run by the hook after each answer: warns about a long conversation, a budget, or something worth remembering. */
import { readFileSync } from "node:fs";
import { isObject, join, parseJson } from "../engine/files.ts";
import { budgetReminder, memoryReminder, sizeReminder } from "../engine/reminder.ts";
import type { Context } from "./context.ts";

const STDIN = 0;

export function remind({ paths, l }: Context): string {
  const event = parseJson(readFileSync(STDIN, "utf8"));
  if (!isObject(event)) return "";
  const memory = join(process.env.CLAUDE_PLUGIN_DATA || paths.data, "reminders");
  const text = sizeReminder(event, memory, l) ?? budgetReminder(paths, memory, l) ?? memoryReminder(event, memory, l);
  return text ? JSON.stringify({ systemMessage: text }) : "";
}
