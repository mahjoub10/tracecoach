/** `replay [N]`, `find WORDS`: go back to what was said. */
import { replay } from "../engine/replay.ts";
import { search } from "../engine/search.ts";
import { sessionPaths } from "../engine/sessions.ts";
import { sessionStats } from "../engine/stats.ts";
import type { Locale } from "../shared/locale.ts";
import type { SearchHit } from "../shared/types.ts";
import { type Desk, say } from "./context.ts";

const SHOWN_HITS = 8;
const SHOWN_MATCHES = 2;

export function replayMessage({ paths, l, current, words }: Desk): string {
  const path = current && sessionPaths(paths.projects).get(current);
  const text = path && replay(sessionStats(path), Number(words[0] ?? 1), l);
  return text || l.t("Aucun message à rejouer dans cette conversation.", "No message to replay in this conversation.");
}

const hitText = (hit: SearchHit, l: Locale): string =>
  [
    `## ${hit.title} (${new Date(hit.modified * 1000).toLocaleDateString(l.tag)})`,
    ...hit.matches.slice(0, SHOWN_MATCHES).map((m) => `- ${m.text}`),
    say(l, l.t("Reprendre", "Resume"), `\`${hit.resume}\``),
  ].join("\n");

export async function find({ paths, l, current, words }: Desk): Promise<string> {
  const { t } = l;
  const query = words.join(" ");
  if (!query) return t("Écris les mots à chercher.", "Write the words to search for.");
  // The current conversation holds the words just typed.
  const hits = (await search(paths, query)).filter((h) => h.key !== current);
  if (!hits.length) return t(`Rien trouvé pour « ${query} ».`, `Nothing found for "${query}".`);
  return hits
    .slice(0, SHOWN_HITS)
    .map((hit) => hitText(hit, l))
    .join("\n\n");
}
