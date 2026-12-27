import type { CauseId, UsageReport } from "../../../../src/shared/types";
import { LinkButton, Meter, Section, Table } from "../../components/ui";
import { capital, modelName, price, share } from "../../format";
import { useLocale } from "../../hooks";

/** Main cause of the price of a conversation, in a word. */
const TOP: Record<CauseId, [string, string]> = {
  reread: ["longueur", "length"],
  cold: ["cache expiré", "expired cache"],
  write: ["contenu lu", "content read"],
  output: ["réponses", "answers"],
  search: ["recherches", "searches"],
};

export function CostlySessions({ data, onOpen }: { data: UsageReport; onOpen: (session: string) => void }) {
  const l = useLocale();
  const { t } = l;
  return (
    <Section title={t("Conversations qui consomment le plus", "Conversations that use the most")}>
      <Table head={["Conversation", [t("Part", "Share"), "num"], "", t("Surtout", "Mostly"), [t("Coût", "Cost"), "num"]]}>
        {data.sessions.map((s) => (
          <tr key={s.key}>
            <td className="name">
              <LinkButton onClick={() => onOpen(s.key)}>{s.title}</LinkButton>
            </td>
            <td className="num">{share(s.cost, data.total, l)}</td>
            <td className="wide">
              <Meter value={s.cost} max={data.sessions[0]!.cost} />
            </td>
            <td className="muted">{t(...TOP[s.top])}</td>
            <td className="num">{price(s.cost, l)}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

export function CostByModel({ data }: { data: UsageReport }) {
  const l = useLocale();
  const { t } = l;
  return (
    <Section title={t("Par modèle", "By model")}>
      <Table head={[t("Modèle", "Model"), [t("Part", "Share"), "num"], "", [t("Coût", "Cost"), "num"]]}>
        {data.models.map((m) => (
          <tr key={m.model}>
            <td>{capital(modelName(m.model))}</td>
            <td className="num">{share(m.cost, data.total, l)}</td>
            <td className="wide">
              <Meter value={m.cost} max={data.models[0]!.cost} />
            </td>
            <td className="num">{price(m.cost, l)}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}
