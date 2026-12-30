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
  done,
}: {
  rows: Row[];
  title: string;
  done: boolean;
}) {
  const own = rows.filter((r) => !r.peer),
    peer = stats(rows.filter((r) => r.peer)),
    s = stats(own);
  const [index, set] = useState(0);
  if (!s) return null;
  const row = own[index] || own[0];
  const ids = Array.from(new Set(own.map((r) => r.game)));
  return (
    <section className="fp-report">
      <div className="fp-top">
        <h2>{title}</h2>
        <span>
          {!done
            ? "Scanning…"
            : s.n < 120
              ? "Small sample"
              : "Descriptive report"}{" "}
          · {ids.length} {ids.length === 1 ? "game" : "games"} · {s.n} decisions
        </span>
      </div>
      <div className="fp-metrics">
        <article>
          <small>First choice</small>
          <strong>{s.rate}%</strong>
          <div className="fp-track">
            <div style={{ width: s.rate + "%" }} />
          </div>
          Approx. range {s.low}–{s.high}%
        </article>
        <article>
          <small>Mean loss</small>
          <strong>
            {s.loss} <em>cp</em>
          </strong>
          100 centipawns ≈ one pawn
        </article>
        <article>
          <small>Median think time</small>
          <strong>{s.time}</strong>
          {s.clocks ? s.clocks + " clock readings" : "No usable clock data"}
        </article>
      </div>
      <p>
        {peer
          ? "Opponents within 150 rating points · " +
            peer.n +
            " decisions · " +
            peer.rate +
            "% first choice · " +
            peer.loss +
            " cp mean loss · " +
            peer.time +
            " median"
          : "No comparable opponent decisions in this sample."}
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
              onClick={() => set(i)}
              title={
                r.move +
                " · " +
                (r.seconds == null ? "No clock" : r.seconds.toFixed(1) + "s") +
                " · " +
                r.loss +
                " cp"
              }
              aria-label={
                "Decision " + (i + 1) + ", " + r.move + ", " + r.loss + " cp"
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
                <i style={{ height: Math.min(100, 2 + r.loss / 3) + "%" }} />
              </span>
            </button>
          ))}
        </div>
        <small>Loss · up to 300 cp ↓</small>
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
                        aria-label={r.move + ", " + r.loss + " centipawns lost"}
                        title={r.move + " · " + r.loss + " cp"}
                        aria-pressed={r === row}
                        onClick={() => set(own.indexOf(r))}
                        data-kind={
                          r.match ? "match" : r.loss >= 100 ? "loss" : "other"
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
        <div className="fp-board">
          <Chessboard
            id="fairPosition"
            position={row.fen}
            boardOrientation={row.fen.split(" ")[1] === "w" ? "white" : "black"}
            arePiecesDraggable={false}
            animationDuration={0}
          />
          <h3>
            {row.move} · {row.loss} cp lost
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
    [count, C] = useState(5),
    [pgn, T] = useState("");
  const [busy, B] = useState(false),
    [progress, F] = useState(0),
    [error, E] = useState(""),
    [rows, R] = useState<Row[]>([]),
    [title, H] = useState("");
  const ref = useRef<AbortController>();
  useEffect(() => () => ref.current?.abort(), []);
  async function run(sample = false) {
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
          : await games(user, platform, speed, count, a.signal);
      if (!list.length)
        throw Error(
          "No recent rated games in this format. Try another speed or paste a PGN.",
        );
      await scan(list, user, a.signal, (r, f) => {
        R(r);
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
        <header>
          <div>
            <small>FAIR PLAY　 /　 PLAYER ANALYSIS</small>
            <h1>
              Look beyond <i>accuracy.</i>
            </h1>
            <p>
              See which moves matched Stockfish, what mistakes cost and how long
              each decision took.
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
              Source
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
                placeholder={platform === "PGN" ? "Name in PGN" : "Username"}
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
                  Format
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
                  <select value={count} onChange={(e) => C(+e.target.value)}>
                    {[1, 5, 10].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <button className="fp-go">
              {busy ? "Scanning…" : "Analyze →"}
            </button>
          </fieldset>
          {busy ? (
            <div role="status">
              {progress
                ? Math.round(progress * 100) + "% analyzed"
                : "Preparing games…"}{" "}
              <button type="button" onClick={() => ref.current?.abort()}>
                Stop scan
              </button>
              <progress value={progress} max={1} />
            </div>
          ) : (
            <div>
              Local engine · Public games cached briefly · Pasted PGNs stay on
              device{" "}
              <button type="button" onClick={() => run(true)}>
                Try Morphy’s Opera Game ↗
              </button>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
        {rows.length > 0 && <Report rows={rows} title={title} done={!busy} />}
        <aside>
          <h3>What can these numbers tell you?</h3>
          <p>
            Strong play alone cannot establish cheating.{" "}
            {rows.filter((r) => !r.peer).length < 120
              ? "With fewer than 120 decisions, even a short tactical sequence can skew the result. "
              : ""}
            The comparison uses actual opponents in these games, not a
            population baseline or a probability of cheating.
          </p>
          <details>
            <summary>How the scan works</summary>
            <p>
              We request recent rated standard games, looking back up to three
              available months on Chess.com. Pasted games must include player
              names and a final result. In each game we examine moves 9–50 and
              exclude positions with a single legal move or an engine advantage
              of four pawns or more.
            </p>
            <p>
              Stockfish 10 searches to depth 8. First choice counts exact
              matches. Loss compares evaluations before and after the move,
              capped at 1,000 cp. Shallow searches can miss tactics. The
              approximate 95% Wilson interval assumes independent moves, so it
              may be too narrow. Time uses consecutive clock readings plus
              increment and may include lag or rounding.
            </p>
          </details>
        </aside>
      </main>
    </SiteChrome>
  );
}
