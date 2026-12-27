import type { SearchCost } from "../../../../src/shared/types";
import { Section } from "../../components/ui";
import { count, modelName, price } from "../../format";
import { useLocale } from "../../hooks";

const CHARS_PER_TOKEN = 3.5;

function SearchRow({ search }: { search: SearchCost }) {
  const l = useLocale();
  const { t } = l;
  const { turn, text, calls, web, helper } = search;
  const [model, tokens] = [modelName(search.model), count(search.size / CHARS_PER_TOKEN, l)];
  return (
    <li>
      <span className="excerpt">
        <strong>Message {turn}</strong> {text}
        <small className="muted">
          {t(
            `${calls} lectures ou recherches${helper ? " restantes" : ""}${web ? ` (dont ${web} sur le web)` : ""}${helper ? ", faites" : ""} par ${model}, environ ${tokens} tokens ajoutés à la conversation`,
            `${calls} ${helper ? "remaining " : ""}reads or searches${web ? ` (${web} on the web)` : ""} by ${model}, about ${tokens} tokens added to the conversation`,
          )}
        </small>
      </span>
      <span className="num">
        {price(search.cost, l)} → <strong>{price(search.estimate, l)}</strong>
      </span>
    </li>
  );
}

/** Searches made by an expensive model, and what a sub-agent would have cost. */
export function SearchCosts({ searches }: { searches: SearchCost[] }) {
  const l = useLocale();
  const { t } = l;
  // Once a sub-agent has done the bulk of a message, what is left is not a mistake.
  const helped = searches.every((s) => s.helper);
  const helpers = [...new Set(searches.flatMap((s) => s.helper ?? []))].join(", ");
  const total = searches.reduce((n, s) => n + s.cost, 0);
  const light = searches.reduce((n, s) => n + s.estimate, 0);
  return (
    <Section
      title={
        helped
          ? t(`Claude a déjà utilisé ${helpers}`, `Claude already used ${helpers}`)
          : t("Tes recherches passent par un gros modèle", "Your searches go through a large model")
      }
      note={
        helped
          ? t(
              "Bien : un sous-agent a fait une partie du travail. Voici seulement les recherches que le modèle principal a encore faites lui-même. C'est normal pour une ou deux, par exemple pour trouver le bon dossier.",
              "Good: a sub-agent did part of the work. These are only the searches that the main model still made itself. That is normal for one or two, for example to find the right folder.",
            )
          : t(
              "Lire et chercher est une tâche simple. Un sous-agent en Haiku peut la faire, et ne te rapporte que la conclusion.",
              "Reading and searching is a simple task. A sub-agent on Haiku can do it, and only reports the conclusion.",
            )
      }
    >
      <p className="big">
        {price(total, l)} <small className="muted">{t("dépensés, contre environ", "spent, against about")}</small> {price(light, l)}{" "}
        <small className="muted">{t("avec un sous-agent en Haiku", "with a sub-agent on Haiku")}</small>
      </p>
      <ul className="rows context-items">
        {searches.map((s) => (
          <SearchRow key={s.turn} search={s} />
        ))}
      </ul>
    </Section>
  );
}
