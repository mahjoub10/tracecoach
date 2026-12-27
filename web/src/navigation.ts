/** Views of the page, and which one is on the screen. */
import { useCallback, useEffect, useState } from "react";
import type { Locale } from "../../src/shared/locale";
import type { Replay } from "../../src/shared/types";
import type { IconName } from "./components/Icon";

export const VIEWS = ["home", "live", "usage", "history", "improve", "toolbox", "learn"] as const satisfies IconName[];
export type View = (typeof VIEWS)[number];

export const viewNames = ({ t }: Locale): Record<View, string> => ({
  home: t("Accueil", "Home"),
  live: t("En direct", "Live"),
  usage: t("Consommation", "Usage"),
  history: t("Historique", "History"),
  improve: t("Améliorer", "Improve"),
  toolbox: t("Boîte à outils", "Toolbox"),
  learn: t("Comprendre", "Learn"),
});

const params = new URLSearchParams(location.search);
/** Conversation asked by /coach:open. */
export const requested = params.get("session");
/** Tool call shown alone in its own tab. */
export const requestedCall = params.get("call") ?? "";
/** View shown alone in its own tab, without the menu. */
export const alone = params.get("view");

const readView = (): View => VIEWS.find((v) => `#${v}` === location.hash) ?? (requested ? "live" : "home");

/** The current view lives in the address: the back button works, and a view can be bookmarked. */
export function useView(): [View, (view: View) => void] {
  const [view, setView] = useState(readView);
  useEffect(() => {
    const change = () => setView(readView());
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const go = useCallback((next: View) => {
    location.hash = next;
  }, []);
  return [view, go];
}

/** Which conversation is shown: the latest one, a chosen one, or an empty page about to receive a question. */
export function useShownSession(latest: string | null) {
  const [chosen, setChosen] = useState<string | null>(requested);
  const [follow, setFollow] = useState(requested === null);
  /** Question ready to be asked again. */
  const [replay, setReplay] = useState<Replay | null>(null);
  /** Folder of the empty conversation being prepared. */
  const [blank, setBlank] = useState<string | null>(null);
  const current = follow ? latest : chosen;

  /** Shows this conversation, even when a newer one moves. */
  const show = useCallback((session: string | null) => {
    setReplay(null);
    setBlank(null);
    setFollow(false);
    setChosen(session);
  }, []);
  return {
    current,
    follow,
    replay,
    blank,
    show,
    /** Stays on the current conversation, whatever moves. */
    stay: () => {
      setChosen(current);
      setFollow(false);
    },
    changeFollow: (next: boolean) => {
      show(current);
      setFollow(next);
    },
    prepareBlank: (folder: string) => {
      setReplay(null);
      setBlank(folder);
    },
    /** Cancelling (null) goes back to the first conversation. */
    prepareReplay: (next: Replay | null) => {
      if (next) show(next.source);
      setReplay(next);
    },
  };
}
