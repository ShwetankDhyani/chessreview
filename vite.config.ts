import { renderDetectPage } from "./scripts/detectPage";
import {fairGames} from "./server/fairGames.mjs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createGameImportMiddleware } from "./server/gameUrlImport.mjs";
import { createReviewStatsMiddleware } from "./server/reviewStats.mjs";
import { createShareMiddleware } from "./server/reviewSharesApi.mjs";
import { createSavedReviewsMiddleware } from "./server/reviewSavesApi.mjs";
import { createAboutCommentsMiddleware } from "./server/aboutCommentsApi.mjs";
import { createBlogMiddleware } from "./server/blogApi.mjs";
import { createPrepMiddleware } from "./server/prepAnalyze.mjs";

export default defineConfig({
  build: {rollupOptions:{input:["index.html","chess-cheat-detection.html","predictor.html"]}},
  plugins: [
    {name:"cheat-detect-discovery",transformIndexHtml: {order:"pre",handler:renderDetectPage}},
    react(),
    {
      name: "game-import-api",
      configureServer(server) {
        server.middlewares.use((req,res,next) => req.method === "GET" && req.url?.startsWith("/api/game-import?") ? fairGames(req,res) : next());
        server.middlewares.use(createGameImportMiddleware());
        server.middlewares.use(createReviewStatsMiddleware());
        server.middlewares.use(createShareMiddleware());
        server.middlewares.use(createSavedReviewsMiddleware());
        server.middlewares.use(createAboutCommentsMiddleware());
        server.middlewares.use(createBlogMiddleware());
        server.middlewares.use(createPrepMiddleware());
      },
    },
  ],
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["stockfish"],
  },
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
});
