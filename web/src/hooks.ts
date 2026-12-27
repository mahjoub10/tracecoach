import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import { type Locale, locale } from "../../src/shared/locale";
import type { Coach, RunState, SessionList, Settings, TraceEvent } from "../../src/shared/types";
import { api, errorText } from "./api";
import { buildGraph, locateCall } from "./logic/graph";
import { Latest } from "./logic/latest";
import { Poller } from "./logic/poller";
import { applyEvents, callCosts, emptySession, type Session } from "./logic/session";
import { follow } from "./stream";

/** Language of the page, chosen in the settings. */
export const LocaleContext = createContext<Locale>(locale("fr"));
export const useLocale = () => useContext(LocaleContext);

interface Live {
  session: Session;
  events: TraceEvent[];
  run: RunState | null;
  connected: boolean;
}
type Action = { type: "reset" } | { type: "events"; events: TraceEvent[] } | { type: "run"; run: RunState } | { type: "lost" };

const initial = (): Live => ({ session: emptySession(), events: [], run: null, connected: true });

function reducer(live: Live, action: Action): Live {
  switch (action.type) {
    case "reset":
      return initial();
    case "events":
      return { ...live, events: live.events.concat(action.events), session: applyEvents(live.session, action.events) };
    case "run":
      return { ...live, run: action.run };
    case "lost":
      return { ...live, connected: false };
  }
}

/** Follows a conversation live. After a cut, the server sends everything again. `fresh` changes to start over. */
export function useLiveSession(key: string | null, fresh: unknown = null): Live {
  const [live, dispatch] = useReducer(reducer, undefined, initial);
  useEffect(() => {
    dispatch({ type: "reset" });
    if (!key) return;
    return follow(
      `/api/stream?${new URLSearchParams({ session: key })}`,
      (name, data) => {
        if (name === "reset") dispatch({ type: "reset" });
        else if (name === "run") dispatch({ type: "run", run: data as RunState });
        // Titles are repeated often, and useless here.
        else if (name === "batch") dispatch({ type: "events", events: (data as TraceEvent[]).filter((event) => event.kind !== "title") });
      },
      () => dispatch({ type: "lost" }),
    );
  }, [key, fresh]);
  return live;
}

/** The graph and prices of a conversation, live or at a past step, and the chosen node. */
export function useGraph(live: Live, key: string | null, step: number | null = null) {
  const { events } = live;
  const session = useMemo(
    () => (step === null ? live.session : applyEvents(emptySession(), events.slice(0, step))),
    [live.session, events, step],
  );
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const graph = useMemo(() => buildGraph(session, open), [session, open]);
  const costs = useMemo(() => callCosts(session), [session]);
  const [selected, choose] = useState<string | null>(null);
  /** Call looked for from a list: its card is the chosen one. */
  const [located, setLocated] = useState<string | null>(null);
  const setSelected = useCallback((id: string | null) => {
    choose(id);
    setLocated(null);
  }, []);
  useEffect(() => {
    setSelected(null);
    setOpen(new Set());
  }, [key, setSelected]);
  /** Unfolds a card, or folds it again. */
  const toggle = useCallback(
    (id: string) => setOpen((old) => (old.has(id) ? new Set([...old].filter((o) => o !== id)) : new Set([...old, id]))),
    [],
  );
  /** Chooses the card of a call, unfolding what hides it. */
  const locate = (callId: string) => {
    const found = locateCall(session, open, callId);
    if (!found) return;
    setOpen(found.open);
    choose(found.id);
    setLocated(callId);
  };
  const call = located === null ? undefined : session.calls.get(located);
  return { session, graph, costs, selected, setSelected, toggle, locate, call, node: graph.nodes.find((n) => n.id === selected) };
}

const LANG = "lang";

interface Listed {
  list: SessionList | null;
  /** Why the last request failed; empty when it did not. */
  error: string;
  /** When the list was received. */
  updated: number | null;
  /** Number of times the server came back. */
  revivals: number;
}

/** Changes when the server answers again: what could not be loaded is asked again. */
export const RevivalContext = createContext(0);
function useRevival(error: string, reload: () => void): void {
  const revivals = useContext(RevivalContext);
  const [seen, setSeen] = useState(revivals);
  useEffect(() => {
    if (seen === revivals) return;
    setSeen(revivals);
    if (error) reload();
  }, [seen, revivals, error, reload]);
}

