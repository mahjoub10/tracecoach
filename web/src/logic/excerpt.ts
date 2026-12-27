/** The start of a text, for a narrow panel. */
export function excerpt(text: string, maxLines: number, maxLength: number): { text: string; whole: boolean } {
  const start = text.split("\n", maxLines).join("\n").slice(0, maxLength).trimEnd();
  return { text: start, whole: start.length >= text.trimEnd().length };
}

export const linesOf = (text: string): number => (text ? text.trimEnd().split("\n").length : 0);
