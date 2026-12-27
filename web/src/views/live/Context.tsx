import { useState } from "react";
import type { Locale } from "../../../../src/shared/locale";
import { Copy, Section } from "../../components/ui";
import { count, share } from "../../format";
import { useLocale } from "../../hooks";
import type { ContextItem, ContextState, Waste } from "../../logic/context";
import { toolTarget } from "../../logic/nodes";
import { ContextBar, type Shown, splitWaste, worthCleaning } from "./ContextBar";
import { ContextGrowth } from "./ContextGrowth";

const SHOWN_ITEMS = 12;

const partNames = ({ t }: Locale): Record<Shown, string> => ({
  start: t("Démarrage", "Start"),
  summary: t("Résumé gardé", "Summary kept"),
  messages: t("Tes messages et rappels", "Your messages and reminders"),
  answers: t("Réponses de Claude", "Claude's answers"),
  results: t("Résultats d'outils", "Tool results"),
  waste: t("Sans doute inutile", "Probably useless"),
});

const partNotes = ({ t }: Locale): Record<Shown, string> => ({
  start: t(
    "Consignes, outils, mémoire, skills et premier message. Toujours là.",
    "Instructions, tools, memory, skills and first message. Always there.",
  ),
  summary: t(
    "Ce que Claude a retenu avant le dernier résumé, et les fichiers remis.",
    "What Claude kept from before the last summary, and the files put back.",
  ),
  messages: t("Tes demandes, et ce que Claude Code y ajoute.", "Your requests, and what Claude Code adds to them."),
  answers: t("Textes, réflexion et commandes écrites.", "Texts, thinking and commands written."),
  results: t("Fichiers lus, sorties de commandes, pages web.", "Files read, command outputs, web pages."),
  waste: t("Résultats remplacés, en échec, ou gros et anciens.", "Results replaced, failed, or large and old."),
});

const wasteReasons = ({ t }: Locale): Record<Waste, string> => ({
  repeated: t("refait depuis : cette version est dépassée", "done again since: this version is outdated"),
  failed: t("commande en échec", "failed command"),
  old: t("gros résultat, plus de 2 messages en arrière", "large result, over 2 messages ago"),
});

/** The /compact command that keeps what matters and names what can be forgotten. */
function compactCommand(useless: ContextItem[], { t }: Locale): string {
  const kinds = new Set(useless.map((i) => i.waste));
  const forget = [
    kinds.has("repeated") && t("les fichiers et commandes refaits depuis", "files and commands done again since"),
    kinds.has("failed") && t("les commandes en échec", "failed commands"),
    kinds.has("old") && t("les anciennes sorties longues", "old long outputs"),
  ]
    .filter(Boolean)
    .join(", ");
  return t(
    `/compact garde les décisions, les fichiers modifiés et ce qui reste à faire ; oublie ${forget}`,
    `/compact keep the decisions, the changed files and what is left to do; forget ${forget}`,
  );
}

