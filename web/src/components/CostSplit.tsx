import { count, modelName, price, share } from "../format";
import { useLocale } from "../hooks";
import { costSplit, type Session, totals } from "../logic/session";
import { Section, Table } from "./ui";

/** Where the estimated cost comes from: the conversation or its sub-agents, and with which model. */
export function CostSplit({ session }: { session: Session }) {
  const l = useLocale();
  const { t } = l;
  const { cost, unpriced } = totals(session);
  const parts = costSplit(session);
  if (!parts.length) return null;
  return (
    <Section
      title={t(`Coût API estimé : ${price(cost, l)}`, `Estimated API cost: ${price(cost, l)}`)}
      note={
        t(
          "Sous-agents compris, aux prix publics de l'API, comme dans Consommation. Avec un abonnement, ce n'est pas une facture.",
          "Sub-agents included, at public API prices, as in Usage. With a subscription, this is not a bill.",
        ) + (unpriced ? t(" Un modèle au prix inconnu n'est pas compté.", " A model whose price is unknown is not counted.") : "")
      }
    >
      <Table
        head={[
          t("Qui", "Who"),
          t("Modèle", "Model"),
          [t("Réponses", "Answers"), "num"],
          [t("Coût", "Cost"), "num"],
          [t("Part", "Share"), "num"],
        ]}
      >
        {parts.map((part) => (
          <tr key={`${part.main} ${part.model}`}>
            <td>{part.main ? t("Conversation principale", "Main conversation") : t("Sous-agents", "Sub-agents")}</td>
            <td>{modelName(part.model)}</td>
            <td className="num">{count(part.answers, l)}</td>
            <td className="num">{price(part.cost, l)}</td>
            <td className="num">{part.cost === null ? "—" : share(part.cost, cost ?? 0, l)}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}
