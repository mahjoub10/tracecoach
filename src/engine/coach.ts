/** Advice on one conversation: which searches cost too much, and who could have made them. */
import type { Coach, PlannedFinding, SearchCost } from "../shared/types.ts";
import type { ClaudeConfig } from "./config.ts";
import { join, type Paths, readText } from "./files.ts";
import { type Answer, type Call, isExploration, median, type Stats, sum } from "./stats.ts";
import { MAIN } from "./transcripts.ts";

/** Below this, starting a sub-agent is not worth it. */
const MIN_CALLS = 4;
const MIN_SIZE = 30_000;

/** Messages whose searches would have cost less with a sub-agent on Haiku, the largest saving first. */
export function searches(stats: Stats): SearchCost[] {
  const askedBy = Map.groupBy(stats.calls.values(), (c) => c.llm);
  const found: SearchCost[] = [];
  for (const [id, turn] of stats.turns) {
    const own = [...turn.calls].flatMap((c) => stats.calls.get(c) ?? []).filter((c) => c.agent === MAIN);
    // Claude must read by itself what it is about to change.
    const changed = new Set(own.filter((c) => c.name === "Edit" || c.name === "Write").map((c) => c.detail));
    const calls = own.filter((c) => isExploration(c) && !changed.has(c.detail.replace(/ \(@\d+\)$/, "")));
    const size = sum(calls, (c) => c.size);
    if (calls.length < 2 || (calls.length < MIN_CALLS && size < MIN_SIZE)) continue;
    /** An answer that also asked for something else only counts for a part. */
    const answers: { answer: Answer; part: number }[] = [];
    for (const [llm, mine] of Map.groupBy(calls, (c: Call) => c.llm)) {
      const answer = llm ? stats.answers.get(llm) : undefined;
      if (answer && answer.cost !== null && !answer.model.includes("haiku"))
        answers.push({ answer, part: mine.length / askedBy.get(llm)!.length });
    }
    if (!answers.length) continue;
    const cost = sum(answers, ({ answer, part }) => answer.cost! * part);
    // The same tokens with Haiku, and one more answer of the main model to start the sub-agent.
    const light = sum(answers, ({ answer, part }) => (answer.alternatives.haiku ?? answer.cost!) * part);
    const estimate = light + sum(answers, ({ answer }) => answer.cost!) / answers.length;
    if (estimate >= cost) continue;
    const helper = own.find((c) => c.name === "Agent" || c.name === "Task")?.detail.split(" · ")[0] || null;
    found.push({
      turn: Number(id.split(":").at(-1)),
      text: turn.text,
      calls: calls.length,
      web: calls.filter((c) => c.name === "WebSearch" || c.name === "WebFetch").length,
      size,
      model: answers.at(-1)!.answer.model,
      cost,
      estimate,
      helper,
    });
  }
  return found.sort((a, b) => b.cost - b.estimate - (a.cost - a.estimate));
}

/** A cheap sub-agent made for searching. */
export const searcher = (config: ClaudeConfig): string | null =>
  Object.entries(config.agents).find(([name, model]) => /explor|search|cherch/i.test(name) && /haiku|sonnet/.test(model))?.[0] ?? null;

/** Lines of the user's memory that name this sub-agent. */
const orders = (agent: string, paths: Paths): string[] => {
  const name = new RegExp(`(^|[^\\w-])${agent.replace(/[^\w-]/g, "\\$&")}([^\\w-]|$)`);
  return (readText(join(paths.claude, "CLAUDE.md")) ?? "").split("\n").filter((line) => name.test(line));
};
export const isDelegated = (agent: string, paths: Paths): boolean => orders(agent, paths).length > 0;
/** Claude takes the line literally: one about files leaves it the searches on the web. */
export const isWebDelegated = (agent: string, paths: Paths): boolean => orders(agent, paths).some((line) => /\bweb\b/i.test(line));

const STEPS = new Set(["explorer_agent", "delegate_search", "delegate_web"]);

/** `findings` come from the report on this conversation; `all` are the conversations of this computer. */
export function coach(stats: Stats, config: ClaudeConfig, findings: PlannedFinding[], all: Stats[], paths: Paths): Coach {
  const agent = searcher(config);
  const delegate = findings.find((f) => f.rule === "delegate_search" || f.rule === "delegate_web") ?? null;
  const model = stats.main().at(-1)?.model;
  const sizes = all.flatMap((s) => s.autoCompacts.filter((c) => c.model === model).map((c) => c.before));
  return {
    searches: searches(stats).slice(0, 5),
    agent,
    delegated: agent !== null && !delegate && isDelegated(agent, paths),
    create: findings.find((f) => f.rule === "explorer_agent") ?? null,
    delegate,
    tips: findings.filter((f) => !STEPS.has(f.rule) && (f.level === "high" || f.level === "tip")).slice(0, 3),
    compactsAt: sizes.length ? median(sizes) : null,
  };
}
