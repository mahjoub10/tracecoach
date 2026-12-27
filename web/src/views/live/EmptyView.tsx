import { useLocale } from "../../hooks";

/** Page without any conversation: a question to ask again, a new one, nothing yet, or a list not received. */
export function EmptyView({ reason }: { reason: "replay" | "blank" | "none" | "loading" | "offline" }) {
  const { t } = useLocale();
  const texts = {
    replay: t(
      "Conversation vide. Ta question est prête ci-dessous : clique sur « Envoyer » pour la rejouer.",
      'Empty conversation. Your question is ready below: click "Send" to ask it again.',
    ),
    blank: t("Conversation vide : écris ta demande ci-dessous.", "Empty conversation: write your request below."),
    none: t("Aucune conversation pour l'instant : écris une demande ci-dessous.", "No conversation yet: write a request below."),
    loading: t("Lecture de tes conversations…", "Reading your conversations…"),
    offline: t(
      "Tes conversations n'ont pas pu être lues. Elles s'afficheront dès que TraceCoach répondra.",
      "Your conversations could not be read. They will show up as soon as TraceCoach answers.",
    ),
  };
  return <p className="empty">{texts[reason]}</p>;
}
