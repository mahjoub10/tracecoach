import type { Comparison, Try, TurnCost } from "../../../src/shared/types";

/** Change from one value to another: -0.4 is 40 % less. Null when it cannot be told. */
export const change = (before: number | null | undefined, after: number | null | undefined): number | null =>
  before && after !== null && after !== undefined ? after / before - 1 : null;

export const finished = (one: Try): one is Try & { used: TurnCost } => !one.running && !one.error && one.used !== null;

/** What the latest finished try gives, against the first time. */
export function verdictOf({ original, tries }: Comparison): { change: number; helped: boolean } | null {
  const last = tries.filter(finished).at(-1);
  const price = change(original?.cost, last?.used.cost);
  return last && price !== null ? { change: price, helped: last.used.helpers.length > 0 } : null;
}
