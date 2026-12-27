import { useCallback, useEffect, useMemo, useState } from "react";
import { Menu } from "./components/Menu";
import { NoSettings, Offline } from "./components/Offline";
import { type Command, Palette } from "./components/Palette";
import { SettingsDialog } from "./components/SettingsDialog";
import { TabBar } from "./components/TabBar";
import { LocaleContext, RevivalContext, usePhone, useSessionList } from "./hooks";
import { alone, requested, requestedCall, useShownSession, useView, VIEWS, viewNames } from "./navigation";
import { CallPage } from "./views/CallPage";
import { GraphPage } from "./views/GraphPage";
import { History } from "./views/History";
import { Home } from "./views/Home";
import { Improve } from "./views/Improve";
import { Learn } from "./views/Learn";
import { Live } from "./views/Live";
import { Toolbox } from "./views/Toolbox";
import { Usage } from "./views/Usage";

/** A conversation that moved this recently is probably at work. */
const BUSY_MS = 60_000;

type Dialog = "palette" | "settings" | null;

/** Cmd/Ctrl + K opens the palette, or closes what is open. */
function usePaletteKey(setDialog: (change: (now: Dialog) => Dialog) => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      setDialog((now) => (now ? null : "palette"));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [setDialog]);
}

export function App() {
  const { list, error, updated, revivals, refresh, change, l } = useSessionList();
  const [view, go] = useView();
  const phone = usePhone();
  const sessions = list?.sessions ?? [];
  const [latest] = sessions;
  const { current, follow, replay, blank, show, stay, changeFollow, prepareBlank, prepareReplay } = useShownSession(latest?.key ?? null);
  /** Session of the deep analysis: it survives a change of view. */
  const [deep, setDeep] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  usePaletteKey(setDialog);

  const open = useCallback(
    (session: string) => {
      show(session);
      go("live");
    },
    [show, go],
  );
  const started = (session: string) => {
    open(session);
    refresh();
  };
  const search = useCallback(
    (text: string) => {
      setQuery(text);
      go("history");
    },
    [go],
  );
  const commands = useMemo<Command[]>(() => {
    const names = viewNames(l);
    return [
      ...VIEWS.map((id) => ({ id, icon: id, label: names[id], run: () => go(id) })),
      { id: "settings", icon: "settings", label: l.t("Réglages", "Settings"), run: () => setDialog("settings") },
    ];
  }, [l, go]);

  const menu = {
    view,
    busy: latest !== undefined && Date.now() - latest.modified * 1000 < BUSY_MS,
    onPalette: () => setDialog("palette"),
    onSettings: () => setDialog("settings"),
  };

  if (alone === "graph" || alone === "toolbox" || alone === "call")
    return (
      <LocaleContext value={l}>
        <RevivalContext value={revivals}>
          {alone === "graph" && <GraphPage list={list} requested={requested} />}
          {alone === "toolbox" && <Toolbox alone />}
          {alone === "call" && <CallPage session={requested ?? ""} id={requestedCall} />}
        </RevivalContext>
      </LocaleContext>
    );
  return (
    <LocaleContext value={l}>
      <title>{`${viewNames(l)[view]} · TraceCoach`}</title>
      <div className="app">
        {phone ? <TabBar {...menu} /> : <Menu {...menu} />}
        <RevivalContext value={revivals}>
          <main>
            {error && <Offline error={error} updated={updated} onRetry={refresh} />}
            {view === "home" && <Home list={list} onGo={go} onOpen={open} />}
            {view === "live" && (
              <Live
                list={list}
                offline={error !== ""}
                current={replay || blank !== null ? null : current}
                blank={blank}
                onBlank={prepareBlank}
                replay={replay}
                onReplay={prepareReplay}
                follow={follow}
                onFollow={changeFollow}
                onStarted={started}
                onShow={open}
                onSearch={search}
              />
            )}
            {view === "usage" && <Usage onOpen={open} />}
            {view === "history" && <History sessions={sessions} initial={query} onOpen={open} />}
            {view === "improve" && (
              <Improve
                current={current}
                deep={deep}
                onDeep={(session) => {
                  stay();
                  setDeep(session);
                }}
                onOpen={open}
                onStarted={started}
              />
            )}
            {view === "toolbox" && <Toolbox />}
            {view === "learn" && <Learn onImprove={() => go("improve")} />}
          </main>
        </RevivalContext>
      </div>
      {dialog === "palette" && (
        <Palette
          views={commands}
          sessions={sessions}
          onOpen={open}
          onSearch={search}
          onClose={() => setDialog((d) => (d === "palette" ? null : d))}
        />
      )}
      {dialog === "settings" &&
        (list ? (
          <SettingsDialog settings={list.settings} onChange={change} onClose={() => setDialog(null)} />
        ) : (
          <NoSettings error={error} onRetry={refresh} onClose={() => setDialog((d) => (d === "settings" ? null : d))} />
        ))}
    </LocaleContext>
  );
}
