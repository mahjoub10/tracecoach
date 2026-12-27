import { Failures } from "../../components/Failures";
import { Files } from "../../components/Files";
import { Turns } from "../../components/Turns";
import { Advice } from "./Advice";
import { Context } from "./Context";
import { GraphTab } from "./GraphTab";
import type { Tab } from "./LiveTabs";
import type { Conversation } from "./useConversation";

interface Props {
  tab: Tab;
  current: string;
  conversation: Conversation;
  /** Chooses a card of the graph. */
  onSelect: (id: string | null) => void;
  onOpen: (session: string) => void;
  /** Only the calls that failed, instead of every message. */
  failures: boolean;
  onClearFailures: () => void;
  /** Shows a call in the graph. */
  onLocate: (callId: string) => void;
  onReplay: (session: string, turn: number, fresh?: boolean) => void;
}

/** What the chosen tab shows about the conversation. */
export function TabContent(props: Props) {
  const { tab, current, conversation, onSelect, onOpen, onReplay } = props;
  const { session, turns, costs, context, comparisons, advice } = conversation;
  switch (tab) {
    case "graph":
      return <GraphTab key={current} current={current} conversation={conversation} onSelect={onSelect} onLocate={props.onLocate} />;
    case "context":
      return <Context state={context} max={advice.coach?.compactsAt ?? null} />;
    case "advice":
      return (
        <Advice
          key={current}
          sessionKey={current}
          coach={advice.coach}
          error={advice.error}
          onReload={advice.reload}
          onOpen={onOpen}
          comparisons={comparisons}
          onReplay={onReplay}
          messages={turns.map((one, i) => ({ turn: i + 1, text: one.detail }))}
        />
      );
    case "messages":
      if (props.failures)
        return (
          <Failures
            sessionKey={current}
            session={session}
            turns={turns}
            costs={costs}
            onLocate={props.onLocate}
            onClear={props.onClearFailures}
          />
        );
      return <Turns session={session} sessionKey={current} turns={turns} costs={costs} />;
    case "files":
      return <Files session={session} costs={costs} />;
  }
}
