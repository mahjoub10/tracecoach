/** Requests sent to Claude from the page: where it starts, what it may do, and its questions. */
import { saveTrial } from "../../engine/compare.ts";
import { dirname, exists, isFile, isObject, type Json, join } from "../../engine/files.ts";
import { isWorkFolder, recentFolders } from "../../engine/history.ts";
import { isProject, visibleFolders } from "../../engine/proposals.ts";
import { sessionCwd } from "../../engine/sessions.ts";
import type { FolderView, Mode, Model } from "../../shared/types.ts";
import { DONE, HttpError, type Routes } from "../http.ts";
import { type Job, MODELS, MODES } from "../runner.ts";
import { runIdOf, type Services } from "../services.ts";

const MAX_PROMPT = 100_000;

/** Names of the folders inside one where Claude may start, to choose a project. */
function folderView(services: Services, folder: string | null): FolderView {
  const { paths } = services;
  const path = services.allowedFolder(folder || paths.home);
  const parent = dirname(path);
  // Looking inside each folder of the home would make macOS ask for access to all of them.
  const marked = path !== paths.home;
  return {
    path,
    parent: parent !== path && isWorkFolder(parent, paths) ? parent : null,
    recent: recentFolders(paths),
    memory: isFile(join(path, "CLAUDE.md")),
    folders: visibleFolders(path).map(({ name, path }) => ({
      name,
      path,
      project: marked && (isProject(path) || exists(join(path, ".git"))),
    })),
  };
}

const isValidPrompt = (prompt: unknown): prompt is string =>
  typeof prompt === "string" && prompt.trim() !== "" && prompt.length <= MAX_PROMPT;

function jobFor(services: Services, { prompt, cwd, mode, model, session }: Json): Job {
  if (!isValidPrompt(prompt) || !Object.hasOwn(MODES, mode) || !MODELS.includes(model))
    throw new HttpError(422, services.l.t("Demande, mode ou modèle invalide", "Invalid request, mode or model"));
  const job = { prompt, mode: mode as Mode, model: model as Model };
  if (!session) return { ...job, cwd: services.allowedFolder(cwd) };
  const run = services.runOf(String(session));
  if (run) return { ...job, cwd: run.cwd, resume: run.id };
  // A conversation of the terminal, maybe still open: carry on with a copy.
  const path = services.pathOf(session);
  return { ...job, cwd: services.allowedFolder(sessionCwd(path)), copyOf: runIdOf(session) };
}

/** The first time of a question asked again, when the request is one. */
const sourceOf = (replay: unknown): { source: string; turn: number } | null =>
  isObject(replay) && Number.isInteger(replay.turn) ? { source: String(replay.source), turn: replay.turn as number } : null;

/** Starts Claude; a question asked again is remembered, to compare it. */
async function startRun(services: Services, { replay, ...body }: Json): Promise<{ session: string }> {
  const source = sourceOf(replay);
  if (source) services.pathOf(source.source); // it must still exist
  const started = await services.launch(jobFor(services, body));
  if (source) saveTrial(services.paths, { ...source, session: started.session });
  return started;
}

export const runRoutes = (services: Services): Routes => {
  const { runner } = services;
  return {
    "GET /api/folders": ({ query }) => folderView(services, query.get("path")),
    "POST /api/run": ({ body }) => startRun(services, body),
    "POST /api/stop": async ({ body }) => {
      const run = services.runOf(String(body.session));
      if (!run) throw services.unknownConversation();
      await runner.stop(run.id);
      return DONE;
    },
    "POST /api/answer": ({ body }) => {
      runner.answer(runIdOf(body.session), String(body.id), body.allow === true, body.answers ?? {}, services.l.t);
      return DONE;
    },
    "POST /api/mode": ({ body }) => {
      if (body.mode !== "ask" && body.mode !== "auto") throw new HttpError(422, services.l.t("Mode invalide", "Invalid mode"));
      runner.setMode(runIdOf(body.session), body.mode, services.l.t);
      return DONE;
    },
  };
};
