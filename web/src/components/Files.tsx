import { basename, price } from "../format";
import { useLocale } from "../hooks";
import { filesOf, type Session } from "../logic/session";
import { Table } from "./ui";

/** Files read or changed: a file read many times is worth a note in CLAUDE.md. */
export function Files({ session, costs }: { session: Session; costs: Map<string, number | null> }) {
  const l = useLocale();
  const { t } = l;
  const files = filesOf(session, costs);
  if (!files.length) return <p className="empty">{t("Aucun fichier lu ni modifié pour l'instant.", "No file read or changed yet.")}</p>;
  const most = files.reduce((n, f) => Math.max(n, f.reads + f.edits), 1);
  return (
    <div className="page">
      <p className="muted">
        {t(
          "Fichiers touchés par les outils Read, Edit et Write. Un fichier relu souvent mérite un résumé dans CLAUDE.md. Les fichiers lus par une commande Bash ne sont pas comptés.",
          "Files touched by the Read, Edit and Write tools. A file read often deserves a summary in CLAUDE.md. Files read by a Bash command are not counted.",
        )}
      </p>
      <Table
        head={[
          t("Fichier", "File"),
          [t("Lectures", "Reads"), "num"],
          [t("Modifications", "Changes"), "num"],
          "",
          [t("Coût", "Cost"), "num"],
        ]}
      >
        {files.map((f) => (
          <tr key={f.path}>
            <td className="name">
              <strong>{basename(f.path)}</strong>
              <div className="muted path">{f.path}</div>
            </td>
            <td className="num">{f.reads}</td>
            <td className="num">{f.edits}</td>
            <td className="wide">
              <div className="stack" aria-hidden="true">
                <i className="reads" style={{ width: `${(100 * f.reads) / most}%` }} />
                <i className="edits" style={{ width: `${(100 * f.edits) / most}%` }} />
              </div>
            </td>
            <td className="num">{price(f.cost, l)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
