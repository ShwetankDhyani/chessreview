import { useEffect, useState } from "react";
import {
  loadOpeningEco,
  matchOpeningEco,
  type OpeningEcoEntry,
} from "../utils/openingEcoLookup";
import type { ParsedGame } from "./fetchPlayer";
import { score, type ColorMode, type OpeningLine } from "./matchup";

export function ColorChoice({
  mode,
  change,
  a,
  b,
}: {
  mode: ColorMode;
  change: (mode: ColorMode) => void;
  a: string;
  b: string;
}) {
  return (
    <div
      className="mp-color-toggle mp-sides"
      role="group"
      aria-label="Who plays White?"
    >
      {(["balanced", "a_white", "b_white"] as const).map((value, i) => (
        <button
          type="button"
          key={value}
          aria-pressed={mode === value}
          onClick={() => change(value)}
        >
          {i === 0 ? (
            "Equal colors"
          ) : (
            <>
              <span aria-hidden="true">♙ </span>
              {i === 1 ? a || "Player A" : b || "Player B"} as White
            </>
          )}
        </button>
      ))}
    </div>
  );
}

function frequentChoices(games: ParsedGame[], color: "white" | "black") {
  const counts = new Map<string, number>();
  for (const g of games) {
    if (g.color !== color || !g.line) continue;
    const [first, reply] = g.line.split(" ");
    if (!first || (color === "black" && !reply)) continue;
    const key = "1. " + first + (color === "black" ? " " + reply : "");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 2)
    .map(([line, n]) => line + " ×" + n)
    .join(" · ");
}

export function MatchupPanel({
  a,
  b,
  games,
  lines,
  mode,
}: {
  a: string;
  b: string;
  games: ParsedGame[][];
  lines: OpeningLine[];
  mode: ColorMode;
}) {
  const [book, setBook] = useState<OpeningEcoEntry[]>([]);
  const hasLines = lines.length > 0;
  useEffect(() => {
    if (!hasLines) return;
    let mounted = true;
    void loadOpeningEco()
      .then((entries) => {
        if (mounted) setBook(entries);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [hasLines]);
  const tip = [...lines]
    .filter((line) => line.shift && line.wOther != null && line.bOther != null)
    .sort((x, y) => Math.abs(y.shift) - Math.abs(x.shift))[0];
  const whiteName = tip?.white === "a" ? a : b;
  const blackName = tip?.white === "a" ? b : a;
  return (
    <section className="mp-matchup" aria-label="Repertoire comparison">
      <div className="mp-match-head">
        <h3>Where their openings meet</h3>
        <span>Score = wins + ½ draws</span>
      </div>
      <div className="mp-side-stats">
        {[a, b].map((name, i) => {
          const player = games[i];
          const recent = player.slice(0, 20);
          return (
            <article key={i}>
              <strong>{name}</strong>
              <div>
                {(["white", "black"] as const).map((color) => {
                  const group = player.filter((g) => g.color === color);
                  const assigned =
                    (mode === "a_white") === (i === 0) ? "white" : "black";
                  const active = mode === "balanced" || assigned === color;
                  return (
                    <span key={color} className={active ? "is-active" : ""}>
                      {color === "white" ? "White" : "Black"}{" "}
                      <b>{group.length ? score(group) + "%" : "—"}</b> ·{" "}
                      {group.length} games
                    </span>
                  );
                })}
              </div>
              {(["white", "black"] as const).map((color) => {
                if (
                  mode !== "balanced" &&
                  ((mode === "a_white") === (i === 0)) !== (color === "white")
                )
                  return null;
                const choices = frequentChoices(player, color);
                return (
                  choices && (
                    <small key={color} className="mp-common-moves">
                      {color === "white" ? "As White" : "As Black"} · {choices}
                    </small>
                  )
                );
              })}
              <small>
                {recent.length
                  ? `Last ${recent.length} · ${score(recent)}% score · Latest game in sample ${new Date(recent[0].endTime).toISOString().slice(0, 10)}`
                  : "No matching games"}
              </small>
            </article>
          );
        })}
      </div>
      {lines.length ? (
        <>
          {tip && (
            <aside className="mp-prepare">
              <strong>Line to prepare · {tip.moves}</strong>
              <p>
                {whiteName} scores {tip.wScore}% with White here, compared with{" "}
                {tip.wOther}% in other lines. {blackName} scores {tip.bScore}%
                with Black here, compared with {tip.bOther}% elsewhere. After
                accounting for opposition, this line favors{" "}
                {tip.shift > 0 ? whiteName : blackName}.
              </p>
            </aside>
          )}
          {lines.map((line) => {
            const title =
              matchOpeningEco(
                line.moves.replace(/\d+\. /g, "").split(" "),
                book,
              )?.name || line.name;
            const [w, bl] = line.white === "a" ? [a, b] : [b, a];
            const favorite = line.shift > 0 ? w : bl;
            return (
              <div className="mp-variation" key={line.white + line.moves}>
                <div>
                  <strong>{line.moves}</strong>
                  {title && <small>{title}</small>}
                </div>
                <div>
                  <b>{w} · White</b>
                  <span>
                    {line.wScore}% in {line.wGames} games
                  </span>
                  <meter
                    min="0"
                    max="100"
                    value={line.wScore}
                    aria-label={w + " score"}
                  />
                </div>
                <div>
                  <b>{bl} · Black</b>
                  <span>
                    {line.bScore}% in {line.bGames} games
                  </span>
                  <meter
                    min="0"
                    max="100"
                    value={line.bScore}
                    aria-label={bl + " score"}
                  />
                </div>
                <div>
                  {line.shift ? (
                    <strong>Favors {favorite}</strong>
                  ) : (
                    <span>Context only</span>
                  )}
                  <small>
                    {line.shift
                      ? Math.abs(line.shift) + " model points"
                      : "No adjustment"}
                  </small>
                </div>
              </div>
            );
          })}
          <p>
            Each percentage is the share of points earned across the games
            shown. We compare each line with other openings played with the same
            pieces, allowing for opponent strength. Small samples carry less
            weight.
          </p>
        </>
      ) : (
        <p>
          No common line repeated at least twice by each player in these colors.
          Openings have no effect on this forecast.
        </p>
      )}
    </section>
  );
}
