/** Commands of the plugin: each returns a short text that Claude then explains to the user. One file per theme. */
import { challenge } from "./challenge.ts";
import { type Context, openDesk } from "./context.ts";
import { accept, fix, undo } from "./fixes.ts";
import { limits } from "./limits.ts";
import { forgetNote, remember } from "./memory.ts";
import { find, replayMessage } from "./past.ts";
import { review } from "./review.ts";
import { changeSettings } from "./settings.ts";
import { status } from "./status.ts";

export type { Context } from "./context.ts";
export { remind } from "./reminder.ts";

export type Commands = Record<string, () => string | Promise<string>>;

export function commands(context: Context): Commands {
  const desk = openDesk(context);
  return {
    status: () => status(desk),
    review: () => review(desk),
    limits: () => limits(desk),
    replay: () => replayMessage(desk),
    find: () => find(desk),
    challenge: () => challenge(desk),
    fix: () => fix(desk),
    accept: () => accept(desk),
    undo: () => undo(desk),
    remember: () => remember(desk),
    forget: () => forgetNote(desk),
    settings: () => changeSettings(desk),
  };
}
