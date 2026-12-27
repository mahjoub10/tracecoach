import { useState } from "react";
import type { Replay as Asked, SessionList } from "../../../src/shared/types";
import { api, errorText } from "../api";
import { Answer } from "../components/Answer";
import { Asks } from "../components/Asks";
import { Composer } from "../components/Composer";
import { Inspector } from "../components/Inspector";
import { Palette } from "../components/Palette";
import { Replay } from "../components/Replay";
import { ErrorText } from "../components/ui";
import { useLocale, useNarrow } from "../hooks";
import { ComparisonBar, SearchBar } from "./live/CoachBar";
import { EmptyView } from "./live/EmptyView";
import { LiveHead } from "./live/LiveHead";
import { LiveTabs, type Tab } from "./live/LiveTabs";
import { SessionFacts } from "./live/SessionFacts";
import { TabContent } from "./live/TabContent";
import { useAside } from "./live/useAside";
import { useConversation } from "./live/useConversation";
import { usePermissions } from "./live/usePermissions";

/** Fewer events than this are not worth playing again. */
const MIN_REPLAY_EVENTS = 20;

interface Props {
  list: SessionList | null;
  /** The list could not be read. */
  offline: boolean;
  current: string | null;
  follow: boolean;
  onShow: (session: string) => void;
  onFollow: (follow: boolean) => void;
  onStarted: (session: string) => void;
  /** Question ready to be asked again: the page is empty until it is sent. */
  replay: Asked | null;
  onReplay: (replay: Asked | null) => void;
  /** Empty page, for a new question in the same project. */
  blank: string | null;
  onBlank: (folder: string) => void;
  onSearch: (query: string) => void;
}

/** A conversation while it happens: graph, context, advice, messages, and what to ask next. */
export function Live({ list, offline, current, follow, onShow, onFollow, onStarted, replay, onReplay, blank, onBlank, onSearch }: Props) {
  const { t } = useLocale();
  const [tab, setTab] = useState<Tab>("graph");
  /** Conversation whose failed calls are listed alone. */
  const [failuresOf, setFailuresOf] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [refused, setRefused] = useState("");
  /** Conversation whose advice was put off. */
  const [later, setLater] = useState<string | null>(null);
  const narrow = useNarrow();
  const { aside, showAside, closeDrawer } = useAside();

  const content = list?.settings.content ?? false;
  const shown = list?.sessions.find((s) => s.key === current);
  const conversation = useConversation(current, content, step);
  const { live, session, context, advice, comparisons, compared, worst } = conversation;
  const { run } = live;
  const compactsAt = advice.coach?.compactsAt ?? null;
  const { auto, setAuto } = usePermissions(current, run);
  const onGraph = tab === "graph" && step === null;

  const backToGraph = () => {
    setStep(null);
    setTab("graph");
  };
  const playAgain = () => {
    setStep(0);
    setTab("graph");
  };
  const emptyPage = () => {
    backToGraph();
    onBlank(shown?.cwd ?? "");
  };
  const changeAuto = async (on: boolean) => {
    await setAuto(on);
    setRefused("");
  };
  /** Empties the page, with this question ready to send. `fresh` also forgets the earlier tries. */
  const askAgain = async (source: string, turn: number, fresh = false) => {
    // A try of a question counts as one more try of the first one.
    const first = turn === 1 ? comparisons.find((c) => c.tries.some((one) => one.session === source)) : undefined;
    const [from, message] = [first?.source ?? source, first?.turn ?? turn];
    setRefused("");
    try {
      const asked = await api.replay(from, message);
      if (fresh) await api.resetComparison(from, message);
      backToGraph();
      onReplay({ ...asked, fresh });
    } catch (e) {
      setRefused(errorText(e));
    }
  };
  const select = (id: string | null) => {
    conversation.setSelected(id);
    if (id) showAside(true);
  };

  const openTab = (next: Tab) => {
    setFailuresOf(null);
    setTab(next);
  };
  const showFailures = () => {
    setFailuresOf(current);
    setTab("messages");
  };
  const locate = (callId: string) => {
    conversation.locate(callId);
    setTab("graph");
    if (!narrow) showAside(true); // there, the details would hide the graph
  };
  const empty = replay ? "replay" : blank !== null ? "blank" : list ? "none" : offline ? "offline" : "loading";

  return (
    <div className="live">
      <LiveHead
        status={conversation.status}
        shown={shown}
        connected={live.connected}
        follow={follow}
        onFollow={onFollow}
        onPick={() => setPicking(true)}
        onNew={current ? emptyPage : undefined}
      />
      <SessionFacts
        session={session}
        context={context}
        max={compactsAt}
        onContext={() => openTab("context")}
        onCost={() => openTab("messages")}
        onFailures={showFailures}
      />
      <div className={aside ? "live-body" : "live-body single"}>
        <div className="live-main">
          <LiveTabs
            tab={tab}
            onTab={openTab}
            advices={(advice.coach?.tips.length ?? 0) + (worst ? 1 : 0)}
            onReplay={step === null && live.events.length > MIN_REPLAY_EVENTS ? playAgain : undefined}
            aside={aside}
            onAside={showAside}
          />
          {step !== null && <Replay events={live.events} step={step} onStep={setStep} />}
          {onGraph && compared && <ComparisonBar comparison={compared} onOpen={() => setTab("advice")} />}
          {onGraph && !compared && worst && later !== current && (
            <SearchBar search={worst} onOpen={() => setTab("advice")} onLater={() => setLater(current)} />
          )}
          <div className="view">
            {!current && <EmptyView reason={empty} />}
            {current && (
              <TabContent
                tab={tab}
                current={current}
                conversation={conversation}
                onSelect={select}
                failures={failuresOf === current && conversation.turns.some((turn) => turn.errors > 0)}
                onClearFailures={() => setFailuresOf(null)}
                onLocate={locate}
                onOpen={onShow}
                onReplay={askAgain}
              />
            )}
          </div>
          {current && run && <Asks session={current} asks={run.asks} onAuto={() => changeAuto(true)} />}
          <ErrorText>{refused}</ErrorText>
          <Composer
            key={replay ? `${replay.source} ${replay.turn}` : "free"}
            replay={replay}
            onCancelReplay={() => onReplay(null)}
            auto={auto}
            onAuto={(on) => changeAuto(on).catch((e) => setRefused(errorText(e)))}
            home={list?.home ?? ""}
            cwd={shown?.cwd ?? blank ?? ""}
            current={current}
            canContinue={run !== null}
            context={conversation.lastContext}
            running={run?.running ?? false}
            onStarted={(key) => {
              backToGraph();
              onStarted(key);
            }}
          />
        </div>
        {aside && (
          <aside aria-label={t("Détails", "Details")}>
            {run && <Answer run={run} session={live.session} title={t("Réponse de Claude", "Claude's answer")} />}
            <Inspector
              sessionKey={current ?? ""}
              session={session}
              node={conversation.node}
              call={conversation.call}
              costs={conversation.costs}
              showContent={content}
              onClose={() => {
                conversation.setSelected(null);
                closeDrawer();
              }}
            />
          </aside>
        )}
      </div>
      {picking && (
        <Palette
          picker
          current={current}
          views={[]}
          sessions={list?.sessions ?? []}
          onOpen={(key) => {
            setStep(null);
            onShow(key);
          }}
          onSearch={onSearch}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
