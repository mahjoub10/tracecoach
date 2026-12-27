import { type ReactNode, useState } from "react";
import { statusLabel } from "../../../src/shared/locale";
import type { Level, Model, Status } from "../../../src/shared/types";
import { useLocale } from "../hooks";

const STATUS_ICON: Record<Status, string> = { good: "✓", warn: "●", bad: "▲", unknown: "–" };

export function Badge({ status, label }: { status: Status; label?: string }) {
  const l = useLocale();
  return (
    <span className={`badge ${status}`}>
      <i aria-hidden="true">{STATUS_ICON[status]}</i>
      {label ?? statusLabel(status, l)}
    </span>
  );
}

const LEVEL_STATUS: Record<Level, Status> = { high: "bad", tip: "warn", info: "unknown", good: "good" };

export function LevelBadge({ level }: { level: Level }) {
  const { t } = useLocale();
  const labels = { high: t("Important", "Important"), tip: t("Conseil", "Advice"), info: t("Info", "Info"), good: t("Bien", "Good") };
  return <Badge status={LEVEL_STATUS[level]} label={labels[level]} />;
}

export const Meter = ({ value, max = 100, tone = "" }: { value: number; max?: number; tone?: string }) => (
  <div className={`meter ${tone}`} aria-hidden="true">
    <i style={{ width: `${Math.min(100, (value / (max || 1)) * 100)}%` }} />
  </div>
);

export function Copy({ text, label }: { text: string; label?: string }) {
  const { t } = useLocale();
  const [state, setState] = useState<"" | "done" | "failed">("");
  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(
        () => setState("done"),
        () => setState("failed"),
      )
      .then(() => setTimeout(() => setState(""), 2000));
  return (
    <button type="button" className="small" onClick={copy}>
      {state === "done" ? t("Copié", "Copied") : state === "failed" ? t("Copie refusée", "Copy refused") : (label ?? t("Copier", "Copy"))}
    </button>
  );
}

/** Choice between a few views or values. */
export function Segmented<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: [V, ReactNode][];
  onChange: (value: V) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Says what went wrong; nothing when there is no error. */
export const ErrorText = ({ children }: { children: string }) =>
  children && (
    <p className="error" role="alert">
      {children}
    </p>
  );

/** Button that only looks like a link. */
export const LinkButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" className="link" onClick={onClick}>
    {children}
  </button>
);

/** Labels and values side by side. */
export const Facts = ({ rows }: { rows: [label: string, value: string][] }) => (
  <dl className="facts">
    {rows.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

/** What to show while a page loads, or when it could not. */
export function Pending({ error, children, onRetry }: { error: string; children: ReactNode; onRetry: () => void }) {
  const { t } = useLocale();
  if (!error)
    return (
      <p className="empty" role="status">
        <span className="spinner" aria-hidden="true" />
        {children}
      </p>
    );
  return (
    <div className="empty" role="alert">
      <p className="error">{error}</p>
      <button type="button" onClick={onRetry}>
        {t("Réessayer", "Try again")}
      </button>
    </div>
  );
}

export function Page({
  title,
  intro,
  tools,
  wide = false,
  children,
}: {
  title: string;
  intro?: ReactNode;
  tools?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`page ${wide ? "wide" : ""}`}>
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {intro && <p className="muted">{intro}</p>}
        </div>
        {tools && <div className="row">{tools}</div>}
      </header>
      {children}
    </div>
  );
}

export const Section = ({ title, note, tools, children }: { title: string; note?: ReactNode; tools?: ReactNode; children: ReactNode }) => (
  <section className="block">
    <div className="row">
      <h2>{title}</h2>
      {tools && (
        <>
          <span className="spacer" />
          {tools}
        </>
      )}
    </div>
    {note && <p className="muted">{note}</p>}
    {children}
  </section>
);

export const Table = ({ head, children }: { head: (string | [string, "num"])[]; children: ReactNode }) => (
  <div className="scroll">
    <table>
      <thead>
        <tr>
          {head.map((h, i) =>
            typeof h === "string" ? (
              <th key={i}>{h}</th>
            ) : (
              <th key={i} className="num">
                {h[0]}
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

export function ModelSelect({ value, onChange }: { value: Model; onChange: (model: Model) => void }) {
  const { t } = useLocale();
  return (
    <select aria-label={t("Modèle", "Model")} value={value} onChange={(e) => onChange(e.target.value as Model)}>
      <option value="haiku">Haiku ({t("économique", "economical")})</option>
      <option value="sonnet">Sonnet ({t("équilibré", "balanced")})</option>
      <option value="opus">Opus ({t("puissant", "powerful")})</option>
    </select>
  );
}
