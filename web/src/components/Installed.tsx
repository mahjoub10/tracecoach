/** Improvements already accepted, and what changed since. */
import type { ImprovementList, Metric } from "../../../src/shared/types";
import { useLocale } from "../hooks";
import { Badge, Section, Table } from "./ui";

export function Installed({
  data,
  busy,
  onUndo,
  onTry,
}: {
  data: ImprovementList;
  busy: boolean;
  onUndo: (id: string, action: string) => void;
  onTry: (id: string) => void;
}) {
  const l = useLocale();
  const { t } = l;
  const state = {
    active: ["good", t("En place", "In place")],
    edited: ["good", t("En place, modifié par toi", "In place, changed by you")],
    missing: ["bad", t("Absent", "Missing")],
  } as const;
  const side = (metric: Metric | null) =>
    metric ? (
      <Badge status={metric.status} label={metric.value} />
    ) : (
      <span className="muted">{t("pas encore de mesure", "no measure yet")}</span>
    );
  if (!data.entries.length)
    return (
      <p className="empty">
        {t(
          "Rien d'installé pour l'instant. Les corrections acceptées apparaîtront ici, avec leur effet, et pourront être annulées.",
          "Nothing installed yet. Accepted fixes will show up here, with their effect, and can be undone.",
        )}
      </p>
    );
  return (
    <>
      <Section
        title={t("Améliorations acceptées", "Accepted improvements")}
        note={t(
          "Elles s'appliquent aux nouvelles conversations : redémarre Claude Code. « Essayer » lance le sous-agent avec Haiku, te demande avant chaque action, et consomme un peu de ton quota.",
          'They apply to new conversations: restart Claude Code. "Try" runs the sub-agent with Haiku, asks you before each action, and uses a little of your quota.',
        )}
      >
        <Table head={["Action", t("Où", "Where"), t("Contrôle", "Check"), ""]}>
          {data.entries.map((e) => (
            <tr key={e.id}>
              <td>{e.action}</td>
              <td>
                <code>{e.path ?? "claude mcp"}</code>
              </td>
              <td>
                <Badge status={state[e.status][0]} label={state[e.status][1]} />
              </td>
              <td>
                <div className="row">
                  {e.agent && e.status !== "missing" && (
                    <button type="button" className="small" disabled={busy} onClick={() => onTry(e.id)}>
                      {t("Essayer", "Try")}
                    </button>
                  )}
                  <button type="button" className="small" disabled={busy} onClick={() => onUndo(e.id, e.action)}>
                    {t("Annuler", "Undo")}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Section>
      {data.effect && (
        <Section title={t("Avant et après", "Before and after")}>
          {data.effect.after === 0 ? (
            <p>
              {t(
                "Aucune nouvelle conversation depuis la première amélioration. Travaille normalement : la comparaison apparaîtra ici.",
                "No new conversation since the first improvement. Work as usual: the comparison will show up here.",
              )}
            </p>
          ) : (
            <Table
              head={[
                t("Mesure", "Measure"),
                t(`Avant (${data.effect.before} conversations)`, `Before (${data.effect.before} conversations)`),
                t(`Après (${data.effect.after})`, `After (${data.effect.after})`),
              ]}
            >
              {data.effect.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.label}</td>
                  <td>{side(r.before)}</td>
                  <td>{side(r.after)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Section>
      )}
    </>
  );
}
