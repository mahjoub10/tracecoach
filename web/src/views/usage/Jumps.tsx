import type { Jump } from "../../../../src/shared/types";
import { Section, Table } from "../../components/ui";
import { price, when } from "../../format";
import { useLocale } from "../../hooks";

function JumpRow({ jump }: { jump: Jump }) {
  const l = useLocale();
  const { t } = l;
  const { limit, before, after, from, to, titles, cost } = jump;
  return (
    <tr>
      <td>{limit === "week" ? t("Semaine", "Week") : t("5 heures", "5 hours")}</td>
      <td className="num">
        <strong>+{after - before} points</strong>
        <div className="muted">
          {before} → {after} %
        </div>
      </td>
      <td className="muted">
        {when(from, "full", l)} → {when(to, "hour", l)}
      </td>
      <td>
        {titles.length ? (
          <>
            {titles.join(", ")} <span className="muted">({price(cost, l)})</span>
          </>
        ) : (
          <strong>
            {t(
              "Aucune : l'usage vient de claude.ai, du téléphone ou d'une autre machine",
              "None: the usage comes from claude.ai, the phone or another machine",
            )}
          </strong>
        )}
      </td>
    </tr>
  );
}

/** Rises of the limit, and what was running here meanwhile. `measures`: how many were written down. */
export function Jumps({ jumps, measures }: { jumps: Jump[]; measures: number }) {
  const { t } = useLocale();
  return (
    <Section
      title={t("Ce qui a fait monter ta limite", "What made your limit rise")}
      note={t(
        "Claude Code ne donne que le pourcentage du moment. Cet outil le note à chaque lecture, puis cherche ce qui tournait ici pendant la hausse. La barre d'état (vue Améliorer) rend les mesures bien plus fréquentes.",
        "Claude Code only gives the current percentage. This tool writes it down each time it reads it, then looks for what was running here during the rise. The status line (Improve view) makes the measures much more frequent.",
      )}
    >
      {jumps.length ? (
        <Table
          head={[
            t("Limite", "Limit"),
            [t("Hausse", "Rise"), "num"],
            t("Quand", "When"),
            t("Conversations actives ici", "Conversations active here"),
          ]}
        >
          {jumps.map((jump) => (
            <JumpRow key={jump.limit + jump.from} jump={jump} />
          ))}
        </Table>
      ) : (
        <p className="muted">
          {t(
            `Pas encore de hausse mesurée (${measures} mesure(s) notée(s)). Reviens dans quelques heures.`,
            `No rise measured yet (${measures} measure(s) written down). Come back in a few hours.`,
          )}
        </p>
      )}
    </Section>
  );
}
