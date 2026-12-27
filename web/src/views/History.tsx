import { useCallback, useEffect, useState } from "react";
import type { Comparison, SearchHit, SessionInfo } from "../../../src/shared/types";
import { api, errorText } from "../api";
import { ComparisonChart, headline } from "../components/Comparisons";
import { Copy, ErrorText, LinkButton, Page, Section } from "../components/ui";
import { ago, homePath } from "../format";
import { useLoad, useLocale } from "../hooks";

const SHOWN = 40;
const MIN_LETTERS = 2;
/** Time without typing before searching. */
const TYPING_MS = 250;

type Open = (session: string) => void;

/** Without accents nor capitals. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Puts the searched words forward, accents ignored. */
function Marked({ text, query }: { text: string; query: string }) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return text
    .split(/([\p{L}\p{N}_-]+)/u)
    .map((part, i) => (words.some((w) => fold(part).includes(w)) ? <mark key={i}>{part}</mark> : part));
}

/** Searches while typing. `hits` is null while the answer is awaited. */
function useSearch(words: string): { hits: SearchHit[] | null; error: string } {
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setHits(null);
    setError("");
    if (words.length < MIN_LETTERS) return;
    let current = true;
    const search = () =>
      api.search(words).then(
        (found) => current && setHits(found),
        (e) => current && setError(errorText(e)),
      );
    const timer = setTimeout(search, TYPING_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [words]);
  return { hits, error };
}

function Hit({ hit, words, onOpen }: { hit: SearchHit; words: string; onOpen: Open }) {
  const l = useLocale();
  const { t } = l;
  const who = { you: t("Toi", "You"), claude: "Claude", tool: t("Outil", "Tool") };
  return (
    <article className="hit">
      <div className="row">
        <LinkButton onClick={() => onOpen(hit.key)}>
          <strong>{hit.title || t("Sans titre", "Untitled")}</strong>
        </LinkButton>
        <span className="muted">
          {homePath(hit.cwd)}, {ago(hit.modified * 1000, l)}
        </span>
        <span className="spacer" />
        <Copy text={hit.resume} label={t("Copier la commande de reprise", "Copy the resume command")} />
      </div>
      <ul>
        {hit.matches.map((m, i) => (
          <li key={i}>
            <span className="tag">{who[m.who]}</span> <Marked text={m.text} query={words} />
          </li>
        ))}
      </ul>
    </article>
  );
}

function Results({ hits, words, onOpen }: { hits: SearchHit[] | null; words: string; onOpen: Open }) {
  const { t } = useLocale();
  return (
    <>
      <p className="muted" role="status">
        {hits ? `${hits.length} conversation(s)` : t("Recherche…", "Searching…")}
      </p>
      {hits?.map((hit) => (
        <Hit key={hit.key} hit={hit} words={words} onOpen={onOpen} />
      ))}
    </>
  );
}

/** Questions asked again after an improvement, the latest one unfolded. */
function Replayed({ comparisons, onOpen }: { comparisons: Comparison[]; onOpen: Open }) {
  const l = useLocale();
  return (
    <Section title={l.t("Questions rejouées : avant et après", "Questions asked again: before and after")}>
      {comparisons.map((c, i) => (
        <details key={`${c.source} ${c.turn}`} open={i === 0}>
          <summary>
            <strong>{headline(c, l)}</strong> <span className="muted">{c.question}</span>
          </summary>
          <ComparisonChart comparison={c} onOpen={onOpen} />
        </details>
      ))}
    </Section>
  );
}

interface AllSessionsProps {
  sessions: SessionInfo[];
  /** Every one, not only the latest. */
  all: boolean;
  onAll: () => void;
  onOpen: Open;
}

function AllSessions({ sessions, all, onAll, onOpen }: AllSessionsProps) {
  const l = useLocale();
  const { t } = l;
  return (
    <ul className="rows">
      {(all ? sessions : sessions.slice(0, SHOWN)).map((s) => (
        <li key={s.key}>
          <button type="button" onClick={() => onOpen(s.key)}>
            <span className="excerpt">
              <strong>{s.title || t("Sans titre", "Untitled")}</strong> <span className="muted">{homePath(s.cwd)}</span>
            </span>
            <span className="muted">{ago(s.modified * 1000, l)}</span>
          </button>
        </li>
      ))}
      {!all && sessions.length > SHOWN && (
        <li>
          <LinkButton onClick={onAll}>{t(`Voir les ${sessions.length}`, `See all ${sessions.length}`)}</LinkButton>
        </li>
      )}
    </ul>
  );
}

/** Finds an old conversation, by its title or by what was said in it. */
export function History({ sessions, initial, onOpen }: { sessions: SessionInfo[]; initial: string; onOpen: Open }) {
  const { t } = useLocale();
  const [query, setQuery] = useState(initial);
  const [all, setAll] = useState(false);
  const words = query.trim();
  const { hits, error } = useSearch(words);
  const { data: comparisons } = useLoad(useCallback(() => api.comparisons(null), []));
  useEffect(() => setQuery(initial), [initial]);

  return (
    <Page
      title={t("Historique", "History")}
      intro={t(
        "Cherche dans tout ce qui a été dit ou lancé, puis reprends la conversation dans ton terminal.",
        "Search everything that was said or run, then resume the conversation in your terminal.",
      )}
    >
      <input
        type="search"
        className="search"
        autoFocus
        aria-label={t("Rechercher", "Search")}
        placeholder={t("Un mot, une commande, un fichier…", "A word, a command, a file…")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ErrorText>{error}</ErrorText>
      {words.length >= MIN_LETTERS ? (
        <Results hits={hits} words={words} onOpen={onOpen} />
      ) : (
        <>
          {comparisons && comparisons.length > 0 && <Replayed comparisons={comparisons} onOpen={onOpen} />}
          <AllSessions sessions={sessions} all={all} onAll={() => setAll(true)} onOpen={onOpen} />
        </>
      )}
    </Page>
  );
}
