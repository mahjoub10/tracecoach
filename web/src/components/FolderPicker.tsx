/** Chooses the project where Claude starts: a recent one, or any folder of the computer. */
import { useCallback, useState } from "react";
import { api } from "../api";
import { basename, homePath } from "../format";
import { useLoad, useLocale } from "../hooks";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { ErrorText } from "./ui";

const MAX_RECENT = 6;

interface Props {
  /** Folder shown first. */
  folder: string;
  onChoose: (folder: string) => void;
  onClose: () => void;
}

export function FolderPicker({ folder, onChoose, onClose }: Props) {
  const { t } = useLocale();
  const [path, setPath] = useState(folder);
  const [query, setQuery] = useState("");
  // A folder deleted since then opens the home folder instead.
  const { data, error, loading } = useLoad(useCallback(() => api.folders(path).catch(() => api.folders("~")), [path]));
  const go = (next: string) => {
    setQuery("");
    setPath(next);
  };
  const choose = (chosen: string) => {
    onChoose(chosen);
    onClose();
  };
  const shown = data?.folders.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  return (
    <Modal label={t("Choisir le dossier du projet", "Choose the project folder")} className="folders" onClose={onClose}>
      <header className="row">
        <h2>{t("Dans quel projet lancer Claude ?", "In which project should Claude start?")}</h2>
        <span className="spacer" />
        <button type="button" className="round" aria-label={t("Fermer", "Close")} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {data && data.recent.length > 0 && (
        <>
          <h3>{t("Récents", "Recent")}</h3>
          <div className="row">
            {data.recent.slice(0, MAX_RECENT).map((f) => (
              <button key={f} type="button" className="small" title={homePath(f)} onClick={() => choose(f)}>
                <Icon name="folder" />
                {homePath(f) === "~" ? t("Dossier personnel", "Home folder") : basename(f)}
              </button>
            ))}
          </div>
        </>
      )}
      <h3>{t("Parcourir", "Browse")}</h3>
      <div className="row folder-path">
        <button type="button" className="small" disabled={!data?.parent} onClick={() => data?.parent && go(data.parent)}>
          ↑ {t("Dossier parent", "Parent folder")}
        </button>
        <code>{data ? homePath(data.path) : "…"}</code>
      </div>
      <input
        aria-label={t("Filtrer les dossiers", "Filter the folders")}
        placeholder={t("Filtrer…", "Filter…")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ErrorText>{error}</ErrorText>
      <ul className={loading ? "stale" : ""}>
        {shown.map((f) => (
          <li key={f.path}>
            <button type="button" onClick={() => go(f.path)}>
              <Icon name="folder" />
              <span className="excerpt">{f.name}</span>
              {f.project && <span className="tag">{t("projet", "project")}</span>}
            </button>
          </li>
        ))}
      </ul>
      {data && !shown.length && <p className="muted">{t("Aucun sous-dossier.", "No sub-folder.")}</p>}
      <footer className="row">
        <span className="muted">
          {data &&
            (data.memory
              ? t("Claude lira le CLAUDE.md de ce projet.", "Claude will read the CLAUDE.md of this project.")
              : t("Pas de CLAUDE.md directement dans ce dossier.", "No CLAUDE.md directly in this folder."))}
        </span>
        <span className="spacer" />
        <button type="button" className="primary" disabled={!data || loading} onClick={() => data && choose(data.path)}>
          {data ? t(`Choisir « ${basename(data.path)} »`, `Choose "${basename(data.path)}"`) : t("Choisir", "Choose")}
        </button>
      </footer>
    </Modal>
  );
}
