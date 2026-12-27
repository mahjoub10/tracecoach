import { type ContextState, PARTS, type Part, type Sizes } from "../../logic/context";

/** Too little to be worth an action. */
const MIN_WASTE = 5000;
const MIN_WASTE_SHARE = 0.05;
export const worthCleaning = (state: ContextState) => state.waste > MIN_WASTE && state.waste > state.total * MIN_WASTE_SHARE;

export type Shown = Part | "waste";

/** The results are split: what still helps, and what probably no longer does. */
export const splitWaste = (sizes: Sizes, waste: number): [Shown, number][] => [
  ...PARTS.map((part): [Shown, number] => [part, part === "results" ? Math.max(0, sizes.results - waste) : sizes[part]]),
  ["waste", waste],
];

/** The window as one bar: full width = where Claude Code summarises, when it is known. */
export function ContextBar({ state, max }: { state: ContextState; max: number | null }) {
  const width = Math.max(max ?? 0, state.total);
  return (
    <span className="context-bar" aria-hidden="true">
      {splitWaste(state.sizes, state.waste)
        .filter(([, tokens]) => tokens > 0)
        .map(([part, tokens]) => (
          <i key={part} className={`part-${part}`} style={{ width: `${(tokens / width) * 100}%` }} />
        ))}
    </span>
  );
}
