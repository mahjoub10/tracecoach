import type { Locale } from "../../../src/shared/locale";
import type { FindingKind, PlannedFinding } from "../../../src/shared/types";
import { price } from "../format";
import { useLocale } from "../hooks";
import { Copy, LevelBadge } from "./ui";

const kindLabel = (kind: FindingKind, { t }: Locale): string =>
  ({
    habit: t("habitude", "habit"),
    model: t("modèle", "model"),
    memory: t("mémoire", "memory"),
    subagent: t("sous-agent", "sub-agent"),
    skill: "skill",
    mcp: "MCP",
    hook: "hook",
    setting: t("réglage", "setting"),
  })[kind];

/** Says exactly what "Accept" will change. */
function effectOf({ solution }: PlannedFinding, { t }: Locale): string {
  switch (solution?.mode) {
    case "create":
      return solution.also
        ? t(
            `Accepter crée ${solution.path} et ajoute une ligne à ${solution.also.path}`,
            `Accepting creates ${solution.path} and adds a line to ${solution.also.path}`,
          )
        : t(`Accepter crée ${solution.path}`, `Accepting creates ${solution.path}`);
    case "merge":
      return t(
        `Accepter complète ${solution.path}, sans toucher au reste`,
        `Accepting completes ${solution.path}, without touching the rest`,
      );
    case "rewrite":
      return t(
        `Accepter remplace ${solution.path}, et l'ancien texte est gardé pour annuler`,
        `Accepting replaces ${solution.path}, and the former text is kept to undo it`,
      );
    case "append":
      return t(`Accepter ajoute une ligne à ${solution.path}`, `Accepting adds a line to ${solution.path}`);
    case "mcp":
      return t(`Accepter lance : ${solution.code}`, `Accepting runs: ${solution.code}`);
    default:
      return t("Habitude à prendre : rien à installer", "A habit to build: nothing to install");
  }
}

interface Props {
  finding: PlannedFinding;
  busy: boolean;
  onAccept: () => void;
  onIgnore?: () => void;
}

export function FindingCard({ finding: f, busy, onAccept, onIgnore }: Props) {
  const l = useLocale();
  const { t } = l;
  return (
    <article className="finding">
      <header>
        <LevelBadge level={f.level} />
        <span className="tag">{kindLabel(f.kind, l)}</span>
        {f.kind !== "habit" && <span className="muted">{f.effort}</span>}
        {f.saving !== null && (
          <span className="saving">{t(`jusqu'à ${price(f.saving, l)} économisés`, `up to ${price(f.saving, l)} saved`)}</span>
        )}
      </header>
      <h3>{f.action}</h3>
      <p>
        {f.title}. <span className="muted">{f.evidence}</span>
      </p>
      <p>{f.advice}</p>
      {f.solution && (
        <details>
          <summary>
            {f.solution.path
              ? t("Voir exactement ce qui sera écrit", "See exactly what will be written")
              : t("Voir la commande", "See the command")}
          </summary>
          <div className="row">
            <span className="muted">
              {f.solution.label}
              {f.solution.path && (
                <>
                  {" "}
                  : <code>{f.solution.path}</code>
                </>
              )}
            </span>
            <span className="spacer" />
            <Copy text={f.solution.code} />
          </div>
          <pre>{f.solution.code}</pre>
          {f.solution.also && (
            <>
              <p className="muted">
                {t("Et cette ligne dans ", "And this line in ")}
                <code>{f.solution.also.path}</code>
              </p>
              <pre>{f.solution.also.code}</pre>
            </>
          )}
          <p className="muted">
            {t("Pour vérifier : ", "To check: ")}
            {f.check}
          </p>
        </details>
      )}
      <footer className="row">
        <span className="muted">{effectOf(f, l)}</span>
        <span className="spacer" />
        {onIgnore && (
          <button type="button" disabled={busy} onClick={onIgnore}>
            {t("Ignorer", "Ignore")}
          </button>
        )}
        {f.id && (
          <button type="button" className="primary" disabled={busy} onClick={onAccept}>
            {t("Accepter", "Accept")}
          </button>
        )}
      </footer>
    </article>
  );
}
