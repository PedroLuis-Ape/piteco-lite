/** The only screens of the Piteco Lite (docs/piteco-lite/PLANO-DIRETOR-PITECO-LITE.md).
 *
 * One closed list, tested in liteBundle.contract.test.ts. A screen enters the Lite only by being added here and in
 * LiteApp.tsx. Account, cloud, sync, the Personal updater, MCP, AI activity, APE Notebook, recovery, store, classes,
 * admin, glossary, doubts, reinforcement, advanced study, math, exams and the public web pages never do.
 */
export const LITE_ROUTE_PATHS = Object.freeze([
  "/",
  "/dashboard",
  "/folders",
  "/folder/:id",
  "/list/:id",
  "/list/:id/games",
  "/list/:id/study",
  "/list/:id/mixed-study",
  "/create",
  "/import",
  "/local-backup",
  "/trash",
  "/settings",
  "/settings/voice",
  "/settings/sound",
  "/settings/performance",
  "/settings/shortcuts",
  "/settings/about",
  "/help",
  "*",
] as const);

export const LITE_HOME = "/dashboard";