function Content({ state, max }: { state: ContextState; max: number | null }) {
  const l = useLocale();
  const { t } = l;
  const [names, notes] = [partNames(l), partNotes(l)];
  const parts = splitWaste(state.sizes, state.waste).filter(([, tokens]) => tokens >= 1);
  const full = max && share(state.total, max, l);
  return (
    <Section
      title={t("Ce que Claude relit à chaque étape", "What Claude reads again at every step")}
      note={
        max
          ? t(
              `La barre pleine correspond à ${count(max, l)} tokens : c'est vers là que Claude Code a résumé tes conversations avec ce modèle.`,
              `The full bar is ${count(max, l)} tokens: around there, Claude Code summarised your conversations with this model.`,
            )
          : t(
              "Aucun résumé automatique vu ici avec ce modèle : la limite réelle n'est pas connue. La commande /context la donne.",
              "No automatic summary seen here with this model: the real limit is not known. The /context command gives it.",
            )
      }
    >
      <p className="big">
        {count(state.total, l)} tokens {max !== null && <small className="muted">{t(`${full} remplis`, `${full} full`)}</small>}
      </p>
      <ContextBar state={state} max={max} />
      <ul className="context-parts">
        {parts.map(([part, tokens]) => (
          <li key={part}>
            <i className={`key part-${part}`} />
            <span>
              <strong>{names[part]}</strong>
              <small className="muted">{notes[part]}</small>
            </span>
            <span className="num">{count(Math.round(tokens), l)}</span>
            <span className="num muted">{share(tokens, state.total, l)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const CommandStep = ({ title, command }: { title: string; command: string }) => (
  <li>
    <strong>{title}</strong>
    <div className="row command">
      <code>{command}</code>
      <Copy text={command} />
    </div>
  </li>
);

/** What to type when a good part of the window no longer helps. */
function Cleaning({ waste, useless }: { waste: number; useless: ContextItem[] }) {
  const l = useLocale();
  const { t } = l;
  const size = count(waste, l);
  return (
    <Section
      title={t(`Environ ${size} tokens t'encombrent pour rien`, `About ${size} tokens clutter it for nothing`)}
      note={t(
        "Ils sont relus à chaque étape, donc payés à chaque fois. Choisis selon ce que tu vas faire :",
        "They are read again at every step, so paid for every time. Choose according to what comes next:",
      )}
    >
      <ol className="loop">
        <CommandStep title={t("Tu continues le même sujet", "You carry on with the same topic")} command={compactCommand(useless, l)} />
        <CommandStep title={t("Tu changes de sujet", "You change topic")} command="/clear" />
      </ol>
    </Section>
  );
}

function NoClutter() {
  const { t } = useLocale();
  return (
    <Section title={t("Rien d'encombrant", "No clutter")}>
      <p className="muted">
        {t("Presque tout ce qui est dans la conversation peut encore servir.", "Almost everything in the conversation may still help.")}
      </p>
    </Section>
  );
}

/** The results that take the most room; only the useless ones at first, when there is something to clean. */
function LargestResults({ items, clean }: { items: ContextItem[]; clean: boolean }) {
  const l = useLocale();
  const { t } = l;
  const [all, setAll] = useState(false);
  const reasons = wasteReasons(l);
  const onlyUseless = clean && !all;
  const listed = onlyUseless ? items.filter((i) => i.waste) : items;
  if (!listed.length) return null;
  const more = listed.length - SHOWN_ITEMS;
  return (
    <Section
      title={onlyUseless ? t("Ce qui encombre", "The clutter") : t("Les plus gros résultats", "The largest results")}
      tools={
        clean && (
          <button type="button" className="small" onClick={() => setAll(!all)}>
            {all ? t("Voir seulement l'inutile", "Only the clutter") : t("Voir tous les résultats", "All results")}
          </button>
        )
      }
    >
      <ul className="rows context-items">
        {listed.slice(0, SHOWN_ITEMS).map(({ call, tokens, waste }) => (
          <li key={call.id}>
            <span className="excerpt">
              <strong>{toolTarget(call.name).tool}</strong> <code title={call.detail}>{call.detail.split("\n")[0]}</code>
              <small className="muted">
                message {call.turn}
                {waste && ` · ${reasons[waste]}`}
              </small>
            </span>
            <strong className="num">{count(Math.round(tokens), l)}</strong>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="muted">{t(`Et ${more} autres.`, `And ${more} more.`)}</p>}
    </Section>
  );
}

/** What fills the context window, what no longer helps, and what to do about it. */
export function Context({ state, max }: { state: ContextState | null; max: number | null }) {
  const l = useLocale();
  const { t } = l;
  if (!state) return <p className="empty">{t("Rien à mesurer pour l'instant.", "Nothing to measure yet.")}</p>;
  const clean = worthCleaning(state);
  return (
    <div className="page">
      <Content state={state} max={max} />
      {clean ? <Cleaning waste={state.waste} useless={state.items.filter((i) => i.waste)} /> : <NoClutter />}
      <LargestResults items={state.items} clean={clean} />
      <Section title={t("Comment elle s'est remplie", "How it filled up")}>
        <ContextGrowth state={state} names={partNames(l)} />
      </Section>
      <p className="muted">
        {t(
          "Le total est exact. La répartition est une estimation, et « sans doute inutile » un repère : Claude peut encore avoir besoin d'un ancien résultat.",
          'The total is exact. The breakdown is an estimate, and "probably useless" is a hint: Claude may still need an old result.',
        )}
      </p>
    </div>
  );
}
