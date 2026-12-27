/** Habits seen in the conversations themselves. */
import { join, readObject } from "../files.ts";
import { type Answer, type Call, type Stats, sum } from "../stats.ts";
import { MAIN } from "../transcripts.ts";
import { scriptsOf, works } from "../verify.ts";
import { rule } from "./base.ts";

const WRONG =
  /^(non\b|no\b|nope|pas ça|toujours pas|c'est (?:toujours )?(?:pas|faux)|ça (?:ne )?(?:marche|fonctionne) (?:toujours )?pas|still (?:not|wrong|broken)|it (?:still )?(?:doesn't|does not) work|that's (?:not|wrong)|wrong\b)/i;

/** Calls of each conversation, in order. */
const bySession = (stats: Stats): Call[][] =>
  [...Map.groupBy(stats.turns.entries(), ([key]) => key.slice(0, key.lastIndexOf(":"))).values()].map((turns) =>
    turns.flatMap(([, turn]) => [...turn.calls].flatMap((id) => stats.calls.get(id) ?? [])),
  );

rule("repeated_reads", ({ stats, paths, l: { t, number } }) => {
  const found: { file: string; times: number; size: number }[] = [];
  for (const calls of bySession(stats)) {
    const reads = new Map<string, Call[]>();
    for (const c of calls.filter((c) => c.agent === MAIN)) {
      if (c.name === "Read") reads.set(c.detail, [...(reads.get(c.detail) ?? []), c]);
      // Reading again what was just changed is useful.
      else if (c.name === "Edit" || c.name === "Write") for (const key of reads.keys()) if (key.startsWith(c.detail)) reads.delete(key);
    }
    for (const [file, same] of reads)
      if (same.length >= 4) found.push({ file, times: same.length, size: sum(same.slice(1), (c) => c.size) });
  }
  if (!found.length) return null;
  const worst = found.sort((a, b) => b.size - a.size).slice(0, 3);
  return {
    level: "tip",
    kind: "habit",
    category: "context",
    action: t("Éviter de relire les mêmes fichiers", "Avoid reading the same files again"),
    title: t("Le même fichier est relu plusieurs fois sans avoir changé", "The same file is read several times without having changed"),
    evidence:
      worst.map((f) => `${paths.short(f.file)} ×${f.times}`).join(", ") +
      t(
        `. Environ ${number(sum(found, (f) => f.size) / 3500)} k tokens en double.`,
        `. About ${number(sum(found, (f) => f.size) / 3500)}k tokens twice.`,
      ),
    advice: t(
      "Chaque lecture s'ajoute à la conversation. Souvent, elle est devenue trop longue et Claude perd le fil : /clear, puis une demande qui nomme le fichier et la fonction.",
      "Each read adds to the conversation. Often it has become too long and Claude loses track: /clear, then a request that names the file and the function.",
    ),
  };
});

rule("corrections", ({ stats, l: { t } }) => {
  let worst: string[] = [];
  let row: string[] = [];
  let session = "";
  for (const [key, { text }] of stats.turns) {
    const own = key.slice(0, key.lastIndexOf(":"));
    row = own === session && WRONG.test(text.trim()) ? [...row, text.trim()] : WRONG.test(text.trim()) ? [text.trim()] : [];
    session = own;
    if (row.length > worst.length) worst = row;
  }
  if (worst.length < 3) return null;
  return {
    level: "tip",
    kind: "habit",
    category: "context",
    action: t("Repartir de zéro après deux corrections", "Start over after two corrections"),
    title: t("Plusieurs corrections de suite sur la même demande", "Several corrections in a row on the same request"),
    evidence: t(`${worst.length} de suite : `, `${worst.length} in a row: `) + worst.map((w) => `« ${w.slice(0, 50)} »`).join(", "),
    advice: t(
      "Claude relit chaque essai raté, et s'en inspire. Après deux corrections : /clear, puis une seule demande qui contient ce que tu as appris.",
      "Claude reads each failed try again, and draws on it. After two corrections: /clear, then a single request that holds what you learned.",
    ),
  };
});

/** Fewer code files than this is a small change: a discreet reminder is enough. */
const MANY_FILES = 3;

rule("no_check", ({ groups, l: { t } }) => {
  const all = groups.flatMap(([stats, { cwd }]) => works(stats, scriptsOf(readObject(join(cwd, "package.json")))));
  const [none, failed, unknown] = (["none", "failed", "unknown"] as const).map((proof) => all.filter((w) => w.proof === proof));
  const missing = [...none!, ...failed!];
  if (!missing.length) return null;
  const most = Math.max(...missing.map((w) => w.files));
  const parts = [
    none!.length &&
      t(
        `${none!.length} conversation(s) sans vérification observée après la dernière modification`,
        `${none!.length} conversation(s) with no check seen after the last change`,
      ),
    failed!.length && t(`${failed!.length} dont la dernière vérification a échoué`, `${failed!.length} whose last check failed`),
    unknown!.length && t(`${unknown!.length} au résultat inconnu`, `${unknown!.length} with an unknown result`),
  ].filter(Boolean);
  return {
    level: failed!.length || most >= MANY_FILES ? "tip" : "info",
    kind: "habit",
    category: "quality",
    action: t("Donner à Claude de quoi vérifier son travail", "Give Claude a way to check its work"),
    title: none!.length
      ? t("Du code modifié sans vérification observée ensuite", "Code changed with no check seen afterwards")
      : t("Du code laissé avec une vérification en échec", "Code left with a failed check"),
    evidence: `${parts.join(", ")}. ${t(`Jusqu'à ${most} fichier(s) de code concerné(s).`, `Up to ${most} code file(s) concerned.`)}`,
    advice: t(
      "Ajoute à ta demande la commande qui dit si c'est bon (tests, compilation), et note-la dans CLAUDE.md : Claude corrige alors ses erreurs avant de te répondre. Une commande lancée dans un autre terminal n'est pas visible ici.",
      "Add to your request the command that tells whether it works (tests, build), and write it in CLAUDE.md: Claude then corrects its mistakes before answering you. A command run in another terminal cannot be seen here.",
    ),
  };
});

rule("model_switches", ({ stats, l: { t, usd } }) => {
  const last = new Map<string, Answer>();
  const switched: Answer[] = [];
  for (const a of stats.main()) {
    const before = last.get(a.session);
    if (before && before.model !== a.model && before.context > 50_000 && a.cached < before.context * 0.5) switched.push(a);
    last.set(a.session, a);
  }
  if (switched.length < 2) return null;
  return {
    level: "tip",
    kind: "habit",
    category: "cost",
    action: t("Choisir le modèle au début de la conversation", "Choose the model at the start of the conversation"),
    title: t("Le modèle change en pleine conversation", "The model changes in the middle of a conversation"),
    evidence: t(
      `${switched.length} fois sur une conversation déjà longue, pour ${usd(sum(switched, (a) => a.cost ?? 0))}.`,
      `${switched.length} times on a conversation already long, for ${usd(sum(switched, (a) => a.cost ?? 0))}.`,
    ),
    advice: t(
      "Chaque modèle a son propre cache : après un changement, tout est renvoyé au plein tarif. Change plutôt juste après un /clear.",
      "Each model has its own cache: after a change, everything is sent again at full price. Change right after a /clear instead.",
    ),
  };
});
