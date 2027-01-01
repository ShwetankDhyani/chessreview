import { clockReview, lowLossReview, sourceUrl } from "./clockReview";
import Console from "./Console";
import { Account, type Source } from "./Account";
import { detectSeo, faq } from "./discovery";
import { useEffect, useMemo, useRef, useState } from "react";
import { Signals, GameFiles, Replay, CopySummary } from "./CaseEvidence";
import { evidence } from "./evidence";
import { SiteChrome } from "../components/SiteChrome";
import { emitCoffeePitch } from "../utils/coffeePitch";
import { recordToolEvent } from "../utils/toolStats";
import { usePageSeo } from "../hooks/usePageSeo";
import { games, scan, splitPgns, ImportPaused, type Row } from "./scan";
import {
  accountContext,
  opponentStatus,
  statusLabel,
  type AccountContext,
} from "./status";
import { comparison } from "./comparison";
import {
  Strength,
  VerdictChecklist,
  Comparisons,
  Sequences,
  TechnicalScore,
} from "./ComparisonPanel";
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
  playerBan,
  playerCtx,
}: {
  source?: Source;
  received: number;
  rows: Row[];
  title: string;
  onReset: () => void;
  expand?: () => void;

  playerBan: string | null;
  playerCtx?: AccountContext | null;
}) {
  const [bans, setBans] = useState<Record<string, string>>({});
  const [lookup, setLookup] = useState("");
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);
  async function checkOpponents() {
    if (!source || lookup) return;
    const { platform } = source;
    const names = [
      ...new Set(rows.map((r) => r.opponent.toLowerCase())),
    ].filter((n) => /^[-a-z0-9_]{2,30}$/.test(n));
    const a = new AbortController();
    controller.current = a;
    setLookup("Checking opponent accounts…");
    const { statuses, failed } = await opponentStatus(
      platform,
      names,
      a.signal,
    );
    if (a.signal.aborted) return;
    if (failed.length) {
      try {
        const params = new URLSearchParams({
          view: "opponents",
          platform,
          names: failed.join(","),
        });
        const result = await fetch("/api/game-import?" + params, {
          signal: a.signal,
        });
        if (result.ok || result.status === 429)
          Object.assign(statuses, await result.json());
      } catch {
        /* Keep the successful browser lookups. */
      }
    }
    if (a.signal.aborted) return;
    setBans(statuses);
    const checked = Object.keys(statuses).length;
    setLookup(
      `Checked ${checked} of ${names.length} opponent accounts.` +
        (checked < names.length ? " Some profiles were unavailable." : ""),
    );
  }
  const data = useMemo(() => evidence(rows, source?.speed), [rows, source]);
  const { report: summary, own, score: s, run } = data;
  const { n, heading, reason } = summary;
  const review = useMemo(() => comparison(data), [data]);
  const { card, range } = review;
  const resolvedSpeed = data.speed;
  const lowLoss = useMemo(
    () => lowLossReview(review.eligible.own, source?.speed ?? data.speed),
    [review.eligible.own, source, data.speed],
  );
  const timing = useMemo(() => clockReview(data.games), [data]);
  const { clock } = card.clues;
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
  const replayGame = (game: number) =>
    replay(own.findIndex((r) => r.game === game));
  const limited = summary.tier === "limited";
  if (!s) {
    return (
      <section ref={section} tabIndex={-1} className="fp-report">
        <h1>No player moves to review</h1>
        <p>Try a longer game or check the name in the PGN.</p>
        <button type="button" className="fp-go" onClick={onReset}>
          New check
        </button>
      </section>
    );
  }
  const playerStatus = source ? statusLabel(source.platform, playerBan) : "";
  const flaggedAccount = playerBan === "closed" || playerBan === "fair_play";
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
            playerStatus={playerStatus}
            heading={heading}
            data={data}
            bans={bans}
            comparisonText={[reason, review.summary, timing.text, lowLoss?.text]
              .filter(Boolean)
              .join("\n")}
            card={
              limited ? undefined : { ...card, headline: review.conclusion }
            }
          />
          <button type="button" onClick={onReset}>
            ← New check
          </button>
        </div>{" "}
      </div>
      {source && flaggedAccount && (
        <div role="status" className="case-bans case-player-ban">
          <b>{playerStatus}</b>
          <span>
            The platform hasn’t said which games were affected. Below, we look
            only at the moves and clocks in this sample.
          </span>
        </div>
      )}
      <div className="fp-answer" data-level={!range ? "limited" : card.level}>
        <div className="fp-answer-head">
          <small>
            {received} {received === 1 ? "game" : "games"} scanned ·{" "}
            {own.length} moves checked
          </small>
          <h2>{limited ? heading : review.conclusion}</h2>
          {limited ? (
            <p>{reason}</p>
          ) : !range ? (
            <p>
              {n} matched {n === 1 ? "game" : "games"} against{" "}
              {summary.distinct}{" "}
              {summary.distinct === 1 ? "opponent" : "opponents"}. {reason}
            </p>
          ) : null}
          {expand && (
            <button type="button" className="fp-go" onClick={expand}>
              Check up to 30 games →
            </button>
          )}
        </div>
        <Strength review={review} />
      </div>
      {range && (
        <section className="case-points" aria-label="Points kept in mind">
          <h3>How to read this result</h3>
          <ul>
            {(() => {
              const primary = card.findings.find((f) => f.weight > 0);
              return (
                <li>
                  {primary
                    ? primary.text + "."
                    : "No strong pattern stood out against these opponents."}
                </li>
              );
            })()}
            <li>
              {review.pairs.length >= 3
                ? review.peerLine
                : "Not enough games against similarly rated opponents for a side-by-side comparison."}
            </li>
            {source && !flaggedAccount && <li>{playerStatus}</li>}
            {source &&
              playerCtx &&
              (playerCtx.rating != null ||
                playerCtx.ageDays != null ||
                playerCtx.games != null ||
                playerCtx.winRate != null) && (
                <li>
                  <b>Context:</b>{" "}
                  {[
                    playerCtx.rating != null
                      ? `current ${source.speed} rating ${playerCtx.rating}`
                      : null,
                    playerCtx.ageDays != null
                      ? `account is ${playerCtx.ageDays} days old`
                      : null,
                    playerCtx.games != null
                      ? `${playerCtx.games.toLocaleString()} ${source.speed} games`
                      : null,
                    playerCtx.winRate != null
                      ? `${playerCtx.winRate}% win rate`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  {(playerCtx.ageDays != null && playerCtx.ageDays < 90) ||
                  (playerCtx.winRate != null && playerCtx.winRate >= 65)
                    ? " (new accounts can also be returning players or smurfs)."
                    : "."}
                </li>
              )}
            <li>
              The comparison uses {n} of {received} games against{" "}
              {summary.distinct} distinct {summary.platform} {resolvedSpeed}{" "}
              opponents rated {summary.peerLow}–{summary.peerHigh}. The player’s
              median game rating was {summary.rating}.{" "}
              {card.level === "review"
                ? "Review the games before drawing any conclusions."
                : "Public moves alone can never prove or rule out cheating."}
            </li>
          </ul>
        </section>
      )}
      {range && (
        <>
          <p className="case-counts">
            Peer ranges show the middle 50% of opponents in this sample. We
            average rematches for each opponent. Accuracy and mistakes use
            ChessReview’s own analysis.
          </p>
          <VerdictChecklist review={review} />
        </>
      )}
      <details className="details-drawer">
        <summary>
          See detailed checks &amp; formulas (Clock check · Precise stretches ·
          Rating bars · Technical score)
        </summary>
        {range && (
          <details className="fp-signals score-details" open>
            <summary>How we calculated the {range.score}/100 index</summary>
            <p>
              We checked {summary.decisions} moves in {n} games using a
              comparison of complexity-weighted losses, non-trivial streaks,
              timing, time-pressure drop, and within-sample shifts.
            </p>
            {card.findings.length > 0 && (
              <ul className="case-findings">
                {card.findings.map((f) => (
                  <li key={f.key} data-weight={f.weight}>
                    {f.text}
                  </li>
                ))}
              </ul>
            )}
            <TechnicalScore review={review} replay={replayGame} />
          </details>
        )}
        {timing.total > 0 && (
          <section className="compare sequences">
            <div className="compare-head">
              <h3>Even timing check (technical)</h3>
              <span>Clock check · outside the score</span>
            </div>
            <p>
              {timing.text}{" "}
              {clock?.repeated &&
                !timing.hits.length &&
                "They were steadier than their opponents, but their own thinking times still varied."}
            </p>
            {timing.hits.map(({ first, best, whole }) => (
              <p key={first.game}>
                <b>vs {first.opponent}</b> ·{" "}
                {whole ? "Very steady across the game. " : ""}
                {best && (
                  <>
                    On turns {best.start}–{best.end}, at least 12 of 14 moves
                    took{" "}
                    {best.low === best.high
                      ? best.low + "s each"
                      : best.low + "–" + best.high + "s"}
                    .
                  </>
                )}
              </p>
            ))}
            <details>
              <summary>How this clock check works</summary>
              <p>
                We use{" "}
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                  Lichess’s published timing formulas ↗
                </a>{" "}
                on public clocks, tightened for 1-second rounded exports.
                Rounded clocks, familiar positions and playing habits can all
                produce even timing. This is an independent check — Lichess
                hasn’t reviewed these games.
              </p>
            </details>
          </section>
        )}
        {lowLoss && (
          <div className="compare sequences">
            <div className="compare-head">
              <h3>Low pawn-loss games (descriptive)</h3>
              <span>Move quality · outside the score</span>
            </div>
            <p>{lowLoss.text} Simple positions can make this easier.</p>
            {lowLoss.games.length > 0 && (
              <details>
                <summary>Replay these games ({lowLoss.games.length})</summary>
                {lowLoss.games.map(({ first, average }) => (
                  <div className="seq-short" key={first.game}>
                    <button
                      type="button"
                      onClick={() => replayGame(first.game)}
                    >
                      vs {first.opponent} · {(average / 100).toFixed(3)} pawns
                      per move ↗
                    </button>
                  </div>
                ))}
              </details>
            )}
            <p>
              Reference cutoff from{" "}
              <a
                href={sourceUrl.replace(
                  "Statistics.scala",
                  "PlayerAssessment.scala",
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                Lichess’s {resolvedSpeed} threshold ↗
              </a>{" "}
              on our selected depth-10 moves (not directly comparable to full
              Lichess reviews).
            </p>
          </div>
        )}
        <Sequences review={review} replay={(r) => replay(own.indexOf(r))} />
        <Comparisons
          replay={replayGame}
          review={review}
          speed={source?.speed ?? resolvedSpeed + " (from PGN)"}
        />
      </details>
      {source && (
        <div className="case-account" role="status">
          {lookup || (
            <button type="button" onClick={checkOpponents}>
              Check opponent accounts for closures →
            </button>
          )}
        </div>
      )}
      {(fairPlay.length > 0 || closed.length > 0) && (
        <div className="case-bans">
          {fairPlay.length > 0 ? (
            <>
              <b>
                ⚑ {fairPlay.length} opponent
                {fairPlay.length === 1 ? "" : "s"} in these games had their
                {source?.platform === "Lichess"
                  ? "account marked for a terms violation"
                  : "account closed for fair-play violations"}
              </b>
              <span>{fairPlay.map(([name]) => name).join(", ")}</span>
              <span>
                The platform does not identify which games were affected.
              </span>
            </>
          ) : (
            <b>
              {closed.length} opponent
              {closed.length === 1 ? "’s account is" : "s’ accounts are"} closed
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
          {summary.decisions} moves in total carried enough decisions to measure
          for the rating comparison. We leave out duplicates and games without
          usable positions.
        </p>
        {summary.bar && summary.actual && (
          <p>
            Complexity-weighted loss averaged{" "}
            {summary.actual.weightedLoss.toFixed(1)}% vs{" "}
            {summary.bar.weightedLoss.toFixed(1)}% for matched opponents.
          </p>
        )}
        {review.eligible.hardVsEasy && (
          <p>
            Move difficulty check: average loss was{" "}
            {review.eligible.hardVsEasy.hardLoss.toFixed(1)}% on hard/close
            decisions ({review.eligible.hardVsEasy.hardCount} moves) vs{" "}
            {review.eligible.hardVsEasy.easyLoss.toFixed(1)}% on simpler moves (
            {review.eligible.hardVsEasy.easyCount} moves).
          </p>
        )}
        {review.eligible.shift && (
          <p>
            Within-sample shift ({review.eligible.shift.games} dated games):
            older half {review.eligible.shift.olderAcc.toFixed(1)}% vs newer
            half {review.eligible.shift.newerAcc.toFixed(1)}% (
            {review.eligible.shift.delta >= 0 ? "+" : ""}
            {review.eligible.shift.delta.toFixed(1)} pts).
          </p>
        )}
        {card.clockCorr && (
          <p>
            Thinking-time vs move-complexity correlation:{" "}
            {card.clockCorr.rho.toFixed(2)} across {card.clockCorr.count} timed
            moves (positive is typical human play).
          </p>
        )}
        {clock && (
          <p>
            {clock.text}. This compares the middle half of move times relative
            to each side’s usual pace. It skips time scrambles.
          </p>
        )}
        <Signals data={review.eligible} />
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
            choose={replayGame}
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

  const [playerBan, setPlayerBan] = useState<string | null>(null);
  const [playerCtx, setPlayerCtx] = useState<AccountContext | null>(null);
  const [canExpand, setCanExpand] = useState(false);
  const [busy, B] = useState(false),
    [progress, F] = useState(0),
    [error, E] = useState(""),
    [rows, R] = useState<Row[]>([]),
    [title, H] = useState("");
  const ref = useRef<AbortController>();
  useEffect(() => () => ref.current?.abort(), []);
  const [pause, setPause] = useState<{ platform: string; until: number }>();
  const [now, setNow] = useState(Date.now);
  const wait =
    pause && pause.platform === platform
      ? Math.max(0, Math.ceil((pause.until - now) / 1000))
      : 0;
  useEffect(() => {
    if (!pause) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= pause.until) setPause(undefined);
    }, 1000);
    return () => clearInterval(timer);
  }, [pause]);
  const finished = !busy && rows.length > 0;
  async function run(sample = false, limit = count) {
    setCanExpand(false);
    const a = new AbortController();
    ref.current?.abort();
    ref.current = a;
    const user = sample ? "Morphy" : name.trim();
    setTrace([]);

    setPlayerBan(null);
    setPlayerCtx(null);
    B(true);
    E("");
    F(0);
    // Preserve an existing report when expanding (e.g. 20 -> 30 games) hits a 429.
    const expanding = rows.length > 0 && !sample && platform !== "PGN";
    if (!expanding) R([]);
    H(
      sample
        ? "Morphy · Paris, 1858"
        : user + " · " + platform + (platform === "PGN" ? "" : " · " + speed),
    );
    try {
      const list =
        sample || platform === "PGN"
          ? splitPgns(sample ? example : pgn)
              .slice(0, 30)
              .map((pgn) => ({ pgn, url: "" }))
          : await games(user, platform, speed, limit, a.signal);
      if (expanding) R([]);
      if (!sample && platform !== "PGN") {
        accountContext(platform, user, speed, a.signal).then((ctx) => {
          if (a.signal.aborted) return;
          setPlayerCtx(ctx);
          setPlayerBan(ctx.status ?? "unavailable");
        });
      }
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

      const startedAt = Date.now();
      let finalRows: Row[] = [];
      await scan(list, user, a.signal, (r, f) => {
        if (f === 1) {
          finalRows = r;
          R(r);
        } else {
          setTrace(r);
        }
        F(f);
      });
      if (!a.signal.aborted) {
        emitCoffeePitch("cheat");
        if (!sample) {
          const ev = evidence(
            finalRows,
            platform === "PGN" ? undefined : speed,
          );
          const rev = comparison(ev);
          const sc = rev.range?.score ?? null;
          const verdict = sc == null ? ev.report.heading : rev.conclusion;
          recordToolEvent({
            tool: "cheat",
            username: platform === "PGN" ? "PGN upload" : user,
            platform:
              platform === "Lichess"
                ? "lichess"
                : platform === "PGN"
                  ? "pgn"
                  : "chesscom",
            speed:
              platform === "PGN"
                ? ev.speed === "unknown"
                  ? null
                  : ev.speed
                : speed,
            sampleSize: ev.games.length || list.length,
            score: sc,
            verdict,
            durationMs: Math.max(0, Date.now() - startedAt),
          });
        }
      }
    } catch (e) {
      if (e instanceof ImportPaused) {
        setNow(Date.now());
        setPause({ platform, until: e.until });
        return;
      }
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
        <div className="beta-note">
          <b>Beta</b>
          <span>
            Take these results with a grain of salt. Cheat Detect still needs
            several weeks of testing. It can miss cheating or flag honest play.
            Please don’t accuse anyone based on this report.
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
                        onChange={(e) => {
                          P(e.target.value);
                          E("");
                        }}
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
                    <button disabled={wait > 0} className="fp-go">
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
                      {wait ? "Retry in " + wait + "s" : "Scan games"}
                    </button>
                  </fieldset>
                  <div>
                    Free · No sign-up · Runs on your device
                    <button type="button" onClick={() => run(true)}>
                      Try a sample game →
                    </button>
                  </div>
                  {wait > 0 && (
                    <div className="import-pause">
                      {platform} has temporarily limited game imports. You can
                      wait or paste a completed game now.{" "}
                      <button
                        type="button"
                        onClick={() => {
                          P("PGN");
                          E("");
                        }}
                      >
                        Paste PGN →
                      </button>
                    </div>
                  )}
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
            playerBan={playerBan}
            playerCtx={playerCtx}
            onReset={() => {
              ref.current?.abort();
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
                We compare games from one site and format at a time. We use the
                ratings recorded in each game. Both sides need ten checked
                moves, must be within 150 points of each other and within 150
                points of the sample’s median player rating. Pasted games need a
                recognizable site and time control.
              </p>
              <p>
                We average each side’s results per opponent before comparing the
                player’s mean with the opponent median. The shaded bands show
                the middle 50% of opponents. These are ChessReview measurements
                of selected moves. Neither site supplies these ranges. The
                opponents may be stronger or weaker than the wider player pool.
              </p>
              <p>
                A standout requires accuracy at least five percentage points
                above the median and either five points more top-three matches
                or four points fewer big mistakes. Each measure must also reach
                the stronger edge of its band. A big mistake loses at least a
                pawn of advantage.
              </p>
              <p>
                The beta index gives up to four points each for move quality and
                engine agreement. We also check streaks, timing and changes
                across games. We scale 16 points to 100. Platform account
                actions never change this score.
              </p>
              <p>
                For a precise stretch, we look at eight decisions within ten
                turns. We skip positions with an advantage of three pawns or
                more or a gap of at least 1.5 pawns between the best two moves.
                At least five moves must match Stockfish’s first choice and the
                average loss must be at most 0.15 pawns. We show the lowest-loss
                stretch per game. Longer games offer more chances to find one.
              </p>
              <p>
                When only eight or nine moves were checked, we offer a replay if
                at least two thirds matched the first choice, at least half were
                close decisions and the average loss was at most 0.15 pawns.
                These games never affect the score.
              </p>
              <p>
                Standout games earn one point if they make up at least half the
                sample, or if they include precise stretches against three
                different opponents. At 75% standouts they earn two points
                instead. The timing point can also come from a steadier pace in
                at least three quarters of eight or more games against at least
                five opponents. We divide the middle half’s time range by the
                median move time. The player’s median spread must be at least a
                third smaller. Each side needs ten timed moves outside time
                pressure and a median thinking time of at least two seconds.
              </p>
              <p>
                An initial score needs four distinct matched opponents and 60
                checked moves on each side. A full sample needs five opponents
                and 120 moves on each side. The sensitivity range includes only
                omissions that still meet the minimum. It shows how much one
                game matters. It doesn’t estimate the likelihood of cheating or
                predict future games.
              </p>
              <p>
                After a scan you can check each opponent’s public account status
                and list any accounts the platform has closed, including
                fair-play closures. A closure is the platform’s own decision and
                doesn’t tell us which games were affected.
              </p>
              <p>
                We chose these rules to highlight games for review. They haven’t
                been validated as a cheating test. They can miss outside help or
                highlight honest play. We can’t see what was happening off the
                board. Clock readings can be affected by lag.
              </p>
            </details>
            <details>
              <summary>Which games and moves count?</summary>
              <p>
                We fetch recent rated standard games, looking back up to three
                available months on Chess.com. Paste up to thirty finished games
                with player names and results. Imported games use the format
                reported by the site. For pasted games we estimate time using 40
                increments. At 5+5, Chess.com uses blitz and Lichess uses rapid.
                We skip duplicates, repeated positions, the first eight moves,
                known opening lines, positions with fewer than four legal moves,
                and positions where one side is already ahead by four pawns or
                more. Stockfish stops after move 50. The separate clock check
                uses recorded times throughout the game, including the opening.
                Every other real decision counts, including sharp positions
                where one move is clearly best — obvious replies carry less
                weight.
              </p>
              <p>
                We ask Stockfish for three moves. In the timing comparison we
                exclude the last 10% of the estimated time budget, capped at 30
                seconds. Similar choices are within 0.2 pawns and a stronger
                choice leads by at least 0.7 pawns. Each time comparison needs
                ten readings. The endgame here starts at four or fewer queens,
                rooks, bishops and knights combined. We estimate accuracy from
                changes in winning chances using ChessReview’s accuracy formula.
                Game-to-game variation is the standard deviation of these
                scores.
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
