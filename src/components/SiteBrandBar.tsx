import { Crest } from "./StudioArt";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ThemeToggle } from "./ThemeToggle";

function BrandMark() {
  return (
    <>
      <span className="brand-crest"><Crest /></span>
      <span className="min-w-0 font-extrabold tracking-[-0.03em] leading-none inline-flex items-baseline text-[16px] sm:text-[18px]">
        <span className="text-chess-text">Chess</span>
        <span className="cr-text-gradient ml-0.5">Review</span>
        <span className="brand-domain ml-0.5 text-chess-muted font-semibold text-[10px] sm:text-[11px] tracking-normal">
          .org
        </span>
      </span>
    </>
  );
}

/**
 * Shared brand bar — product links (Predictor, Cheat Detect) live in the site footer
 * and profile menu, not here, so the header stays clean on every width.
 */
export function SiteBrandBar({
  trailing,
  title,
  brandAsLink = true,
  showThemeToggle = true,
}: {
  trailing?: ReactNode;
  title?: string;
  brandAsLink?: boolean;
  showThemeToggle?: boolean;
}) {
  const brandInner = (
    <span className="group flex items-center gap-2 sm:gap-2.5 min-w-0">
      <BrandMark />
    </span>
  );

  return (
    <header className="site-brand-header relative z-50 flex h-[var(--app-header-h)] flex-shrink-0 items-center gap-2 sm:gap-3 page-inline-pad shadow-elev-1 after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-chess-accent/35 after:to-transparent">
      {/*
        Blur/fill live on a sibling layer — NOT on the header itself — so
        position:fixed menus (profile, depth) are not trapped by backdrop-filter
        containing blocks, and are not clipped by overflow-hidden.
      */}
      <div
        className="site-brand-backdrop pointer-events-none absolute inset-0 -z-10 bg-chess-panel/95 backdrop-blur-md"
        aria-hidden
      />
      {brandAsLink ? (
        <Link
          to="/"
          className="min-w-0 flex-shrink rounded-lg transition-opacity duration-200 ease-soft hover:opacity-90"
          aria-label="ChessReview home"
        >
          {brandInner}
        </Link>
      ) : (
        <div className="min-w-0 flex-shrink">{brandInner}</div>
      )}

      <div className="min-w-0 flex-1" />

      {title ? (
        <span className="mr-1 hidden text-[11px] font-semibold uppercase tracking-[0.14em] text-chess-muted/80 md:inline">
          {title}
        </span>
      ) : null}

      <div className="flex flex-shrink-0 items-center gap-1 sm:gap-2">
        {showThemeToggle ? <ThemeToggle /> : null}
        {trailing}
      </div>
    </header>
  );
}
