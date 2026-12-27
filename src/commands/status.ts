/** `status`: for the status bar of the editor extension. */
import { type Desk, limitLine, readAccount } from "./context.ts";

const NEARLY_REACHED = 80;

/** Short text, details, and whether a limit is nearly reached. */
export async function status(desk: Desk): Promise<string> {
  const { l } = desk;
  const names: Record<string, string> = { session: "5 h", week: l.t("sem.", "week") };
  const shown = ((await readAccount(desk))?.limits ?? []).filter((row) => row.kind in names);
  return JSON.stringify({
    text: shown.map((row) => `${names[row.kind]} ${l.percent(row.percent / 100)}`).join(" · "),
    details: shown.map((row) => limitLine(row, l)),
    high: shown.some((row) => row.percent >= NEARLY_REACHED),
  });
}
