import React from "react";
import { toolRoutes } from "./toolRoutes";
import ReactDOM from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { UserShell } from "./components/UserShell";
const AdminPage = React.lazy(() => import("./pages/AdminPage"));
const SharePage = React.lazy(() => import("./pages/SharePage"));
const PrivacyPage = React.lazy(() => import("./pages/PrivacyPage"));
const AboutPage = React.lazy(() => import("./pages/AboutPage"));
const BlogPage = React.lazy(() => import("./pages/BlogPage"));
const BlogPostPage = React.lazy(() => import("./pages/BlogPostPage"));
const PrepPage = React.lazy(() => import("./pages/PrepPage"));
const MatchPredictor = React.lazy(toolRoutes["/predictor"]);
const NotFoundPage = React.lazy(() => import("./pages/NotFoundPage"));
const FreeChessGameReviewPage = React.lazy(() => import("./pages/FreeChessGameReviewPage"));
const FreeVsChesscomPage = React.lazy(() => import("./pages/FreeVsChesscomPage"));
const ChessReviewVsChessdaPage = React.lazy(() => import("./pages/ChessReviewVsChessdaPage"));
const LearnHubPage = React.lazy(() => import("./pages/LearnHubPage"));
const LearnArticlePage = React.lazy(() => import("./pages/LearnArticlePage"));
const OtbBoardPrototypePage = React.lazy(() => import("./pages/OtbBoardPrototypePage"));
const ResourcesPage = React.lazy(() => import("./pages/ResourcesPage"));
const AffiliateDisclosurePage = React.lazy(() => import("./pages/AffiliateDisclosurePage"));
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AppCrashScreen } from "./components/AppCrashScreen";
import { installGlobalErrorHandlers } from "./utils/globalErrorHandlers";
import { safeRemoveItem } from "./utils/safeStorage";
import "./index.css";
import "./studio.css";

installGlobalErrorHandlers();
safeRemoveItem("chessreview-theme");

/** Route changes clear a stuck boundary so navigation is always a way out. */
function RoutedErrorBoundary({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <ErrorBoundary name="route" resetKeys={[location.pathname]}>
      {children}
    </ErrorBoundary>
  );
}

const FairPlay = React.lazy(toolRoutes["/chess-cheat-detection"]);

function RouteLoading({ label }: { label: string }) {
  return (
    <div
      aria-busy="true"
      aria-label={`Loading ${label}`}
      className="grid h-full min-h-[100dvh] place-items-center bg-chess-bg px-6 text-center"
    >
      <div className="flex flex-col items-center gap-3">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-chess-muted">
          ChessReview
        </span>
        <p className="text-lg font-bold tracking-tight text-chess-text">{label}</p>
        <span className="h-[3px] w-32 overflow-hidden rounded-full bg-chess-accent/20">
          <span className="block h-full w-1/2 studio-loader rounded-full bg-chess-accent" />
        </span>
      </div>
    </div>
  );
}

function Root() {
  return (
    <ErrorBoundary
      name="app-root"
      fallback={({ error, reset }) => (
        <AppCrashScreen error={error} onRetry={reset} />
      )}
    >
      <BrowserRouter>
        <RoutedErrorBoundary>
          <React.Suspense fallback={<RouteLoading label="ChessReview" />}>
            <Routes>
            <Route path="/admin" element={<AdminPage />} />
            <Route element={<UserShell />}>
              <Route path="/" element={null} />
              <Route path="/fair-play" element={<Navigate to="/chess-cheat-detection" replace/>}/>
              <Route path="/cheat-detect" element={<Navigate to="/chess-cheat-detection" replace/>}/>
              <Route path="/chess-cheat-detection" element={<React.Suspense fallback={<RouteLoading label="Cheat Detect" />}><FairPlay /></React.Suspense>} />
              <Route
                path="/predictor"
                element={
                  <React.Suspense fallback={<RouteLoading label="Match Predictor" />}>
                    <MatchPredictor />
                  </React.Suspense>
                }
              />
              <Route path="/h2h" element={<Navigate to="/predictor" replace />} />
              <Route path="/predict" element={<Navigate to="/predictor" replace />} />
              <Route path="/prep" element={<PrepPage />} />
              <Route path="/blog" element={<BlogPage />} />
              <Route path="/blog/:slug" element={<BlogPostPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/resources" element={<ResourcesPage />} />
              <Route
                path="/affiliate-disclosure"
                element={<AffiliateDisclosurePage />}
              />
              <Route
                path="/free-chess-game-review"
                element={<FreeChessGameReviewPage />}
              />
              <Route
                path="/free-vs-chesscom-game-review"
                element={<FreeVsChesscomPage />}
              />
              <Route
                path="/chessreview-vs-chessda"
                element={<ChessReviewVsChessdaPage />}
              />
              <Route path="/learn" element={<LearnHubPage />} />
              <Route path="/learn/:slug" element={<LearnArticlePage />} />
              <Route path="/otb" element={<OtbBoardPrototypePage />} />
              <Route path="/3d" element={<Navigate to="/otb" replace />} />
              <Route path="/otb-prototype" element={<Navigate to="/otb" replace />} />
              <Route path="/r/:id" element={<SharePage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
            </Routes>
          </React.Suspense>
        </RoutedErrorBoundary>
        <Analytics />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

const container = document.getElementById("root");

if (container) {
  ReactDOM.createRoot(container).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>
  );
} else {
  // The mount point is missing, so React cannot render the usual UI. Say so in
  // plain HTML rather than failing silently on a blank page.
  const notice = document.createElement("div");
  notice.setAttribute(
    "style",
    "font-family:Inter,system-ui,sans-serif;background:#262421;color:#f1f1f1;" +
      "min-height:100vh;display:flex;align-items:center;justify-content:center;" +
      "padding:24px;text-align:center;line-height:1.6"
  );
  notice.innerHTML =
    "<div><h1 style='font-size:16px;margin:0 0 8px'>ChessReview could not start</h1>" +
    "<p style='font-size:13px;color:#8b8784;margin:0'>Please reload the page. " +
    "If this keeps happening, try a hard refresh.</p></div>";
  document.body.appendChild(notice);
}
