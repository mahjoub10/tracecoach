/** Diagnostic, usage, level and inventory: what the pages show about the habits of the user. */
import { weeklyValue } from "../../engine/account.ts";
import { coach } from "../../engine/coach.ts";
import { isFolder, type Json } from "../../engine/files.ts";
import { guide } from "../../engine/guide.ts";
import { entries, groupOf, habits } from "../../engine/history.ts";
import { inventory } from "../../engine/inventory/index.ts";
import { spending } from "../../engine/report.ts";
import { deepPrompt, toMarkdown } from "../../engine/reportText.ts";
import { PERIODS, retention, usageReport } from "../../engine/usage.ts";
import type { Coach, Guide, Overview, UsageReport } from "../../shared/types.ts";
import { HttpError, type Request, type Routes } from "../http.ts";
import { MODELS } from "../runner.ts";
import type { Services } from "../services.ts";

const reportFor = (services: Services, query: URLSearchParams) => services.report(query.get("session"), query.get("everything") === "true");

async function overview(services: Services): Promise<Overview> {
  const { paths } = services;
  const [groups, account] = await Promise.all([services.groups(), services.account()]);
  const costs = groups.flatMap(([stats]) => [...stats.answers.values()].map((a) => ({ ts: a.ts, cost: a.cost ?? 0 })));
  return { account, spending: spending(groups), weekValue: weeklyValue(account, costs), retention: retention(paths) };
}

async function usage(services: Services, asked: string | null): Promise<UsageReport> {
  const { paths, l } = services;
  const period = PERIODS.find((p) => p === asked) ?? "week";
  return usageReport(await entries(paths), paths, period, await services.account(), l);
}

async function level({ paths, l }: Services): Promise<Guide | null> {
  const groups = habits(await entries(paths), paths).map((e) => e.group);
  return guide(paths, groups, l);
}

/** Advice on one conversation. */
async function coachFor(services: Services, key: string | null): Promise<Coach> {
  const { paths } = services;
  const [stats, config] = groupOf(services.pathOf(key), paths);
  const [{ findings }, groups] = await Promise.all([services.report(key, false), services.groups()]);
  const all = groups.map(([one]) => one);
  return coach(stats, config, findings, all, paths);
}

async function downloadReport(services: Services, { query, response }: Request): Promise<void> {
  const text = toMarkdown(await reportFor(services, query), services.l);
  response
    .writeHead(200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="claude-code-report.md"',
    })
    .end(text);
}

/** The report, read by Claude itself in the folder of the project. */
async function deepAnalysis(services: Services, { session, everything, model }: Json): Promise<{ session: string }> {
  const { t } = services.l;
  if (!MODELS.includes(model)) throw new HttpError(422, t("Modèle invalide", "Invalid model"));
  const data = await services.report(session ?? null, Boolean(everything));
  const { cwd } = data.config;
  if (!isFolder(cwd))
    throw new HttpError(422, t("Le dossier de cette conversation n'existe plus", "The folder of this conversation no longer exists"));
  return services.launch({ prompt: deepPrompt(data, services.l), cwd, mode: "read", model });
}

export const reportRoutes = (services: Services): Routes => ({
  "GET /api/overview": () => overview(services),
  "GET /api/usage": ({ query }) => usage(services, query.get("period")),
  "GET /api/guide": () => level(services),
  "GET /api/coach": ({ query }) => coachFor(services, query.get("session")),
  "GET /api/inventory": () => inventory(services.paths, services.claude, services.l),
  "GET /api/report": ({ query }) => reportFor(services, query),
  "GET /api/report.md": (request) => downloadReport(services, request),
  "POST /api/report/deep": ({ body }) => deepAnalysis(services, body),
});
