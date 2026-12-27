import { useState } from "react";
import { duration, price, when } from "../format";
import { useLocale } from "../hooks";
import { toolTarget } from "../logic/nodes";
import { type Call, elapsed } from "../logic/session";
import { CallPreview } from "./CallText";
import { Icon } from "./Icon";

interface Props {
  /** Conversation of the call. */
  sessionKey: string;
  call: Call;
  cost: number | null;
  agent?: string;
  /** Shows the call in the graph. */
  onLocate?: () => void;
  /** Input and output shown from the start, until the reader decides. */
  unfolded?: boolean;
}

/** One tool call: name, duration, price; a click unfolds what it received and gave back. */
export function Step({ sessionKey, call, cost, agent, onLocate, unfolded = false }: Props) {
  const l = useLocale();
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? unfolded;
  const { kind, label, tool } = toolTarget(call.name);
  const name = kind === "mcp" ? `${label} / ${tool}` : tool;
  const length = call.running ? l.t("en cours", "running") : duration(elapsed(call), l);
  const value = cost === null ? "—" : price(cost, l);
  return (
    <li className={`step ${call.running ? "running" : call.error ? "failed" : ""}`}>
      <time>{when(call.start, "time", l)}</time>
      <strong>
        {agent && `${agent} → `}
        {name}
      </strong>
      {call.error && <span className="tag">{l.t("échec", "failed")}</span>}
      <span className="num">{length}</span>
      <span className="num">{value}</span>
      {onLocate && (
        <button type="button" className="small" onClick={onLocate}>
          <Icon name="live" />
          {l.t("Voir dans le graphe", "See in the graph")}
        </button>
      )}
      <button
        type="button"
        className="detail"
        aria-expanded={open}
        title={open ? l.t("Replier", "Fold") : l.t("Voir l'entrée et la sortie", "See the input and output")}
        onClick={() => setChoice(!open)}
      >
        <Icon name="down" />
        <span className="excerpt">{call.detail.split("\n")[0] || l.t("Entrée et sortie", "Input and output")}</span>
      </button>
      {open && (
        <CallPreview
          sessionKey={sessionKey}
          id={call.id}
          title={name}
          facts={[when(call.start, "time", l), length, value].join(" · ")}
          ended={call.end !== null}
        />
      )}
    </li>
  );
}
