import { summarize } from "./summary";
import { useEffect, useRef, useState } from "react";
import { Chessboard } from "react-chessboard";
import { SiteChrome } from "../components/SiteChrome";
import { usePageSeo } from "../hooks/usePageSeo";
import { games, scan, stats, type Row } from "./scan";
import "./fair.css";

const example = `[Event "Paris, 1858"]
[White "Morphy"]
[Black "Duke of Brunswick and Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
function Report({
  rows,
  title,
  onReset,
  expand,
}: {
  rows: Row[];
  title: string;
  onReset: () => void;
  expand?: () => void;
}) {
  const own = rows.filter((r) => !r.peer);
  const summary = summarize(rows);
  const {
    n,
    level,
    heading,
    flagged,
    percent,
    reason,
    games: matches,
  } = summary;
  const s = stats(own)!;
  const [index, set] = useState(0);
  const [inspect, show] = useState(false);
  const row = own[index] || own[0];
  const ids = matches.map((m) => m.game);
  const section = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => {
    section.current?.focus({ preventScroll: true });
    section.current?.closest("main")?.scrollIntoView({ block: "start" });
  }, []);
  const select = (i: number) => {
    set(i);
    if (window.innerWidth <= 760)
      board.current?.scrollIntoView({ block: "center" });
  };
  const limited = level === "limited";
  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Fair play result"
      className="fp-report"
    >
      <div className="fp-top">
        <b>{title}</b>
        <button type="button" onClick={onReset}>
          ← New check
        </button>
      </div>
      <div className="fp-answer" data-level={level}>
        <div>
          <small>
            Fair play check · {ids.length} {ids.length === 1 ? "game" : "games"}{" "}
            · {own.length} moves
          </small>
          <h2>{heading}</h2>
          {limited ? (
            <p>
              {n === 0
                ? "We couldn’t compare both sides. We need similar ratings and at least ten moves to check per player."
                : n +
                  " " +
                  (n === 1 ? "game qualified. " : "games qualified. ") +
                  reason}
            </p>
          ) : (
            <p>
              In{" "}
              <b>
                {flagged} of {n} comparable games
              </b>
              , the player found the computer’s top move much more often and
              made fewer big mistakes per move than their opponent.
            </p>
          )}
          <p>
            {level === "review"
              ? "Review those games first. Good preparation or easier positions can also explain the gap. Only the platform can investigate further."
              : level === "mixed"
                ? "The difference showed up in some games, but it wasn’t consistent enough to draw a stronger conclusion."
                : level === "none"
                  ? "We found no repeated sign of outside help in this comparison."
                  : expand
                    ? "Add more games to see whether the same pattern keeps showing up."
                    : "A brilliant move or a single strong game can happen in ordinary play."}
          </p>
          {expand && (
            <button type="button" className="fp-go" onClick={expand}>
              Check up to 10 games →
            </button>
          )}
        </div>
        <div className="fp-percent">
          <svg viewBox="0 0 126 126" aria-hidden="true">
            <circle cx="63" cy="63" r="55" stroke="#ffffff12" />
            <circle
              cx="63"
              cy="63"
              r="55"
              stroke="currentColor"
              pathLength="100"
              strokeDasharray={(limited ? s.rate : percent) + " 100"}
              transform="rotate(-90 63 63)"
            />
          </svg>
          <strong>{limited ? s.rate : percent}%</strong>
          <b>
            {limited ? "Moves matching the engine" : "Games with a clear gap"}
          </b>
        </div>
      </div>
      <div className="fp-caution">
        {limited
          ? "The percentage shows how often the player chose the same move as Stockfish."
          : "The percentage counts games where the player stood out."}{" "}
        It can’t tell you the chance they cheated.
      </div>
      <div className="fp-facts">
        <div>
          <b>
            {summary.own.matches} of {s.n} moves
          </b>
          matched the computer’s first choice.
        </div>
        <div>
          <b>
            {summary.own.mistakes} big{" "}
            {summary.own.mistakes === 1 ? "mistake" : "mistakes"}
          </b>
          {summary.own.mistakes
            ? "Each one gave up at least a pawn’s worth of advantage."
            : "No move we checked gave up a full pawn’s worth of advantage."}
        </div>
        <div>
          {s.clocks ? (
            <>
              <b>{s.time} per move</b>was the typical thinking time across{" "}
              {s.clocks} timed moves.
            </>
          ) : (
            <>
              <b>No clock data</b>We couldn’t check how long the player thought.
            </>
          )}
        </div>
      </div>
      <button
        className="fp-toggle"
        aria-expanded={inspect}
        onClick={() => {
          show(!inspect);
          if (inspect)
            requestAnimationFrame(() =>
              section.current
                ?.closest("main")
                ?.scrollIntoView({ block: "start" }),
            );
        }}
      >
        {inspect ? "Hide game details" : "See the games and moves"}{" "}
        <span>{inspect ? "−" : "+"}</span>
      </button>
      {inspect && (
        <>
          <div className="fp-breakdown">
            <h3>Game by game</h3>
            <p>
              Each side’s percentage shows how often they matched the computer.
              Pick a game to see the moves and mistakes.
            </p>
            {matches.map((g) => (
              <button
                key={g.game}
                aria-pressed={row.game === g.game}
                onClick={() => {
                  set(own.findIndex((r) => r.game === g.game));
                  board.current?.scrollIntoView({ block: "center" });
                }}
              >
                <b>vs {g.opponent}</b>
                <span>
                  Player {g.own.rate}%<br />
                  <small>
                    {g.own.mistakes} big{" "}
                    {g.own.mistakes === 1 ? "mistake" : "mistakes"}
                  </small>
                </span>
                <span>
                  {g.comparable ? (
                    <>
                      Opponent {g.other.rate}%<br />
                      <small>
                        {g.other.mistakes} big{" "}
                        {g.other.mistakes === 1 ? "mistake" : "mistakes"}
                      </small>
                    </>
                  ) : (
                    "No comparison"
                  )}
                </span>
                <span>
                  {g.comparable
                    ? g.gap
                      ? "Clear gap"
                      : "No clear gap"
                    : "Excluded"}
                </span>
              </button>
            ))}
          </div>
          <p>
            Average loss per move was {(s.loss / 100).toFixed(2)} pawns. The
            estimated range for matching the engine’s first choice is {s.low}–
            {s.high}%.
          </p>
          <div className="fp-chart">
            <h3>Time and accuracy</h3>
            <p>
              Each column is one decision. Select it to inspect the board below.
            </p>
            {s.clocks > 0 && <small>Thinking time · up to 30s ↑</small>}
            <div className="fp-bars">
              {own.map((r, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={row === r}
                  onClick={() => select(i)}
                  title={
                    r.move +
                    " · " +
                    (r.seconds == null
                      ? "No clock"
                      : r.seconds.toFixed(1) + "s") +
                    " · " +
                    (r.loss / 100).toFixed(2) +
                    " pawns"
                  }
                  aria-label={
                    "Decision " +
                    (i + 1) +
                    ", " +
                    r.move +
                    ", " +
                    (r.loss / 100).toFixed(2) +
                    " pawns"
                  }
                >
                  {s.clocks > 0 && (
                    <span>
                      <i
                        style={{
                          height:
                            r.seconds == null
                              ? 0
                              : Math.min(100, 2 + (r.seconds * 100) / 30) + "%",
                        }}
                      />
                    </span>
                  )}
                  <span>
                    <i
                      style={{ height: Math.min(100, 2 + r.loss / 3) + "%" }}
                    />
                  </span>
                </button>
              ))}
            </div>
            <small>Loss · up to 3 pawns ↓</small>
          </div>
          <div className="fp-grid">
            <div>
              <h3>Explore each decision</h3>
              <p>Choose a square to see the position before the move.</p>
              <div className="fp-key">
                <span>First choice</span>
                <span>Other move</span>
                <span>Lost ≥ 1 pawn</span>
              </div>
              <div className="fp-games">
                {ids.map((id) => {
                  const group = own.filter((r) => r.game === id);
                  return (
                    <div key={id}>
                      <b>vs {group[0].opponent}</b>
                      <div className="fp-dots">
                        {group.map((r) => (
                          <button
                            key={r.move}
                            type="button"
                            aria-label={
                              r.move +
                              ", " +
                              (r.loss / 100).toFixed(2) +
                              " pawns lost"
                            }
                            title={
                              r.move +
                              " · " +
                              (r.loss / 100).toFixed(2) +
                              " pawns"
                            }
                            aria-pressed={r === row}
                            onClick={() => select(own.indexOf(r))}
                            data-kind={
                              r.match
                                ? "match"
                                : r.loss >= 100
                                  ? "loss"
                                  : "other"
                            }
                          >
                            {r.match ? "✓" : r.loss >= 100 ? "!" : "·"}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="fp-board" ref={board}>
              <h3>vs {row.opponent}</h3>
              <Chessboard
                id="fairPosition"
                position={row.fen}
                boardOrientation={
                  row.fen.split(" ")[1] === "w" ? "white" : "black"
                }
                arePiecesDraggable={false}
                animationDuration={0}
              />
              <h3>
                {row.move} · {(row.loss / 100).toFixed(2)} pawns lost
              </h3>
              Engine choice <b>{row.best}</b> ·{" "}
              {row.seconds == null ? "No clock" : row.seconds.toFixed(1) + "s"}{" "}
              {row.url && (
                <a href={row.url} target="_blank" rel="noreferrer">
                  Game ↗
                </a>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
export default function FairPlay() {
  usePageSeo({
    title: "Fair Play | ChessReview",
    description:
      "Explore engine agreement, mistakes and thinking time in completed chess games.",
    path: "/fair-play",
  });
  const [name, N] = useState(""),
    [platform, P] = useState("Chess.com"),
    [speed, S] = useState("blitz"),
    [count, C] = useState(10),
    [pgn, T] = useState("");
  const [canExpand, setCanExpand] = useState(false);
  const [busy, B] = useState(false),
    [progress, F] = useState(0),
    [error, E] = useState(""),
    [rows, R] = useState<Row[]>([]),
    [title, H] = useState("");
  const ref = useRef<AbortController>();
  useEffect(() => () => ref.current?.abort(), []);
  const finished = !busy && rows.length > 0;
  async function run(sample = false, limit = count) {
    setCanExpand(false);
    const a = new AbortController();
    ref.current = a;
    const user = sample ? "Morphy" : name.trim();
    B(true);
    E("");
    F(0);
    R([]);
    H(
      sample
        ? "Morphy · Paris, 1858"
        : user + " · " + platform + (platform === "PGN" ? "" : " · " + speed),
    );
    try {
      const list =
        sample || platform === "PGN"
          ? (sample ? example : pgn)
              .trim()
              .split(/\n(?=\[Event ")/)
              .slice(0, 10)
              .map((pgn) => ({ pgn, url: "" }))
          : await games(user, platform, speed, limit, a.signal);
      if (!list.length)
        throw Error(
          "No recent rated games in this format. Try another speed or paste a PGN.",
        );
      setCanExpand(
        !sample && platform !== "PGN" && limit < 10 && list.length === limit,
      );
      await scan(list, user, a.signal, (r, f) => {
        if (f === 1) R(r);
        F(f);
      });
    } catch (e) {
      R([]);
      E(
        a.signal.aborted
          ? "Scan stopped."
          : e instanceof TypeError
            ? "Could not reach the platform. Paste a completed PGN instead."
            : (e as Error).message,
      );
    } finally {
      B(false);
    }
  }
  return (
    <SiteChrome title="Fair Play">
      <main className="fp">
        {!finished && (
          <>
            <header>
              <div>
                <small>FAIR PLAY CHECK</small>
                <h1>
                  Did anything <i>stand out?</i>
                </h1>
                <p>
                  See whether a player keeps finding the computer’s top moves
                  more often than opponents around their rating.
                </p>
              </div>
              <svg viewBox="0 0 240 170" aria-hidden="true">
                {[34, 56, 78].map((r) => (
                  <circle
                    key={r}
                    cx="120"
                    cy="85"
                    r={r}
                    fill="none"
                    stroke="#a5cc78"
                    strokeOpacity=".28"
                    strokeDasharray={r === 56 ? "4 6" : ""}
                  />
                ))}
                <path d="M4 85H236 M120 3V167" stroke="#a5cc7844" />
                <text
                  x="120"
                  y="120"
                  fontSize="106"
                  fill="#bce78a"
                  textAnchor="middle"
                >
                  ♞
                </text>
                <circle cx="175" cy="30" r="5" fill="#bce78a" />
              </svg>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run();
              }}
            >
              <fieldset disabled={busy}>
                <label>
                  Platform
                  <select value={platform} onChange={(e) => P(e.target.value)}>
                    {["Chess.com", "Lichess", "PGN"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="fp-name">
                  Player
                  <input
                    required
                    maxLength={64}
                    pattern={
                      platform === "PGN" ? ".*\\S.*" : "[A-Za-z0-9_\\-]{2,30}"
                    }
                    placeholder={
                      platform === "PGN" ? "Name in PGN" : "Username"
                    }
                    value={name}
                    onChange={(e) => N(e.target.value)}
                  />
                </label>
                {platform === "PGN" ? (
                  <label className="fp-paste">
                    Completed games · up to 10
                    <textarea
                      maxLength={150000}
                      required
                      value={pgn}
                      placeholder="Paste PGN with player and result headers"
                      onChange={(e) => T(e.target.value)}
                    />
                  </label>
                ) : (
                  <>
                    <label>
                      Game type
                      <select value={speed} onChange={(e) => S(e.target.value)}>
                        {["bullet", "blitz", "rapid"].map((v) => (
                          <option key={v} value={v}>
                            {v[0].toUpperCase() + v.slice(1)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Games
                      <select
                        value={count}
                        onChange={(e) => C(+e.target.value)}
                      >
                        {[1, 5, 10].map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                <button className="fp-go">
                  {busy ? "Scanning…" : "Check games →"}
                </button>
              </fieldset>
              {busy ? (
                <div role="status">
                  {progress
                    ? "Checking moves · " + Math.round(progress * 100) + "%"
                    : "Preparing games…"}{" "}
                  <button type="button" onClick={() => ref.current?.abort()}>
                    Stop scan
                  </button>
                  <progress value={progress} max={1} />
                </div>
              ) : (
                <div>
                  Analysis runs on this device.{" "}
                  <button type="button" onClick={() => run(true)}>
                    Try a sample game →
                  </button>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
            </form>
          </>
        )}
        {finished && (
          <Report
            rows={rows}
            title={title}
            onReset={() => {
              R([]);
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLInputElement>(".fp-name input")
                  ?.focus(),
              );
            }}
            expand={
              canExpand
                ? () => {
                    C(10);
                    run(false, 10);
                  }
                : undefined
            }
          />
        )}
        <aside>
          <details>
            <summary>How do you decide what stands out?</summary>
            <p>
              We check for a repeated gap against opponents within 150 rating
              points. A game qualifies when we can check at least 10 moves for
              each side. A clear gap means the player matched Stockfish’s first
              choice at least 15 percentage points more often and made fewer big
              mistakes per move. A big mistake gives up the equivalent of at
              least one pawn.
            </p>
            <p>
              We need at least five qualifying games, three different opponents
              and 120 moves per side in total. If at least four out of every
              five qualifying games show the gap, we suggest a closer look. Half
              or more, but less than four in five, is a mixed result. Below
              half, we don’t see a consistent gap.
            </p>
            <p>
              We chose these rules to highlight games for review. They haven’t
              been validated as a cheating test. They can miss outside help or
              highlight honest play. We can’t see what was happening off the
              board. Clock times are for context only.
            </p>
          </details>
          <details>
            <summary>Which games and moves count?</summary>
            <p>
              We fetch recent rated standard games, looking back up to three
              available months on Chess.com. Paste up to ten finished games with
              player names and results. We skip duplicates, repeated positions,
              the first eight moves, known opening lines, single legal moves and
              positions where one side is already ahead by four pawns or more.
              We stop after move 50.
            </p>
            <p>
              Stockfish 10 runs on your device at depth 8. Short searches can
              miss tactics. Loss is capped at ten pawns per move. The
              approximate 95% Wilson range assumes independent moves, so it can
              be too narrow. We measure time by comparing consecutive clock
              readings and allowing for increment. Lag and rounding can affect
              the result.
            </p>
            <p>
              <a href="/fair-engine/Copying.txt">Stockfish license</a> ·{" "}
              <a href="https://github.com/niklasf/stockfish.js">
                Engine source
              </a>
            </p>
          </details>
        </aside>
      </main>
    </SiteChrome>
  );
}
