import { useState } from "react";
import type { PlannedFinding } from "../../../../src/shared/types";
import { FindingCard } from "../../components/FindingCard";
import { useLocale } from "../../hooks";

const STORE = "ignored-rules";

function readIgnored(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "[]");
  } catch {
    return [];
  }
}

/** Splits the advice between what is still to do and what the user chose to ignore, kept by the browser. */
export function useTodo(findings: PlannedFinding[]) {
  const [ignored, setIgnored] = useState(readIgnored);
  const save = (rules: string[]) => {
    localStorage.setItem(STORE, JSON.stringify(rules));
    setIgnored(rules);
  };
  const problems = findings.filter((f) => f.level !== "good");
  const todo = problems.filter((f) => !ignored.includes(f.rule));
  return {
    todo,
    hidden: problems.length - todo.length,
    ignore: (rule: string) => save([...ignored, rule]),
    showAll: () => save([]),
  };
}

interface Props extends ReturnType<typeof useTodo> {
  busy: boolean;
  onAccept: (finding: PlannedFinding) => void;
}

export function Todo({ todo, hidden, ignore, showAll, busy, onAccept }: Props) {
  const { t } = useLocale();
  return (
    <div className="findings">
      {!todo.length && <p className="empty">{t("Rien à améliorer.", "Nothing to improve.")}</p>}
      {todo.map((f) => (
        <FindingCard key={f.rule + f.target} finding={f} busy={busy} onAccept={() => onAccept(f)} onIgnore={() => ignore(f.rule)} />
      ))}
      {hidden > 0 && (
        <p>
          <button type="button" onClick={showAll}>
            {t(`Réafficher les ${hidden} conseils ignorés`, `Show the ${hidden} ignored tips again`)}
          </button>
        </p>
      )}
    </div>
  );
}
