/** What a tool call received and gave back: the start of it in the panel, and all of it in a window or a tab. */
import { useCallback, useState } from "react";
import type { Locale } from "../../../src/shared/locale";
import type { CallText as Content } from "../../../src/shared/types";
import { api } from "../api";
import { useLoad, useLocale } from "../hooks";
import { excerpt, linesOf } from "../logic/excerpt";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { Copy, ErrorText, Pending } from "./ui";

const SHORT = { lines: 8, length: 500 };

/** Names a reader understands; the others are shown as they are. */
function fieldName(name: string, { t }: Locale): string {
  const names: Record<string, string> = {
    command: t("Commande", "Command"),
    file_path: t("Fichier", "File"),
    old_string: t("Avant", "Before"),
    new_string: t("Après", "After"),
    content: t("Contenu", "Content"),
    prompt: t("Demande", "Request"),
    pattern: t("Texte cherché", "Text looked for"),
    query: t("Recherche", "Search"),
    url: t("Adresse", "Address"),
  };
  return Object.hasOwn(names, name) ? names[name]! : name;
}

/** `ended` changes when the output arrives. */
export function useCallText(sessionKey: string, id: string, ended: boolean) {
  return useLoad(useCallback(() => api.call(sessionKey, id), [sessionKey, id, ended]));
}

function outputOf({ output, images }: Content, { t }: Locale): string {
  const pictures = images ? t(`[${images} image(s), non affichée(s)]`, `[${images} picture(s), not shown]`) : "";
  if (output === null) return t("Pas encore de sortie.", "No output yet.");
  return [output, pictures].filter(Boolean).join("\n") || t("Terminé sans rien afficher.", "Finished without any output.");
}

/** Everything, each part with its copy button. */
export function FullCall({ content }: { content: Content }) {
  const l = useLocale();
  const { t } = l;
  const block = (title: string, text: string, key = title) => (
    <section key={key} className="call-block">
      <div className="row">
        <h4>{title}</h4>
        <span className="muted">
          {t(`${linesOf(text)} ligne${linesOf(text) > 1 ? "s" : ""}`, `${linesOf(text)} line${linesOf(text) === 1 ? "" : "s"}`)}
        </span>
        <span className="spacer" />
        <Copy text={text} />
      </div>
      <pre>{text}</pre>
    </section>
  );
  return (
    <>
      <h3>{t("Entrée", "Input")}</h3>
      {content.input.length ? (
        content.input.map(({ name, text }) => block(fieldName(name, l), text, name))
      ) : (
        <p className="muted">{t("Aucun paramètre.", "No parameter.")}</p>
      )}
      <h3>{t("Sortie", "Output")}</h3>
      {block(
        content.error
          ? t("Ce que Claude a reçu (échec)", "What Claude received (failure)")
          : t("Ce que Claude a reçu", "What Claude received"),
        outputOf(content, l),
      )}
    </>
  );
}

interface Props {
  sessionKey: string;
  id: string;
  title: string;
  /** Time, duration and price. */
  facts: string;
  ended: boolean;
}

function CallWindow({
  content,
  href,
  title,
  facts,
  onClose,
}: Pick<Props, "title" | "facts"> & { content: Content; href: string; onClose: () => void }) {
  const { t } = useLocale();
  return (
    <Modal label={title} className="call-window" onClose={onClose}>
      <header className="row">
        <h2>{title}</h2>
        <span className="muted">{facts}</span>
        <span className="spacer" />
        <a className="button small" href={href} target="_blank" rel="noreferrer">
          <Icon name="tab" />
          {t("Ouvrir dans un onglet", "Open in a tab")}
        </a>
        <form method="dialog">
          <button type="submit" className="round" aria-label={t("Fermer", "Close")}>
            <Icon name="close" />
          </button>
        </form>
      </header>
      <div className="call-body">
        <FullCall content={content} />
      </div>
    </Modal>
  );
}

/** Start of the input and of the output, under a step. */
export function CallPreview(props: Props) {
  const { sessionKey, id, ended } = props;
  const l = useLocale();
  const { t } = l;
  const { data, error, reload } = useCallText(sessionKey, id, ended);
  const [large, setLarge] = useState(false);
  if (!data)
    return (
      <Pending error={error} onRetry={reload}>
        {t("Lecture…", "Reading…")}
      </Pending>
    );
  const output = outputOf(data, l);
  const parts = data.input.map(({ name, text }) => ({ name, label: fieldName(name, l), ...excerpt(text, SHORT.lines, SHORT.length) }));
  const result = excerpt(output, SHORT.lines, SHORT.length);
  const whole = result.whole && parts.every((part) => part.whole);
  return (
    <div className="call-preview">
      <h4>{t("Entrée", "Input")}</h4>
      {parts.map(({ name, label, text, whole }) => (
        <div key={name}>
          {parts.length > 1 && <small className="muted">{label}</small>}
          <pre>{whole ? text : `${text} …`}</pre>
        </div>
      ))}
      <h4>{t("Sortie", "Output")}</h4>
      <pre className={data.error ? "failed" : ""}>{result.whole ? result.text : `${result.text} …`}</pre>
      <ErrorText>{error}</ErrorText>
      <button type="button" className={whole ? "small" : "small primary"} onClick={() => setLarge(true)}>
        <Icon name="expand" />
        {result.whole
          ? whole
            ? t("Agrandir", "Enlarge")
            : t("Tout voir", "See everything")
          : t(`Tout voir (sortie : ${linesOf(output)} lignes)`, `See everything (output: ${linesOf(output)} lines)`)}
      </button>
      {large && (
        <CallWindow
          {...props}
          content={data}
          href={`?${new URLSearchParams({ view: "call", session: sessionKey, call: id })}`}
          onClose={() => setLarge(false)}
        />
      )}
    </div>
  );
}
