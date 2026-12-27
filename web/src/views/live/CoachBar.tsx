/** One line above the graph: the result of a comparison, or the most expensive search. */
import type { Comparison, SearchCost } from "../../../../src/shared/types";
import { headline } from "../../components/Comparisons";
import { Icon } from "../../components/Icon";
import { modelName, price } from "../../format";
import { useLocale } from "../../hooks";

export function ComparisonBar({ comparison, onOpen }: { comparison: Comparison; onOpen: () => void }) {
  const l = useLocale();
  const { t } = l;
  return (
    <div className="coach-bar" role="status">
      <Icon name="improve" />
      <p>
        <strong>{headline(comparison, l)}</strong>{" "}
        {comparison.tries.at(-1)?.running && t("La comparaison s'affichera à la fin.", "The comparison will appear at the end.")}
      </p>
      <button type="button" className="small primary" onClick={onOpen}>
        {t("Voir avant et après", "See before and after")}
      </button>
    </div>
  );
}

export function SearchBar({ search, onOpen, onLater }: { search: SearchCost; onOpen: () => void; onLater: () => void }) {
  const l = useLocale();
  const { t } = l;
  const [model, cost, estimate] = [modelName(search.model), price(search.cost, l), price(search.estimate, l)];
  return (
    <div className="coach-bar" role="status">
      <Icon name="bulb" />
      <p>
        {t(
          `Message ${search.turn} : ${search.calls} recherches faites par ${model}, ${cost}. Un sous-agent en Haiku : environ ${estimate}.`,
          `Message ${search.turn}: ${search.calls} searches made by ${model}, ${cost}. A sub-agent on Haiku: about ${estimate}.`,
        )}
      </p>
      <button type="button" className="small primary" onClick={onOpen}>
        {t("Me guider", "Guide me")}
      </button>
      <button type="button" className="small" onClick={onLater}>
        {t("Plus tard", "Later")}
      </button>
    </div>
  );
}
