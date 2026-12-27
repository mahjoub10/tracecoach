/** The five reasons why an answer costs something, with the advice that goes with each. */
import type { Locale } from "../shared/locale.ts";
import type { CauseId } from "../shared/types.ts";
import type { Answer } from "./stats.ts";

/** Price of an answer, by cause. When the cache was lost, everything sent again counts as "cold". */
export function causesOf(a: Answer, cold: boolean): Record<CauseId, number> {
  const p = a.parts ?? { reread: 0, write: 0, input: 0, output: 0, search: 0 };
  const sent = p.write + p.input;
  return { reread: p.reread, cold: cold ? sent : 0, write: cold ? 0 : sent, output: p.output, search: p.search };
}

export const describeCauses = ({ t }: Locale): [CauseId, string, string][] => [
  [
    "reread",
    t("Conversation relue à chaque étape", "Conversation read again at every step"),
    t(
      "Plus la conversation est longue, plus chaque étape coûte. /clear entre deux sujets, /compact si tu continues.",
      "The longer the conversation, the more each step costs. /clear between two topics, /compact when you carry on.",
    ),
  ],
  [
    "cold",
    t("Conversation renvoyée en entier (cache expiré)", "Whole conversation sent again (cache expired)"),
    t(
      "Après une pause, un changement de modèle ou un /compact, tout est renvoyé au plein tarif. Termine un sujet avant une longue pause.",
      "After a break, a change of model or a /compact, everything is sent again at full price. Finish a topic before a long break.",
    ),
  ],
  [
    "write",
    t("Nouveau contenu : fichiers, résultats, messages", "New content: files, results, messages"),
    t(
      "Ce que Claude lit pour la première fois. Filtre les grosses sorties, ou confie la lecture à un sous-agent.",
      "What Claude reads for the first time. Filter large outputs, or hand the reading to a sub-agent.",
    ),
  ],
  [
    "output",
    t("Réponses et réflexion de Claude", "Claude's answers and thinking"),
    t(
      "Un effort plus bas (/effort) ou un modèle plus léger écrit moins cher.",
      "A lower effort (/effort) or a lighter model writes for less.",
    ),
  ],
  ["search", t("Recherches web payantes", "Paid web searches"), t("Facturées à l'unité par l'API.", "Billed one by one by the API.")],
];
