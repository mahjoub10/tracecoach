/** Pieces of the form that writes to Claude. */
import type { Locale } from "../../../src/shared/locale";
import type { Mode, Model, Replay } from "../../../src/shared/types";
import { homePath } from "../format";
import { useLocale } from "../hooks";
import { Icon } from "./Icon";
import { ModelSelect } from "./ui";

/** What sending will do, before the name of the folder. */
function placeLabel(replay: Replay | null, continues: boolean, { t }: Locale): string {
  if (replay?.fresh)
    return t("Nouveau départ : cette réponse sera ton nouvel « Avant », dans", 'New start: this answer will be your new "Before", in');
  if (replay) return t("Question rejouée dans une conversation vide, dans", "Question asked again in an empty conversation, in");
  return continues ? t("Suite de la conversation, dans", "Carrying on, in") : t("Nouvelle conversation dans", "New conversation in");
}

interface PlaceProps {
  folder: string;
  replay: Replay | null;
  continues: boolean;
  onPick: () => void;
  onCancelReplay: () => void;
}

/** Where Claude will work. */
export function ComposerPlace({ folder, replay, continues, onPick, onCancelReplay }: PlaceProps) {
  const l = useLocale();
  const { t } = l;
  return (
    <div className="row composer-place">
      <span className="muted">{placeLabel(replay, continues, l)}</span>
      <button
        type="button"
        className="small"
        aria-haspopup="dialog"
        title={
          replay
            ? t("Le même projet que la première fois, pour comparer", "The same project as the first time, to compare")
            : t("Choisir un autre projet", "Choose another project")
        }
        disabled={replay !== null}
        onClick={onPick}
      >
        <Icon name="folder" />
        <span className="excerpt">{homePath(folder)}</span>
        {!replay && <Icon name="down" />}
      </button>
      {replay && (
        <button type="button" className="small" onClick={onCancelReplay}>
          {t("Annuler", "Cancel")}
        </button>
      )}
    </div>
  );
}

export function AutoSwitch({ auto, onAuto }: { auto: boolean; onAuto: (auto: boolean) => void }) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={auto}
      className="switch"
      title={
        auto
          ? t(
              "Claude agit sans te demander. Claude Code vérifie chaque action et bloque celles qu'il juge risquées, mais il peut se tromper.",
              "Claude acts without asking you. Claude Code checks each action and blocks those it finds risky, but it can be wrong.",
            )
          : t("Claude te demande avant chaque action sensible.", "Claude asks you before each sensitive action.")
      }
      onClick={() => onAuto(!auto)}
    >
      <i aria-hidden="true" />
      {auto ? "Auto" : t("Me demander", "Ask me")}
    </button>
  );
}

type AskedMode = Exclude<Mode, "auto">;

interface Follow {
  /** The conversation itself can carry on; otherwise a copy of it does. */
  canContinue: boolean;
  continues: boolean;
  /** Tokens read again by a copy. */
  context: number;
  onChange: (continues: boolean) => void;
}

interface OptionsProps {
  /** null when Claude acts without asking. */
  mode: AskedMode | null;
  onMode: (mode: AskedMode) => void;
  model: Model;
  onModel: (model: Model) => void;
  /** null when no conversation is shown. */
  follow: Follow | null;
}

export function ComposerOptions({ mode, onMode, model, onModel, follow }: OptionsProps) {
  const { t } = useLocale();
  return (
    <div className="row">
      {mode && (
        <select
          aria-label="Permissions"
          title={t(
            "Lecture seule : aucun outil d'écriture, ni Bash, ni MCP. Tes hooks tournent quand même.",
            "Read only: no tool that writes, no Bash, no MCP. Your hooks still run.",
          )}
          value={mode}
          onChange={(e) => onMode(e.target.value as AskedMode)}
        >
          <option value="ask">{t("Me demander", "Ask me")}</option>
          <option value="read">{t("Lecture seule", "Read only")}</option>
          <option value="edit">{t("Peut modifier les fichiers", "Can edit files")}</option>
        </select>
      )}
      <ModelSelect value={model} onChange={onModel} />
      {follow && <FollowBox {...follow} />}
    </div>
  );
}

function FollowBox({ canContinue, continues, context, onChange }: Follow) {
  const { t, tokens } = useLocale();
  const title = canContinue
    ? undefined
    : t(
        "La conversation du terminal n'est pas modifiée. Toute la conversation est relue au premier message.",
        "The conversation in the terminal is not changed. The whole conversation is read again with the first message.",
      );
  return (
    <label title={title}>
      <input type="checkbox" checked={continues} onChange={(e) => onChange(e.target.checked)} />{" "}
      {canContinue
        ? t("Continuer cette conversation", "Carry on with this conversation")
        : t(
            `Partir d'une copie de cette conversation (${tokens(context)} relus)`,
            `Start from a copy of this conversation (${tokens(context)} read again)`,
          )}
    </label>
  );
}
