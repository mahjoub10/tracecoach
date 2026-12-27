import { useEffect, useState } from "react";
import type { TraceEvent } from "../../../src/shared/types";
import { when } from "../format";
import { useLocale } from "../hooks";
import { Icon } from "./Icon";
import { Segmented } from "./ui";

/** Steps shown per second. */
const SPEEDS = ["4", "15", "60"] as const;

interface Props {
  events: TraceEvent[];
  step: number | null;
  onStep: (step: number | null) => void;
}

/** Plays the conversation again, like a film: the graph shows the state at that moment. */
export function Replay({ events, step, onStep }: Props) {
  const l = useLocale();
  const { t } = l;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>("15");
  const at = step ?? events.length;

  useEffect(() => {
    if (!playing) return;
    if (at >= events.length) return setPlaying(false);
    // At most 15 pictures a second: beyond that, several steps at once.
    const rate = Math.min(15, Number(speed));
    const timer = setTimeout(() => onStep(Math.min(events.length, at + Number(speed) / rate)), 1000 / rate);
    return () => clearTimeout(timer);
  }, [playing, at, speed, events.length, onStep]);

  function toggle() {
    if (!playing && at >= events.length) onStep(0);
    setPlaying(!playing);
  }

  return (
    <div className="replay" role="group" aria-label={t("Rejouer la conversation", "Replay the conversation")}>
      <button type="button" className="round" aria-label={playing ? "Pause" : t("Lire", "Play")} onClick={toggle}>
        <Icon name={playing ? "pause" : "play"} />
      </button>
      <input
        type="range"
        min={0}
        max={events.length}
        value={at}
        aria-label={t("Étape", "Step")}
        aria-valuetext={`${at} / ${events.length}`}
        onChange={(e) => {
          setPlaying(false);
          onStep(Number(e.target.value));
        }}
      />
      <span className="muted num">{when(events[Math.max(0, at - 1)]?.ts ?? "", "time", l)}</span>
      <Segmented
        label={t("Vitesse", "Speed")}
        value={speed}
        onChange={setSpeed}
        options={[
          ["4", "×1"],
          ["15", "×4"],
          ["60", "×15"],
        ]}
      />
      <button type="button" className="small" onClick={() => onStep(null)}>
        {t("Revenir au direct", "Back to live")}
      </button>
    </div>
  );
}
