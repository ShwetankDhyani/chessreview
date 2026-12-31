// Share the same imports between route rendering and navigation intent.
export const toolRoutes = {
  "/": () => import("./App"),
  "/predictor": () => import("./predictor/MatchPredictor"),
  "/chess-cheat-detection": () => import("./fair/FairPlay"),
};

export function warmTool(path: keyof typeof toolRoutes) {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!connection?.saveData) void toolRoutes[path]().catch(() => {});
}
