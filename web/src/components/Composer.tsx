import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
import type { Mode, Model, Replay } from "../../../src/shared/types";
import { api, errorText } from "../api";
import { useLocale, useStored } from "../hooks";
import { AutoSwitch, ComposerOptions, ComposerPlace } from "./ComposerParts";
import { FolderPicker } from "./FolderPicker";
import { ErrorText } from "./ui";

interface Props {
  home: string;
  current: string | null;
  /** Folder of the conversation shown. */
  cwd: string;
  /** Conversation started from here: it can carry on. Otherwise a copy of it does. */
  canContinue: boolean;
  context: number;
  running: boolean;
  /** Claude acts without asking, under the control of Claude Code. */
  auto: boolean;
  onAuto: (auto: boolean) => void;
  onStarted: (session: string) => void;
  /** Question asked again: written, but only sent by the user. */
  replay: Replay | null;
  onCancelReplay: () => void;
}

/** Whether the user is in the form: the options only take room while writing. */
function useInside(form: RefObject<HTMLFormElement | null>): [boolean, () => void] {
  const [inside, setInside] = useState(false);
  // Not on blur: Safari does not give the focus to a clicked button or box.
  useEffect(() => {
    if (!inside) return;
    const leave = (e: Event) => e.target instanceof Node && !form.current?.contains(e.target) && setInside(false);
    addEventListener("pointerdown", leave, true);
    addEventListener("focusin", leave);
    return () => {
      removeEventListener("pointerdown", leave, true);
      removeEventListener("focusin", leave);
    };
  }, [inside, form]);
  return [inside, () => setInside(true)];
}

/** Writes a request to Claude: where, with which model, and what it may do. */
export function Composer({ home, current, cwd, canContinue, context, running, auto, onAuto, onStarted, replay, onCancelReplay }: Props) {
  const { t } = useLocale();
  const [prompt, setPrompt] = useState(replay?.text ?? "");
  const [folder, setFolder] = useStored<string>("folder", "");
  const [mode, setMode] = useState<Exclude<Mode, "auto">>(replay ? "read" : "ask");
  const [model, setModel] = useState<Model>(replay?.model ?? "sonnet");
  const [keep, setKeep] = useState(true);
  const [copy, setCopy] = useState(false);
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [inside, enter] = useInside(form);
  const open = inside || prompt !== "";
  /** The chosen project; otherwise the one of the conversation shown. */
  const place = replay?.cwd || folder || cwd || home;
  const continues = canContinue ? keep : copy && current !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || !prompt.trim()) return;
    setSending(true);
    setError("");
    try {
      const { session } = await api.run({
        prompt,
        cwd: place,
        mode: auto ? "auto" : mode,
        model,
        session: continues ? current : null,
        ...(replay && !replay.fresh && { replay: { source: replay.source, turn: replay.turn } }),
      });
      setPrompt("");
      onStarted(session);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="composer" onSubmit={submit} ref={form} onFocus={enter}>
      <ComposerPlace
        folder={continues ? cwd || place : place}
        replay={replay}
        continues={continues}
        onPick={() => setPicking(true)}
        onCancelReplay={onCancelReplay}
      />
      <div className="composer-line">
        <textarea
          aria-label={t("Demande", "Request")}
          rows={open ? 3 : 1}
          required
          value={prompt}
          autoFocus={replay !== null}
          placeholder={
            replay
              ? t(
                  "Cette question ne peut pas être reprise telle quelle : écris-la ici.",
                  "This question cannot be taken as it is: write it here.",
                )
              : t(
                  "Demande quelque chose à Claude… (Cmd ou Ctrl + Entrée pour envoyer)",
                  "Ask Claude something… (Cmd or Ctrl + Enter to send)",
                )
          }
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }}
        />
        <AutoSwitch auto={auto} onAuto={onAuto} />
        {running && current && (
          <button type="button" className="danger" onClick={() => api.stop(current).catch((e) => setError(errorText(e)))}>
            {t("Arrêter", "Stop")}
          </button>
        )}
        <button type="submit" className="primary" disabled={sending || !prompt.trim()}>
          {sending ? t("Lancement…", "Starting…") : t("Envoyer", "Send")}
        </button>
      </div>
      {open && (
        <ComposerOptions
          mode={auto ? null : mode}
          onMode={setMode}
          model={model}
          onModel={setModel}
          follow={current ? { canContinue, continues, context, onChange: canContinue ? setKeep : setCopy } : null}
        />
      )}
      <ErrorText>{error}</ErrorText>
      {picking && (
        <FolderPicker
          folder={place}
          onChoose={(chosen) => {
            setFolder(chosen);
            // Another project means another conversation.
            setKeep(false);
            setCopy(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </form>
  );
}
