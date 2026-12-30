import Console from "./Console";
import { Account, type Source } from "./Account";
import { detectSeo, faq } from "./discovery";
import { useEffect, useMemo, useRef, useState } from "react";
import { Signals, GameFiles, Replay, CopySummary } from "./CaseEvidence";
import { evidence } from "./evidence";
import { SiteChrome } from "../components/SiteChrome";
import { usePageSeo } from "../hooks/usePageSeo";
import { games, scan, type Row } from "./scan";
import { accountStatus, opponentStatus } from "./status";
import { scorecard } from "./scorecard";
import "./fair.css";
import Detective from "./Detective";
import "./detect.css";

const example = `[Event "Paris, 1858"]
[White "Morphy"]
[Black "Duke of Brunswick and Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
function Report({
  source,
  received,
  rows,
  title,
  onReset,
  expand,
  bans,
  playerBan,
}: {
  source?: Source;
  received: number;
  rows: Row[];
  title: string;
  onReset: () => void;
  expand?: () => void;
  bans: Record<string, string>;
  playerBan: string | null;
}) {
  const data = useMemo(() => evidence(rows, source?.speed), [rows, source]);
  const { report: summary, own, score: s, run } = data;
  const { n, heading, flagged, percent, reason } = summary;
  const card = useMemo(() => scorecard(data), [data]);
  const [index, set] = useState(0);
  const [inspect, show] = useState(false);
  const row = own[index] || own[0];
  const current = own.filter((r) => r.game === row.game);
  const ids = summary.games.map((m) => m.game);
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
  const replay = (i: number) => {
    set(i);
    show(true);
    requestAnimationFrame(() => {
      const target =
        window.innerWidth <= 760 ? board.current : board.current?.parentElement;
      target?.scrollIntoView({ block: "center" });
    });
  };
  const limited = summary.tier === "limited";
  const fairPlay = Object.entries(bans).filter(
    ([, status]) => status === "fair_play",
  );
  const closed = Object.entries(bans).filter(
    ([, status]) => status === "closed",
  );
  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Cheat Detect report"
      className="fp-report"
    >
      <div className="fp-top">
        <div className="case-person">
          <Detective />
          <div>
            <small>Cheat Detect / Case file</small>
            <h1>{title}</h1>
          </div>
        </div>
        <div className="case-links">
          <CopySummary
            title={title}
            heading={heading}
            data={data}
            bans={bans}
            card={card}
          />
          <button type="button" onClick={onReset}>
            ← New check
          </button>
        </div>{" "}
      </div>
      {playerBan && (
        <div className="case-bans case-player-ban">
          {playerBan === "fair_play" ? (
            <>
              <b>
                ⚑ {source?.platform || "The platform"} closed this player’s
                account for fair-play violations
              </b>
              <span>
                The platform’s own investigation led to that closure. It
                doesn’t tell us which games or time controls were affected, so
                judge each game on its own evidence below.
              </span>
            </>
          ) : (
            <b>⚑ This player’s account is closed on the platform</b>
          )}
        </div>
      )}
      <div className="fp-answer" data-level={limited ? "limited" : card.level}>
        <div>
          <small>
            {received} {received === 1 ? "game" : "games"} scanned ·{" "}
            {own.length} moves checked
          </small>
          <h2>{limited ? heading : card.headline}</h2>
          {limited ? (
            <>
              <p>{reason}</p>
              <p>
                To get a read: paste up to thirty finished games as PGN, scan a
                longer game history, or try another time control — short games
                and quick finishes leave little to check.
              </p>
            </>
          ) : (
            <>
              <p>{card.verdict}</p>
              {card.findings.length > 0 && (
                <ul className="case-findings">
                  {card.findings.map((f) => (
                    <li key={f.key} data-weight={f.weight}>
                      {f.text}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {summary.playedLike != null && summary.rating != null && (
            <p className="fp-playedlike">
              These games carry a rating around <b>{summary.rating}</b>. The
              checked moves played like a{" "}
              <b>~{summary.playedLike}-rated</b> player. A wide, repeated gap
              above their own level is what stands out — not high accuracy by
              itself.
            </p>
          )}
          <p>
            {limited
              ? expand
                ? "Add more games to see whether the same pattern keeps showing up."
                : "A brilliant move or a single strong game can happen in ordinary play."
              : card.grade >= 5
                ? "Review the starred games first. Only the platform can investigate what was happening off the board."
                : "Moves and clock times alone can’t prove anything either way. Only the platform can investigate further."}
          </p>
          {expand && (
            <button type="button" className="fp-go" onClick={expand}>
              Check up to 30 games →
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
            {limited
              ? "Moves matching the engine"
              : "Games above their rating bar"}
          </b>
        </div>
      </div>
      {(fairPlay.length > 0 || closed.length > 0) && (
        <div className="case-bans">
          {fairPlay.length > 0 ? (
            <>
              <b>
                ⚑ {fairPlay.length} opponent
                {fairPlay.length === 1 ? "" : "s"} in these games had their
                account closed for fair-play violations
              </b>
              <span>{fairPlay.map(([name]) => name).join(", ")}</span>
              <span>
                The platform’s own investigation led to those closures. It
                doesn’t tell us which games were affected.
              </span>
            </>
          ) : (
            <b>
              {closed.length} opponent
              {closed.length === 1 ? "’s account is" : "s’ accounts are"}{" "}
              closed
            </b>
          )}
          {closed.length > 0 && (
            <span className="case-bans-note">
              {fairPlay.length > 0
                ? "Also closed, reason not published: " +
                  closed.map(([name]) => name).join(", ")
                : "Platforms also close accounts on request, so a closure alone isn’t evidence of cheating."}
            </span>
          )}
        </div>
      )}
      <div className="fp-caution">
        {limited
          ? "The percentage shows how often the player chose the same move as Stockfish."
          : "The percentage counts games that clearly cleared the player’s own rating bar."}{" "}
        It can’t tell you the chance they cheated.
      </div>
      <Console rows={own} open={replay} />
      <div className="lab-strip">
        <span>{summary.own.matches} best moves</span>
        <span>{summary.own.mistakes} big mistakes</span>
        <span>{s.clocks ? s.time + " median time" : "No clock data"}</span>
      </div>
      <details className="fp-signals">
        <summary>
          Explore the evidence{" "}
          <span>Engine choices · Timing · Accuracy · Rating</span>
        </summary>
        <p className="case-counts">
          We found moves to check in {ids.length} of {received}{" "}
          {received === 1 ? "game" : "games"}. {n} games with{" "}
          {summary.decisions} moves in total carried enough decisions to
          measure against the rating bar. We leave out duplicates and games
          without usable positions.
        </p>
        <Signals data={data} />
        {run && (
          <div className="case-account case-run">
            <b>Longest run of engine matches</b>
            <span>
              {run.length} turns in a row against {run.first.opponent}, starting
              with {run.first.move}. A familiar tactic can also explain a
              streak.
            </span>
            <button type="button" onClick={() => replay(run.start)}>
              Replay the sequence →
            </button>
          </div>
        )}
        {source && <Account source={source} />}
      </details>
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
          <GameFiles
            data={data}
            bans={bans}
            selected={row.game}
            choose={(game) => replay(own.findIndex((r) => r.game === game))}
          />
          <p>
            Average loss per move was {(s.loss / 100).toFixed(2)} pawns. The
            estimated range for matching the engine’s first choice is {s.low}–
            {s.high}%.
          </p>
          <div className="fp-chart">
            <h3>Time and accuracy · vs {row.opponent}</h3>
            <p>
              Each column is one decision. Select it to inspect the board below.
            </p>
            {s.clocks > 0 && <small>Thinking time · up to 30s ↑</small>}
            <div className="fp-bars">
              {current.map((r, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={row === r}
                  onClick={() => select(own.indexOf(r))}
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
                {[row.game].map((id) => {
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
              <Replay key={index} row={row} />
              {current.length > 1 && (
                <div className="case-steps">
                  <button
                    type="button"
                    disabled={row === current[0]}
                    onClick={() => set(index - 1)}
                  >
                    ← Previous
                  </button>
                  <span>
                    {current.indexOf(row) + 1} / {current.length}
                  </span>
                  <button
                    type="button"
                    disabled={row === current[current.length - 1]}
                    onClick={() => set(index + 1)}
                  >
                    Next →
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
export default function FairPlay() {
  usePageSeo(detectSeo);
  const [name, N] = useState(""),
    [platform, P] = useState("Chess.com"),
    [speed, S] = useState("blitz"),
    [count, C] = useState(20),
    [pgn, T] = useState("");
  const [trace, setTrace] = useState<Row[]>([]);
  const [received, setReceived] = useState(0);
  const [source, setSource] = useState<Source>();
  const [bans, setBans] = useState<Record<string, string>>({});
  const [playerBan, setPlayerBan] = useState<string | null>(null);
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
    setTrace([]);
    setBans({});
    setPlayerBan(null);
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
              .slice(0, 30)
              .map((pgn) => ({ pgn, url: "" }))
          : await games(user, platform, speed, limit, a.signal);
      setReceived(list.length);
      setSource(
        sample || platform === "PGN"
          ? undefined
          : { name: user, platform, speed },
      );
      if (!list.length)
        throw Error(
          "No recent rated games in this format. Try another speed or paste a PGN.",
        );
      setCanExpand(
        !sample && platform !== "PGN" && limit < 30 && list.length === limit,
      );
      let lastRows: Row[] = [];
      await scan(list, user, a.signal, (r, f) => {
        lastRows = r;
        if (f === 1) R(r);
        else setTrace(r);
        F(f);
      });
      // Public account-status sweep for every opponent in the scan, straight
      // from the visitor's browser with the server proxy as a fallback.
      if (!sample && platform !== "PGN" && lastRows.length && !a.signal.aborted) {
        const names = [
          ...new Set(lastRows.map((r) => r.opponent.toLowerCase())),
        ].filter((n) => /^[-a-z0-9_]{2,30}$/.test(n));
        opponentStatus(platform, names.slice(0, 40), a.signal)
          .then(({ statuses, failed }) => {
            if (a.signal.aborted) return;
            setBans(statuses);
            if (failed.length)
              fetch(
                "/api/game-import?view=opponents&platform=" +
                  encodeURIComponent(platform) +
                  "&names=" +
                  encodeURIComponent(failed.slice(0, 40).join(",")),
              )
                .then((r) => (r.ok ? r.json() : {}))
                .then((record: Record<string, string>) => {
                  if (!a.signal.aborted)
                    setBans((b) => ({ ...b, ...record }));
                })
                .catch(() => {});
          })
          .catch(() => {});
      // The player's own account status is the single most decisive public
      // fact about them — check it automatically, not behind a button.
      if (!a.signal.aborted)
        accountStatus(platform, user, a.signal).then((status) => {
          if (!a.signal.aborted && status) setPlayerBan(status);
        });
      }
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
    <SiteChrome title="Cheat Detect">
      <main className="fp">
        <div className="lab-nav">
          <span>▣ &nbsp; CHESSREVIEW &nbsp; / &nbsp; INVESTIGATIONS</span>
          <i />
          <span>
            {busy ? "SCANNING" : finished ? "REPORT READY" : "● SYSTEM READY"}
          </span>
        </div>
        {!finished && (
          <>
            <header className={"case-cover" + (busy ? " running" : "")}>
              <div className="case-copy">
                <small>
                  {busy
                    ? "Investigation in progress"
                    : "Free chess cheat detection"}
                </small>
                {busy ? (
                  <>
                    <h1>{progress ? "Checking moves" : "Opening the file"}</h1>
                    <p>{title}</p>
                    <progress
                      aria-label="Scan progress"
                      value={progress || undefined}
                      max={1}
                    />
                    <div className="case-state">
                      <span role="status">
                        {progress
                          ? Math.floor(progress * 100) + "% checked"
                          : "Reading games…"}
                      </span>
                      <button
                        type="button"
                        onClick={() => ref.current?.abort()}
                      >
                        Stop scan
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h1>
                      Cheat <i>Detect</i>
                    </h1>
                    <p>
                      Did your opponent play a little too well? Check recent
                      Chess.com or Lichess games for signs of engine help.
                    </p>
                  </>
                )}
              </div>
              <Detective />
            </header>
            {busy && <Console rows={trace} live />}
            {!busy && (
              <>
                {" "}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run();
                  }}
                >
                  <fieldset disabled={busy}>
                    <label>
                      Platform
                      <select
                        value={platform}
                        onChange={(e) => P(e.target.value)}
                      >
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
                          platform === "PGN"
                            ? ".*\\S.*"
                            : "[A-Za-z0-9_\\-]{2,30}"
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
                        Completed games · up to 30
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
                          <select
                            value={speed}
                            onChange={(e) => S(e.target.value)}
                          >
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
                            {[1, 5, 10, 20, 30].map((n) => (
                              <option key={n}>{n}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    <button className="fp-go">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        aria-hidden="true"
                      >
                        <circle cx="10" cy="10" r="7" />
                        <path d="m15 15 6 6" />
                      </svg>
                      Scan games
                    </button>
                  </fieldset>
                  <div>
                    Free · No sign-up · Runs on your device
                    <button type="button" onClick={() => run(true)}>
                      Try a sample game →
                    </button>
                  </div>
                  {error && <p role="alert">{error}</p>}
                </form>
                <Console />
              </>
            )}
          </>
        )}
        {finished && (
          <Report
            received={received}
            source={source}
            rows={rows}
            title={title}
            bans={bans}
            playerBan={playerBan}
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
                    C(30);
                    run(false, 30);
                  }
                : undefined
            }
          />
        )}
        {!busy && (
          <aside>
            <details>
              <summary>How do you decide what stands out?</summary>
              <p>
                We compare the quality of a player’s moves against the fair bar
                for their own rating, not against their opponents. The bar for
                accuracy, engine agreement and mistakes comes from published
                platform statistics for each rating and time control. A
                standout game clears that bar by a wide margin on accuracy and
                on engine agreement or avoiding big mistakes. A big mistake
                gives up the equivalent of at least one pawn.
              </p>
              <p>
                A full verdict needs five qualifying games with ten or more
                checkable moves each, three different opponents and 120 moves
                in total. Three games, two opponents and 60 moves get a
                labeled first read, and even a single qualifying game gets a
                labeled glimpse — the numbers, with their small weight stated
                plainly. Only a sample with nothing measurable to read gets no
                verdict at all. The report grades what stood out — accuracy,
                engine agreement, mistakes, consistency, streaks, timing and
                games above the bar — and lists each signal that fired with its
                own numbers, so no two reports need to read the same.
              </p>
              <p>
                After a scan we also check every opponent’s public account
                status and list any accounts the platform has closed, including
                fair-play closures. A closure is the platform’s own decision and
                doesn’t tell us which games were affected.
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
                available months on Chess.com. Paste up to thirty finished games
                with player names and results. We skip duplicates, repeated
                positions, the first eight moves, known opening lines, positions
                with fewer than four legal moves, and positions where one side is
                already ahead by four pawns or more. We stop after move 50.
                Every other real decision counts, including sharp positions
                where one move is clearly best — those carry the most signal.
              </p>
              <p>
                We ask Stockfish for three moves. In the timing comparison we
                leave out positions with 30 seconds or less. Similar choices are
                within 0.2 pawns and a stronger choice leads by at least 0.7
                pawns. Each time comparison needs ten readings. The endgame here
                starts at four or fewer queens, rooks, bishops and knights
                combined. We estimate accuracy from changes in winning chances
                using ChessReview’s accuracy formula. Game-to-game variation is
                the standard deviation of these scores.
              </p>
              <p>
                Stockfish 10 runs on your device at depth 10. Short searches can
                miss tactics. Loss is capped at ten pawns per move. The
                approximate 95% Wilson range assumes independent moves, so it
                can be too narrow. We measure time by comparing consecutive
                clock readings and allowing for increment. Lag and rounding can
                affect the result.
              </p>
              <p>
                <a href="/fair-engine/Copying.txt">Stockfish license</a> ·{" "}
                <a href="https://github.com/niklasf/stockfish.js">
                  Engine source
                </a>
              </p>
            </details>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </aside>
        )}
      </main>
    </SiteChrome>
  );
}
