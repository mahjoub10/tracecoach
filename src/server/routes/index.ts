/** Web API: what the page can read and ask for. One file per theme. */
import type { Routes } from "../http.ts";
import type { Services } from "../services.ts";
import { comparisonRoutes } from "./comparisons.ts";
import { improvementRoutes } from "./improvements.ts";
import { reportRoutes } from "./reports.ts";
import { runRoutes } from "./runs.ts";
import { sessionRoutes } from "./sessions.ts";

export const apiRoutes = (services: Services): Routes => ({
  ...sessionRoutes(services),
  ...runRoutes(services),
  ...comparisonRoutes(services),
  ...reportRoutes(services),
  ...improvementRoutes(services),
});
