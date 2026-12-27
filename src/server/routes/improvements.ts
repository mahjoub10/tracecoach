/** Improvements accepted from the page: install, remove, try. */
import { isFolder, type Json } from "../../engine/files.ts";
import { beforeAfter } from "../../engine/report.ts";
import { sessionCwd } from "../../engine/sessions.ts";
import type { ImprovementList } from "../../shared/types.ts";
import { DONE, HttpError, type Routes } from "../http.ts";
import type { Services } from "../services.ts";

/** What is installed, and the measures before and after the first improvement. */
async function installed(services: Services): Promise<ImprovementList> {
  const { l } = services;
  const entries = services.improvements.list(l);
  const since = entries.map((e) => e.date).sort()[0];
  return { entries, effect: since ? beforeAfter(await services.groups(), since, l) : null };
}

/** The browser only sends an identifier: the proposal is built again here. */
async function accept(services: Services, { session, everything, id }: Json): Promise<void> {
  const { findings } = await services.report(session ?? null, Boolean(everything));
  await services.improvements.accept(findings, id, services.l);
}

/** Real try of an installed sub-agent, with Haiku. Some need Bash: the page asks for each action. */
async function tryAgent(services: Services, { session, id }: Json): Promise<{ session: string }> {
  const { l, improvements, paths } = services;
  const { t } = l;
  const agent = improvements.list(l).find((e) => e.id === id)?.agent;
  if (!agent) throw new HttpError(404, t("Sous-agent inconnu", "Unknown sub-agent"));
  const cwd = session ? sessionCwd(services.pathOf(session)) : "";
  const prompt = t(
    `Utilise le sous-agent ${agent} pour une très petite tâche en lecture seule : lister les fichiers à la racine du dossier courant. Puis dis en deux phrases s'il a bien répondu.`,
    `Use the ${agent} sub-agent for a very small read-only task: list the files at the root of the current folder. Then say in two sentences whether it answered well.`,
  );
  return services.launch({ prompt, cwd: cwd && isFolder(cwd) ? cwd : paths.home, mode: "ask", model: "haiku" });
}

export const improvementRoutes = (services: Services): Routes => ({
  "GET /api/improvements": () => installed(services),
  "POST /api/improvements/accept": async ({ body }) => {
    await accept(services, body);
    return DONE;
  },
  "POST /api/improvements/undo": async ({ body }) => {
    await services.improvements.undo(String(body.id), services.l);
    return DONE;
  },
  "POST /api/improvements/try": ({ body }) => tryAgent(services, body),
});
