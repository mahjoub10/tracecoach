import type { Locale } from "../../../src/shared/locale";
import { count, duration, price } from "../format";
import { useLocale } from "../hooks";
import { type GraphNode, nodeTitle } from "../logic/nodes";
import { type Answer, type Call, elapsed, MAIN, type Session } from "../logic/session";
import { Icon } from "./Icon";
import { Step } from "./Step";
import { Facts } from "./ui";

const SHOWN_STEPS = 25;

type Fact = [label: string, value: string];

const isTool = (node: GraphNode) => node.callIds.length > 0;

/** Calls behind a card; every call when none is chosen. */
function callsOf(session: Session, node: GraphNode | undefined): Call[] {
  if (!node) return [...session.calls.values()];
  if (node.kind === "agent") return [...session.calls.values()].filter((c) => c.agent === node.agent);
  return node.callIds.flatMap((id) => session.calls.get(id) ?? []);
}

/** Answers of the model behind a card: all those of an agent, or those of one of its models. */
function answersOf(session: Session, node: GraphNode): Answer[] {
  return [...session.answers.values()].filter((a) => a.agent === node.agent && (!node.model || a.model === node.model));
}

function toolFacts(node: GraphNode, calls: Call[], l: Locale): Fact[] {
  const { t } = l;
  const times = calls.map(elapsed).filter((time) => time !== null);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const longest = times.reduce((a, b) => Math.max(a, b), 0);
  return [
    [t("Appels", "Calls"), String(calls.length)],
    [t("Échecs", "Failures"), String(node.errors)],
    [t("Coût estimé", "Estimated cost"), price(node.cost, l)],
    [t("Durée moyenne", "Average duration"), times.length ? duration(Math.round(mean), l) : "—"],
    [t("Durée maximale", "Longest duration"), times.length ? duration(longest, l) : "—"],
  ];
}

function modelFacts(node: GraphNode, answers: Answer[], l: Locale): Fact[] {
  const { t } = l;
  const total = (key: "context" | "cached" | "output") =>
    count(
      answers.reduce((n, a) => n + a[key], 0),
      l,
    );
  return [
    [t("Réponses", "Answers"), String(answers.length)],
    [t("Coût estimé", "Estimated cost"), price(node.cost, l)],
    [t("Tokens lus", "Tokens read"), total("context")],
    [t("dont cache", "of which cache"), total("cached")],
    [t("Tokens écrits", "Tokens written"), total("output")],
  ];
}

function factsOf(session: Session, node: GraphNode, calls: Call[], l: Locale): Fact[] {
  if (isTool(node)) return toolFacts(node, calls, l);
  if (node.kind === "user") return [["Messages", String(node.count)]];
  return modelFacts(node, answersOf(session, node), l);
}

/** Full texts of an agent or a model, only shown when the user asked for them. */
function textsOf(session: Session, node: GraphNode, { t }: Locale): [label: string, text: string | undefined][] {
  if (node.kind === "llm") return [[t("Dernière réponse", "Last answer"), answersOf(session, node).at(-1)?.text]];
  return [[t("Demande", "Request"), session.agents.get(node.agent)?.text]];
}

interface Props {
  session: Session;
  sessionKey: string;
  node: GraphNode | undefined;
  /** Call looked for in a list, shown before the others. */
  call?: Call;
  costs: Map<string, number | null>;
  showContent: boolean;
  /** Back to the latest steps. */
  onClose: () => void;
}

/** Details of a card of the graph, or the latest steps when none is chosen. */
export function Inspector({ session, sessionKey, node, call, costs, showContent, onClose }: Props) {
  const l = useLocale();
  const { t } = l;
  const calls = callsOf(session, node);
  const texts = node && showContent && !isTool(node) ? textsOf(session, node, l) : [];
  const latest = t("Dernières étapes", "Latest steps");
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>{node ? nodeTitle(node, l) : latest}</h2>
        {node && (
          <button type="button" className="small" onClick={onClose}>
            <Icon name="close" />
            {t("Fermer le détail", "Close details")}
          </button>
        )}
      </header>
      {node ? (
        <Facts rows={factsOf(session, node, calls, l)} />
      ) : (
        <p className="muted">
          {t(
            "Clique sur une carte du graphe pour voir son détail, ou sur une étape pour voir son entrée et sa sortie.",
            "Click a card of the graph to see its details, or a step to see its input and output.",
          )}
        </p>
      )}
      {call && (
        <>
          <h3>{t("Appel choisi", "Chosen call")}</h3>
          <ul>
            <Step key={call.id} sessionKey={sessionKey} call={call} cost={costs.get(call.id) ?? null} unfolded />
          </ul>
          <h3>{latest}</h3>
        </>
      )}
      {texts.map(
        ([label, text]) =>
          text && (
            <div key={label}>
              <h3>{label}</h3>
              <pre>{text}</pre>
            </div>
          ),
      )}
      {!call && node?.kind === "agent" && calls.length > 0 && <h3>{latest}</h3>}
      {calls.length > 0 && (
        <ul>
          {calls
            .slice(-SHOWN_STEPS)
            .reverse()
            .map((c, i) => (
              <Step
                key={c.id}
                sessionKey={sessionKey}
                unfolded={showContent && !call && i === 0 && node !== undefined && isTool(node)}
                call={c}
                cost={costs.get(c.id) ?? null}
                agent={!node && c.agent !== MAIN ? session.agents.get(c.agent)?.type : undefined}
              />
            ))}
        </ul>
      )}
    </section>
  );
}
