import type { Account } from "../../../../src/shared/types";
import { Meter, Section, Table } from "../../components/ui";
import { count } from "../../format";
import { useLocale } from "../../hooks";

/** What is read before the first message, and how to reduce it. */
export function StartingContext({ account }: { account: Account }) {
  const l = useLocale();
  const { t, percent } = l;
  const total = account.context.reduce((n, c) => n + c.tokens, 0);
  const max = account.context.reduce((n, c) => Math.max(n, c.tokens), 0);
  return (
    <Section
      title={t("Ce que Claude lit avant ton premier message", "What Claude reads before your first message")}
      note={t(
        `Environ ${count(total, l)} tokens, relus à chaque étape${account.contextMax ? `, sur ${count(account.contextMax, l)} possibles (${percent(total / account.contextMax)})` : ""}. Mesuré depuis ton dossier personnel, sans CLAUDE.md de projet.`,
        `About ${count(total, l)} tokens, read again at every step${account.contextMax ? `, out of ${count(account.contextMax, l)} possible (${percent(total / account.contextMax)})` : ""}. Measured from your home folder, without a project CLAUDE.md.`,
      )}
    >
      <Table head={[t("Contenu", "Content"), ["Tokens", "num"], "", t("Pour réduire", "To reduce")]}>
        {account.context.map((c) => (
          <tr key={c.name}>
            <td>{c.name}</td>
            <td className="num">{count(c.tokens, l)}</td>
            <td className="wide">
              <Meter value={c.tokens} max={max} />
            </td>
            <td className="muted">{c.advice}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}
