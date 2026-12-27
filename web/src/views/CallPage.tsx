import { FullCall, useCallText } from "../components/CallText";
import { Page, Pending } from "../components/ui";
import { useLocale } from "../hooks";
import { toolTarget } from "../logic/nodes";

/** One tool call, alone in its tab. */
export function CallPage({ session, id }: { session: string; id: string }) {
  const { t } = useLocale();
  const { data, error, loading, reload } = useCallText(session, id, true);
  if (!data)
    return (
      <Pending error={error} onRetry={reload}>
        {t("Lecture…", "Reading…")}
      </Pending>
    );
  const { kind, label, tool } = toolTarget(data.name);
  const title = kind === "mcp" ? `${label} / ${tool}` : tool;
  return (
    <Page
      wide
      title={title}
      tools={
        data.output === null && (
          <button type="button" disabled={loading} onClick={reload}>
            {t("Actualiser", "Refresh")}
          </button>
        )
      }
    >
      <title>{`${title} · TraceCoach`}</title>
      <FullCall content={data} />
    </Page>
  );
}
