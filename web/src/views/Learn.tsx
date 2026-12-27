import { useState } from "react";
import type { Account, Guide, Practice } from "../../../src/shared/types";
import { api } from "../api";
import { Badge, Meter, Page, Pending, Section, Table } from "../components/ui";
import { count, price } from "../format";
import { useLoad, useLocale } from "../hooks";
import { commands, parts } from "./learn/texts";

/** The loop of the agent, with the prices of the user. */
function Loop({ guide }: { guide: Guide }) {
  const l = useLocale();
  const { t } = l;
  const { short, long, startTokens } = guide;
  return (
    <Section title={t("Comment marche Claude Code", "How Claude Code works")}>
      <ol className="loop">
        <li>
          <strong>{t("Il charge le décor.", "It sets the scene.")}</strong>{" "}
          {t("Consignes, outils, CLAUDE.md, liste des skills", "Instructions, tools, CLAUDE.md, list of skills")}
          {startTokens !== null &&
            t(` : environ ${count(startTokens, l)} tokens chez toi`, `: about ${count(startTokens, l)} tokens for you`)}
          .
        </li>
        <li>
          <strong>{t("Il lit tout, puis décide.", "It reads everything, then decides.")}</strong>{" "}
          {t(
            "Le modèle relit la conversation entière et répond, ou demande un outil.",
            "The model reads the whole conversation again and answers, or asks for a tool.",
          )}
        </li>
        <li>
          <strong>{t("Claude Code agit.", "Claude Code acts.")}</strong>{" "}
          {t(
            "Il vérifie tes permissions, lance les hooks, exécute l'outil.",
            "It checks your permissions, runs the hooks, executes the tool.",
          )}
        </li>
        <li>
          <strong>{t("Le résultat s'ajoute à la conversation,", "The result is added to the conversation,")}</strong>{" "}
          {t("et on repart à l'étape 2, jusqu'à la réponse finale.", "and it goes back to step 2, until the final answer.")}
        </li>
      </ol>
      <p>
        <strong>
          {t(
            "C'est pour cela que la longueur coûte cher : chaque boucle relit tout.",
            "This is why length is expensive: each loop reads everything again.",
          )}
        </strong>
        {short.average !== null &&
          long.average !== null &&
          t(
            ` Chez toi, une étape coûte en moyenne ${price(short.average, l)} dans une conversation courte (moins de 50 000 tokens) et ${price(long.average, l)} dans une longue (plus de 150 000), soit ${l.number(long.average / short.average, 1)} fois plus.`,
            ` For you, a step costs ${price(short.average, l)} on average in a short conversation (under 50,000 tokens) and ${price(long.average, l)} in a long one (over 150,000), ${l.number(long.average / short.average, 1)} times more.`,
          )}
      </p>
    </Section>
  );
}

/** Models of the account, the latest ones first. */
function Models({ account }: { account: Account }) {
  const l = useLocale();
  const { t } = l;
  const [all, setAll] = useState(false);
  const cost = (value: number | null) => (value === null ? "?" : t(`${value.toLocaleString(l.tag)} $`, `$${value.toLocaleString(l.tag)}`));
  const older = account.models.filter((m) => !m.latest).length;
  return (
    <Section
      title={t("Modèles disponibles", "Available models")}
      note={t(
        "Prix publics de l'API, par million de tokens. Haiku 5.5 coûte cinq fois plus au-delà de 100 000 tokens d'entrée. Dans une conversation : /model.",
        "Public API prices, per million tokens. Haiku 5.5 costs five times more beyond 100,000 input tokens. In a conversation: /model.",
      )}
    >
      <Table
        head={[
          t("Modèle", "Model"),
          t("Pour quoi", "What for"),
          [t("Entrée", "Input"), "num"],
          [t("Sortie", "Output"), "num"],
          t("Pour le lancer", "To start it"),
        ]}
      >
        {account.models
          .filter((m) => all || m.latest)
          .map((m) => (
            <tr key={m.alias}>
              <td className="name">
                <strong>{m.name}</strong>
                {m.latest && m.id === account.defaultModel && <div className="muted">{t("par défaut", "default")}</div>}
              </td>
              <td>{m.description}</td>
              <td className="num">{cost(m.input)}</td>
              <td className="num">{cost(m.output)}</td>
              <td>
                <code>claude --model {m.alias}</code>
              </td>
            </tr>
          ))}
      </Table>
      {older > 0 && (
        <p>
          <button type="button" className="small" onClick={() => setAll(!all)}>
            {all ? t("Seulement les derniers", "Only the latest") : t(`Voir les ${older} anciens`, `See the ${older} older ones`)}
          </button>
        </p>
      )}
    </Section>
  );
}

