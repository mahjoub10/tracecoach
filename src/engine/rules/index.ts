/**
 * Diagnostic rules, one per possible finding.
 * To add one, call `rule(id, check)` in the module of its theme, `folderRule` when it depends on where one
 * conversation was started, or `placeRule` when it reads the files of a working folder.
 * Measures compared with a norm, and the verdict, live in `metrics.ts`.
 */
import type { Locale } from "../../shared/locale.ts";
import type { Finding, Level } from "../../shared/types.ts";
import type { Paths } from "../files.ts";
import { combine, type Group } from "../stats.ts";
import { RULES, type Rule } from "./base.ts";
import "./cost.ts";
import "./subagents.ts";
import "./extensions.ts";
import "./memory.ts";
import "./speed.ts";
import "./safety.ts";
import "./skillFiles.ts";
import "./memoryFiles.ts";
import "./agentFiles.ts";
import "./settingsFiles.ts";
import "./habits.ts";

const LEVELS: Level[] = ["high", "tip", "info", "good"];

export const identity = ({ rule, target }: Finding): string => JSON.stringify([rule, target]);

/** General rules on everything, folder rules on each working folder. */
export function diagnose(groups: Group[], paths: Paths, l: Locale): Finding[] {
  const whole = combine(groups);
  const run = (on: Rule["on"], targets: Group[]) =>
    RULES.filter((r) => r.on === on).flatMap(({ id, check }) =>
      targets.flatMap(([stats, config]) => {
        const found = check({ stats, config, groups: on === "all" ? groups : [[stats, config]], paths, l });
        if (!found) return [];
        // The same file gives the same finding, even seen from two folders.
        const target = found.target ?? found.solution?.path ?? (on === "all" ? "" : config.cwd);
        return [{ solution: null, saving: null, ...found, target, rule: id }];
      }),
    );
  const places = [...Map.groupBy(groups, ([, config]) => config.cwd).values()].map(combine);
  const found = [...run("all", [whole]), ...run("conversation", groups), ...run("folder", places)].sort(
    (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (b.saving ?? 0) - (a.saving ?? 0),
  );
  return [...Map.groupBy(found, identity).values()].map(([first]) => first!);
}
