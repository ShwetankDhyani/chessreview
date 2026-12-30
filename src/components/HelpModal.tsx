import { useEffect, useState } from "react";
import { hapticSoft } from "../utils/chessSounds";
import {
  CHESSCOM_MESSAGE_URL,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO,
  supportUrl,
} from "../utils/supportLinks";
export type { SupportLink } from "../utils/supportLinks";

export function HelpModal({
  open,
  onClose,
  initial = "contact",
}: {
  open: boolean;
  onClose: () => void;
  initial?: "contact" | "support";
}) {
  const [tab, setTab] = useState<"contact" | "support">(initial);

  useEffect(() => {
    if (!open) return;
    setTab(initial);
  }, [open, initial]);

  if (!open) return null;

  const supportHref = supportUrl();
  const showSupport = tab === "support";
  const readOnlyContact = initial === "contact";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={() => {
          hapticSoft();
          onClose();
        }}
      />
      <div className="glass-sheet relative w-full sm:max-w-md max-h-[85dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-chess-hairline-strong bg-chess-panel shadow-elev-4 p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:pb-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-chess-accent">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--cr-accent-bright,#b7e587)]"
                aria-hidden
              />
              ChessReview / {readOnlyContact || !showSupport ? "Contact" : "Support"}
            </p>
            <h2
              id="help-title"
              className="mt-1.5 text-lg font-extrabold leading-tight tracking-tight text-chess-text"
            >
              {readOnlyContact || !showSupport ? (
                "Say hello"
              ) : (
                <>
                  No ads. No paywall.{" "}
                  <span className="text-[var(--cr-accent-bright,#b7e587)]">
                    Just solo dev &amp; Stockfish.
                  </span>
                </>
              )}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticSoft();
              onClose();
            }}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-chess-hairline text-chess-muted transition-colors hover:bg-chess-hover hover:text-chess-text"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {readOnlyContact || !showSupport ? (
          <div className="space-y-3 text-sm text-chess-subtext leading-relaxed">
            <p>Share feedback or report a bug — I read every note.</p>
            <div className="flex flex-col gap-2 mt-2">
              <a
                href={SUPPORT_MAILTO}
                className="group inline-flex w-full items-center gap-2.5 rounded-xl border border-chess-hairline bg-chess-bg/45 px-3.5 py-2.5 text-sm text-chess-subtext transition-colors hover:border-chess-border-strong hover:bg-chess-hover/60"
              >
                <span
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-chess-surface/80 text-chess-muted"
                  aria-hidden
                >
                  ✉️
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  Email — {SUPPORT_EMAIL}
                </span>
              </a>
              <a
                href={CHESSCOM_MESSAGE_URL}
                className="group inline-flex w-full items-center gap-2.5 rounded-xl border border-chess-hairline bg-chess-bg/45 px-3.5 py-2.5 text-sm text-chess-subtext transition-colors hover:border-chess-accent/40 hover:bg-chess-accent/10 hover:text-chess-accent"
              >
                <span
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-chess-surface/80 text-chess-muted transition-colors group-hover:text-chess-accent"
                  aria-hidden
                >
                  ♟️
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  Message on Chess.com
                </span>
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm text-chess-subtext leading-relaxed">
            <p className="text-[13px] text-chess-subtext">
              I’m Shwetank, building ChessReview solo — free, unlimited, and
              without forcing anyone to sign up.
            </p>

            <div className="rounded-xl border border-chess-hairline bg-chess-bg/55 p-3.5 text-[12px]">
              <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-chess-muted">
                Estimated monthly upkeep
              </p>
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-chess-subtext">
                    Stockfish engine server
                    <span className="block text-[10.5px] text-chess-muted">
                      6–8 cores · 24 GB RAM (typical cloud cost)
                    </span>
                  </span>
                  <span className="font-mono text-[12px] text-chess-text whitespace-nowrap">
                    ~$40–80/mo
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-chess-subtext">
                    Domain, hosting &amp; CDN
                    <span className="block text-[10.5px] text-chess-muted">
                      scales up as traffic spikes
                    </span>
                  </span>
                  <span className="font-mono text-[12px] text-chess-text whitespace-nowrap">
                    ~$1–20/mo
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-chess-subtext">
                    Dev time &amp; late-night fixes
                    <span className="block text-[10.5px] text-chess-muted">
                      reviews, Cheat Detect, Predictor
                    </span>
                  </span>
                  <span className="font-mono text-[12px] text-chess-text whitespace-nowrap">
                    ~20+ hrs/mo
                  </span>
                </div>
                <div className="my-2 border-t border-chess-hairline" />
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="font-semibold text-chess-text">
                    Cost to you
                  </span>
                  <span className="font-mono font-bold text-[var(--cr-accent-bright,#b7e587)] whitespace-nowrap">
                    $0.00
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-center text-[13px] font-medium text-chess-text">
                If it was worth it, buy me a coffee.
              </p>
              <a
                href={supportHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => hapticSoft()}
                className="cr-btn-primary w-full gap-2 py-3 text-sm"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
                  <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
                  <line x1="6" y1="2" x2="6" y2="4" />
                  <line x1="10" y1="2" x2="10" y2="4" />
                  <line x1="14" y1="2" x2="14" y2="4" />
                </svg>
                <span>Buy me a coffee</span>
                <span aria-hidden>→</span>
              </a>
              <p className="text-center font-mono text-[10px] uppercase tracking-[0.12em] text-chess-muted">
                On Ko-fi · any amount helps
              </p>
            </div>

            <div className="border-t border-chess-hairline pt-3 text-center space-y-1">
              <p className="text-[11px] text-chess-muted leading-snug">
                Short on cash? Zero pressure — sharing the site or using our gear
                recommendations also keeps the lights on.
              </p>
              <a
                href={SUPPORT_MAILTO}
                className="inline-block text-[11px] text-chess-muted hover:text-chess-accent transition-colors"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