/** Conversations and settings, asked again every few seconds while the page is visible, hardly ever when it is hidden. The last ones received are kept. */
export function useSessionList() {
  const [state, setState] = useState<Listed>({ list: null, error: "", updated: null, revivals: 0 });
  const [answers] = useState(() => new Latest());
  const [poller] = useState(
    () =>
      new Poller(async () => {
        try {
          await answers.take(api.sessions(), (list) => setState((old) => ({ ...old, list, updated: Date.now() })));
          setState((old) => (old.error ? { ...old, error: "", revivals: old.revivals + 1 } : old));
        } catch (e) {
          setState((old) => ({ ...old, error: errorText(e) }));
          throw e;
        }
      }),
  );
  useEffect(() => {
    const visible = () => document.visibilityState === "visible";
    const change = () => poller.show(visible());
    poller.start(visible());
    document.addEventListener("visibilitychange", change);
    return () => {
      document.removeEventListener("visibilitychange", change);
      poller.stop();
    };
  }, [poller]);
  const refresh = useCallback(() => poller.now(), [poller]);
  const { list } = state;
  const change = useCallback(
    async (values: Partial<Settings>) => {
      const settings = await api.settings(values);
      answers.outdate(); // a list asked before the change still holds the former settings
      setState((old) => ({ ...old, list: old.list && { ...old.list, settings } }));
    },
    [answers],
  );
  const lang = list?.settings.lang ?? (localStorage.getItem(LANG) === "en" ? "en" : "fr");
  useEffect(() => {
    localStorage.setItem(LANG, lang);
    document.documentElement.lang = lang;
  }, [lang]);
  return { ...state, refresh, change, l: locale(lang) };
}

/** Last answers, by the function that asked for them. */
const kept = new WeakMap<() => Promise<unknown>, { lang: string; data: unknown }>();

/**
 * Loads something once, and again when `load` or the language changes. `load` must be stable.
 * `keep` shows the last answer at once when the view is opened again, while a new one is asked: `load` must then live outside of it.
 */
export function useLoad<T>(load: () => Promise<T>, keep = false): { data: T | null; error: string; loading: boolean; reload: () => void } {
  const { lang } = useLocale();
  const last = (): T | null => {
    const found = keep ? kept.get(load) : undefined;
    return found?.lang === lang ? (found.data as T) : null;
  };
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>(() => ({
    data: last(),
    error: "",
    loading: true,
  }));
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let current = true;
    setState((old) => ({ data: last() ?? old.data, error: "", loading: true }));
    load().then(
      (data) => {
        if (keep) kept.set(load, { lang, data });
        if (current) setState({ data, error: "", loading: false });
      },
      (e) => current && setState((old) => ({ ...old, error: errorText(e), loading: false })),
    );
    return () => {
      current = false;
    };
  }, [load, turn, lang]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  useRevival(state.error, reload);
  return { ...state, reload };
}

/** Advice on a conversation, asked again when `stage` changes: a new message, or the end of the work. */
export function useCoach(key: string | null, stage: string) {
  const { lang } = useLocale();
  const [state, setState] = useState<{ key: string | null; coach: Coach | null; error: string }>({ key: null, coach: null, error: "" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!key) return;
    let current = true;
    // The events of a conversation arrive in a burst: one request is enough.
    const timer = setTimeout(
      () =>
        api.coach(key).then(
          (coach) => current && setState({ key, coach, error: "" }),
          (e) => current && setState((old) => ({ key, coach: old.key === key ? old.coach : null, error: errorText(e) })),
        ),
      400,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, stage, turn, lang]);
  const mine = state.key === key;
  const error = mine ? state.error : "";
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  useRevival(error, reload);
  return { coach: mine ? state.coach : null, error, reload };
}

const nothing = () => Promise.resolve([]);
/** Comparisons about a conversation, asked again when `stage` changes. */
export function useComparisons(key: string | null, stage: string) {
  const { data, reload } = useLoad(useMemo(() => (key ? () => api.comparisons(key) : nothing), [key]));
  useEffect(() => {
    if (stage) reload();
  }, [stage, reload]);
  // While another conversation loads, the old answer is still there.
  return useMemo(() => (data ?? []).filter((c) => c.source === key || c.tries.some((one) => one.session === key)), [data, key]);
}

/** Current time, refreshed every `seconds`. */
export function useNow(seconds: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return now;
}

/** Says whether the page is at most this wide. Same widths as in styles/responsive.css. */
function widthHook(most: number): () => boolean {
  const query = matchMedia(`(max-width: ${most}px)`);
  const watch = (change: () => void) => {
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  };
  return () => useSyncExternalStore(watch, () => query.matches);
}
/** No room for two columns. */
export const useNarrow = widthHook(1000);
/** The menu goes to the bottom. */
export const usePhone = widthHook(760);

/** A value kept by the browser. */
export function useStored<T extends string>(name: string, initialValue: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => (localStorage.getItem(name) as T | null) ?? initialValue);
  return [
    value,
    useCallback(
      (next: T) => {
        localStorage.setItem(name, next);
        setValue(next);
      },
      [name],
    ),
  ];
}
