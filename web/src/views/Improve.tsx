import { useCallback, useState } from "react";
import type { Model, PlannedFinding } from "../../../src/shared/types";
import { api, errorText, type Scope } from "../api";
import { Installed } from "../components/Installed";
import { Measures } from "../components/Measures";
import { Badge, ErrorText, Page, Pending, Segmented } from "../components/ui";
import { useLoad, useLocale } from "../hooks";
import { DeepAnalysis } from "./improve/DeepAnalysis";
import { Todo, useTodo } from "./improve/Todo";

type Tab = "todo" | "measures" | "installed" | "claude";

interface Props {
  current: string | null;
  /** Session of the deep analysis, kept by App so that it survives a change of view. */
  deep: string | null;
  onDeep: (session: string) => void;
  onOpen: (session: string) => void;
  onStarted: (session: string) => void;
}

/** The diagnostic: what to change, the measures behind it, and what is already installed. */
export function Improve({ current, deep, onDeep, onOpen, onStarted }: Props) {
  const { t } = useLocale();
  const [tab, setTab] = useState<Tab>("todo");
  const [range, setRange] = useState<"all" | "one">("all");
  const scope: Scope = { session: current, everything: range === "all" };
  const report = useLoad(useCallback(() => api.report({ session: current, everything: range === "all" }), [current, range]));
  const installed = useLoad(api.improvements);
  const advice = useTodo(report.data?.findings ?? []);
  const [model, setModel] = useState<Model>("sonnet");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  /** Changes the configuration, then runs the diagnostic again. */
  async function change(action: () => Promise<unknown>, done = "") {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await action();
      setMessage(done);
    } catch (e) {
      setError(errorText(e));
    }
    report.reload();
    installed.reload();
    setBusy(false);
  }
  const accept = (f: PlannedFinding) =>
    change(() => api.accept(scope, f.id!), t(`Ajouté et recontrôlé : ${f.action}.`, `Added and checked again: ${f.action}.`));

  const { data } = report;
  if (!data)
    return (
      <Pending error={report.error} onRetry={report.reload}>
        {t("Analyse de tes conversations…", "Analysing your conversations…")}
      </Pending>
    );
  const [todoCount, installedCount] = [advice.todo.length, installed.data?.entries.length ?? 0];
  return (
    <Page
      title={t("Améliorer", "Improve")}
      intro={
        <>
          <Badge status={data.verdict} />
          {". "}
          {t("Calculé sur ton ordinateur, gratuitement.", "Worked out on your computer, for free.")}
        </>
      }
      tools={
        <>
          <Segmented
            label={t("Conversations analysées", "Conversations analysed")}
            value={range}
            onChange={setRange}
            options={[
              ["all", t("Toutes les conversations", "All conversations")],
              ["one", t("La conversation ouverte", "The open conversation")],
            ]}
          />
          <button type="button" onClick={() => api.downloadReport(scope).catch((e) => setError(errorText(e)))}>
            {t("Télécharger", "Download")}
          </button>
        </>
      }
    >
      <Segmented
        label={t("Partie", "Part")}
        value={tab}
        onChange={setTab}
        options={[
          ["todo", t(`À faire (${todoCount})`, `To do (${todoCount})`)],
          ["measures", t("Mesures", "Measures")],
          ["installed", t(`Installées (${installedCount})`, `Installed (${installedCount})`)],
          ["claude", t("Analyse par Claude", "Analysis by Claude")],
        ]}
      />
      <p role="status" className="done">
        {message}
      </p>
      <ErrorText>{error}</ErrorText>
      <div className={report.loading ? "stale" : ""}>
        {tab === "todo" && <Todo {...advice} busy={busy} onAccept={accept} />}
        {tab === "measures" && <Measures report={data} onOpen={onOpen} />}
        {tab === "installed" && installed.data && (
          <Installed
            data={installed.data}
            busy={busy}
            onUndo={(id, action) => change(() => api.undo(id), t(`Annulé : ${action}.`, `Undone: ${action}.`))}
            onTry={(id) => change(async () => onStarted((await api.try(current, id)).session))}
          />
        )}
        {tab === "claude" && (
          <DeepAnalysis
            deep={deep}
            model={model}
            onModel={setModel}
            busy={busy}
            onStart={() => change(async () => onDeep((await api.deep(scope, model)).session))}
            onStop={(session) => change(() => api.stop(session))}
          />
        )}
      </div>
    </Page>
  );
}
