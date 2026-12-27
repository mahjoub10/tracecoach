/** Figures behind the verdict: norms, models, conversations and configuration. */
import type { ConfigView, Metric, ModelAdvice, Report, SessionRow } from "../../../src/shared/types";
import { ago, capital, homePath, price } from "../format";
import { useLocale } from "../hooks";
import { Badge, Facts, LinkButton, Section, Table } from "./ui";

function Norms({ metrics }: { metrics: Metric[] }) {
  const { t } = useLocale();
  return (
    <Section
      title={t("Mesures", "Measures")}
      note={t(
        "Seule la norme marquée « Anthropic » est officielle. Les autres sont des repères choisis pour cet outil.",
        'Only the norm marked "Anthropic" is official. The others are markers chosen for this tool.',
      )}
    >
      <Table head={[t("Mesure", "Measure"), t("Toi", "You"), t("Norme", "Norm"), t("Résultat", "Result")]}>
        {metrics.map((m) => (
          <tr key={m.id}>
            <td>
              {m.label}
              <div className="muted">{m.domain}</div>
            </td>
            <td>
              <strong>{m.value}</strong>
            </td>
            <td className="muted">
              {m.norm}
              {m.official && " (Anthropic)"}
            </td>
            <td>
              <Badge status={m.status} />
            </td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

/** The model that would have been enough, for each kind of message. */
function Models({ models }: { models: ModelAdvice[] }) {
  const l = useLocale();
  const { t } = l;
  return (
    <Section
      title={t("Quel modèle pour quelle tâche", "Which model for which task")}
      note={t(
        "Ouvre un type pour voir tes messages. Le classement compte les outils utilisés : il ne mesure pas la difficulté réelle.",
        "Open a kind to see your messages. It counts the tools used: it does not measure the real difficulty.",
      )}
    >
      <Table
        head={[
          t("Type de message", "Kind of message"),
          ["Messages", "num"],
          [t("Payé", "Paid"), "num"],
          t("Modèle conseillé", "Suggested model"),
          [t("Prix estimé", "Estimated price"), "num"],
        ]}
      >
        {models.map((r) => (
          <tr key={r.task}>
            <td>
              <details>
                <summary>{r.task}</summary>
                <p className="muted">{r.reason}</p>
                <ul>
                  {r.examples.map((e, i) => (
                    <li key={i}>
                      « {e.text} » {price(e.cost, l)}
                      {r.advice !== "opus" && ` → ${price(e.estimate, l)}`}
                    </li>
                  ))}
                </ul>
              </details>
            </td>
            <td className="num">{r.messages}</td>
            <td className="num">{price(r.cost, l)}</td>
            <td>
              <strong>{capital(r.advice)}</strong>
            </td>
            <td className="num">{price(r.estimate, l)}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

function Conversations({ sessions, onOpen }: { sessions: SessionRow[]; onOpen: (session: string) => void }) {
  const l = useLocale();
  const { t } = l;
  return (
    <Section title={t("Conversations, de la plus chère à la moins chère", "Conversations, most expensive first")}>
      <Table head={["Conversation", t("Résultat", "Result"), t("À regarder", "To look at"), [t("Coût", "Cost"), "num"]]}>
        {sessions.map((r) => (
          <tr key={r.key}>
            <td className="name">
              <LinkButton onClick={() => onOpen(r.key)}>{r.title || t("Sans titre", "Untitled")}</LinkButton>
              <div className="muted">{ago(r.modified * 1000, l)}</div>
            </td>
            <td>
              <Badge status={r.verdict} />
            </td>
            <td className="muted">{r.problems.join(" ; ") || "—"}</td>
            <td className="num">{price(r.cost, l)}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

const MAX_SKILLS = 6;

function Setup({ config }: { config: ConfigView }) {
  const { t } = useLocale();
  const names = (items: string[]) => (items.length ? items.join(", ") : t("aucun", "none"));
  const rows: [string, string][] = [
    [t("Dossier", "Folder"), homePath(config.cwd)],
    [
      t("CLAUDE.md chargés", "CLAUDE.md loaded"),
      names(Object.entries(config.claudeMd).map(([p, n]) => t(`${homePath(p)} (${n} lignes)`, `${homePath(p)} (${n} lines)`))),
    ],
    [t("Notes de mémoire", "Memory notes"), String(config.memories)],
    [
      "Skills",
      config.skills.length > MAX_SKILLS
        ? t(`${config.skills.length} installés`, `${config.skills.length} installed`)
        : names(config.skills),
    ],
    [t("Sous-agents", "Sub-agents"), names(Object.entries(config.agents).map(([n, m]) => `${n} (${m})`))],
    [t("Serveurs MCP", "MCP servers"), names(config.mcp)],
    ["Hooks", names(config.hooks)],
    ["Permissions", t(`${config.allow} autorisées, ${config.deny} refusées`, `${config.allow} allowed, ${config.deny} denied`)],
  ];
  return (
    <Section title={t("Ta configuration", "Your configuration")}>
      <Facts rows={rows} />
    </Section>
  );
}

export const Measures = ({ report, onOpen }: { report: Report; onOpen: (session: string) => void }) => (
  <>
    <Norms metrics={report.metrics} />
    {report.models.length > 0 && <Models models={report.models} />}
    {report.sessions.length > 0 && <Conversations sessions={report.sessions} onOpen={onOpen} />}
    <Setup config={report.config} />
  </>
);