/** How many good practices are in place. */
function Level({ guide: { level, score, total, next, practices } }: { guide: Guide }) {
  const { t } = useLocale();
  return (
    <section className="block level-card">
      <p className="muted">{t("Ton niveau", "Your level")}</p>
      <p className="big">{level}</p>
      <Meter value={score} max={total} />
      <p className="muted">
        {t(
          `${score} bonnes pratiques sur ${total} évaluées, parmi ${practices.length}.`,
          `${score} good practices out of ${total} judged, among ${practices.length}.`,
        )}{" "}
        {next !== null &&
          (next
            ? t(`Encore ${next} pour le niveau suivant.`, `${next} more for the next level.`)
            : t("Niveau maximum.", "Highest level."))}{" "}
        {t(
          "C'est un repère choisi pour cet outil, pas une note officielle.",
          "This is a marker chosen for this tool, not an official grade.",
        )}
      </p>
    </section>
  );
}

/** Practices still to adopt. */
function Missing({ practices, onImprove }: { practices: Practice[]; onImprove: () => void }) {
  const { t } = useLocale();
  return (
    <Section
      title={t("Prochaines pratiques à adopter", "Next practices to adopt")}
      tools={
        <button type="button" className="primary" onClick={onImprove}>
          {t("Voir les corrections", "See the fixes")}
        </button>
      }
    >
      <ul className="practices">
        {practices.map((p) => (
          <li key={p.id}>
            <div className="row">
              <strong>{p.title}</strong>
              <span className="tag">{p.gain}</span>
            </div>
            <p>{p.how}</p>
            <p className="muted">
              {t("Chez toi : ", "For you: ")}
              {p.proof}.
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Practices already adopted. */
function InPlace({ practices }: { practices: Practice[] }) {
  const { t } = useLocale();
  return (
    <Section title={t("Déjà en place", "Already in place")}>
      <ul className="practices done-list">
        {practices.map((p) => (
          <li key={p.id}>
            <Badge status="good" label={p.title} /> <span className="muted">{p.proof}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Practices that nothing seen called for: they do not count. */
function NotJudged({ practices }: { practices: Practice[] }) {
  const { t } = useLocale();
  return (
    <Section title={t("Sans occasion observée, donc pas comptées", "No occasion seen, so not counted")}>
      <ul className="practices done-list">
        {practices.map((p) => (
          <li key={p.id}>
            {p.title} <span className="muted">{p.proof}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** What each part of Claude Code is for. */
function Parts() {
  const l = useLocale();
  const { t } = l;
  return (
    <Section title={t("À quoi sert chaque brique", "What each part is for")}>
      <Table
        head={[
          t("Brique", "Part"),
          t("Ce que c'est", "What it is"),
          t("Quand l'utiliser", "When to use it"),
          t("Coût en tokens", "Cost in tokens"),
        ]}
      >
        {parts(l).map(([name, ...cells]) => (
          <tr key={name}>
            <td>
              <strong>{name}</strong>
            </td>
            {cells.map((c) => (
              <td key={c}>{c}</td>
            ))}
          </tr>
        ))}
      </Table>
    </Section>
  );
}

/** The commands worth knowing. */
function Commands() {
  const l = useLocale();
  const { t } = l;
  return (
    <Section title={t("Commandes à connaître", "Commands to know")}>
      <Table head={[t("Dans Claude Code", "In Claude Code"), t("À quoi ça sert", "What it is for")]}>
        {commands(l).map(([name, text]) => (
          <tr key={name}>
            <td>
              <code>{name}</code>
            </td>
            <td>{text}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

/** Explains Claude Code with the user's own figures, and measures their progress. */
export function Learn({ onImprove }: { onImprove: () => void }) {
  const { t } = useLocale();
  const { data, error, loading, reload } = useLoad(api.guide, true);
  const account = useLoad(api.overview, true).data?.account;
  if (!data)
    return loading || error ? (
      <Pending error={error} onRetry={reload}>
        {t("Lecture de tes conversations…", "Reading your conversations…")}
      </Pending>
    ) : (
      <p className="empty">{t("Pas encore de conversation à analyser.", "No conversation to analyse yet.")}</p>
    );
  const missing = data.practices.filter((p) => p.done === false);
  const done = data.practices.filter((p) => p.done);
  const others = data.practices.filter((p) => p.done === null);
  return (
    <Page
      title={t("Comprendre", "Learn")}
      intro={t(
        "Comment marche Claude Code, expliqué avec tes propres chiffres.",
        "How Claude Code works, explained with your own figures.",
      )}
    >
      <Level guide={data} />
      {missing.length > 0 && <Missing practices={missing} onImprove={onImprove} />}
      {done.length > 0 && <InPlace practices={done} />}
      {others.length > 0 && <NotJudged practices={others} />}
      <Loop guide={data} />
      <Parts />
      <Commands />
      {account && account.models.length > 0 && <Models account={account} />}
    </Page>
  );
}
