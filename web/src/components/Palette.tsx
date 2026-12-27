import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../src/shared/locale";
import type { SessionInfo } from "../../../src/shared/types";
import { ago, homePath } from "../format";
import { useLocale } from "../hooks";
import { Icon, type IconName } from "./Icon";
import { Modal } from "./Modal";

export interface Command {
  id: string;
  icon: IconName;
  label: string;
  run: () => void;
}

interface PaletteProps {
  views: Command[];
  sessions: SessionInfo[];
  onOpen: (session: string) => void;
  onSearch: (query: string) => void;
  onClose: () => void;
  /** Only the conversations: to choose one among many. */
  picker?: boolean;
  current?: string | null;
}

/** A line of the palette. */
interface Choice extends Command {
  note?: string;
  folder?: string;
}

/** Conversations shown: among many when choosing one, a few otherwise. */
const SHOWN = { picker: 100, palette: 8 };

/** Whether a text holds every word typed. */
function matcher(query: string): (text: string) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (text) => words.every((w) => text.toLowerCase().includes(w));
}

const matchingViews = (views: Command[], query: string): Choice[] => {
  const match = matcher(query);
  return views.filter((v) => match(v.label));
};

interface SessionOptions {
  l: Locale;
  picker: boolean;
  current?: string | null;
  onOpen: (session: string) => void;
}

function matchingSessions(sessions: SessionInfo[], query: string, { l, picker, current, onOpen }: SessionOptions): Choice[] {
  const { t } = l;
  const match = matcher(query);
  return sessions
    .filter((s) => match(`${s.title} ${s.cwd}`))
    .slice(0, picker ? SHOWN.picker : SHOWN.palette)
    .map((s) => ({
      id: s.key,
      icon: "live",
      label: s.title || t("Sans titre", "Untitled"),
      note: `${s.key === current ? t("affichée · ", "shown · ") : ""}${ago(s.modified * 1000, l)}`,
      folder: picker ? homePath(s.cwd) : undefined,
      run: () => onOpen(s.key),
    }));
}

/** Last line: look for these words in what was said. */
function searchCommand(query: string, { t }: Locale, onSearch: (query: string) => void): Choice[] {
  const words = query.trim();
  if (words.length < 2) return [];
  const label = t(`Chercher « ${words} » dans les conversations`, `Search "${words}" in the conversations`);
  return [{ id: "search", icon: "search", label, run: () => onSearch(words) }];
}

/** Cmd/Ctrl + K: go anywhere, open a conversation, or search in all of them. */
export function Palette({ views, sessions, onOpen, onSearch, onClose, picker = false, current }: PaletteProps) {
  const l = useLocale();
  const { t } = l;
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = useMemo(
    () => [
      ...matchingViews(views, query),
      ...matchingSessions(sessions, query, { l, picker, current, onOpen }),
      ...searchCommand(query, l, onSearch),
    ],
    [query, views, sessions, l, onOpen, onSearch, picker, current],
  );
  const list = useRef<HTMLUListElement>(null);
  const label = picker ? t("Choisir une conversation", "Choose a conversation") : t("Aller à", "Go to");
  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") run(found[at]);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const next = (at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % (found.length || 1);
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  return (
    <Modal label={label} className="palette" onClose={onClose}>
      <input
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={found[at] ? `go-${at}` : undefined}
        aria-label={label}
        placeholder={
          picker
            ? t("Titre ou dossier de la conversation…", "Title or folder of the conversation…")
            : t("Une vue, une conversation, un mot…", "A view, a conversation, a word…")
        }
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={onKey}
      />
      <ul ref={list} role="listbox" id="palette-list" aria-label={t("Résultats", "Results")}>
        {found.map((c, i) => (
          <li key={c.id} id={`go-${i}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => run(c)}>
            <Icon name={c.icon} />
            <span className="excerpt">
              {c.label}
              {c.folder && <small className="muted">{c.folder}</small>}
            </span>
            <span className="muted nowrap">{c.note}</span>
          </li>
        ))}
      </ul>
      {!found.length && <p className="empty">{t("Rien ne correspond.", "Nothing matches.")}</p>}
    </Modal>
  );
}
