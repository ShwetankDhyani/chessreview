import { MatchArt } from "../components/StudioArt";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { SiteChrome } from "../components/SiteChrome";
import { emitCoffeePitch } from "../utils/coffeePitch";
import { recordToolEvent } from "../utils/toolStats";
import { usePageSeo } from "../hooks/usePageSeo";
import { safeGetItem, safeGetJson } from "../utils/safeStorage";
import {
  fetchPlayerSnapshot,
  type PlayerSnapshot,
  type PredictorPlatform,
  type PredictorSpeed,
} from "./fetchPlayer";
import {
  predictMatch,
  type ColorMode,
  type FactorItem,
} from "./model";
import {ColorChoice, MatchupPanel} from "./MatchupPanel";
import {readMode} from "./matchup";
import FidePredictor from "./FidePredictor";
import "./predictor.css";

type LinkedProfile = { name: string; platform: "chesscom" | "lichess" };

function readActiveProfile(): LinkedProfile | null {
  try {
    const profiles = safeGetJson<LinkedProfile[]>("cr_profiles", []);
    if (!Array.isArray(profiles) || profiles.length === 0) {
      const name = safeGetItem("cr_username");
      const platform = (safeGetItem("cr_platform") ?? "chesscom") as PredictorPlatform;
      if (!name) return null;
      return { name, platform: platform === "lichess" ? "lichess" : "chesscom" };
    }
    const idx = Number(safeGetItem("cr_active_profile_idx") ?? "0");
    const i = Number.isFinite(idx) ? Math.max(0, Math.min(profiles.length - 1, idx)) : 0;
    const p = profiles[i];
    if (!p?.name) return null;
    return { name: p.name, platform: p.platform === "lichess" ? "lichess" : "chesscom" };
  } catch {
    return null;
  }
}

function PlayerCard({
  player,
  last10,
  side,
  favored,
}: {
  player: PlayerSnapshot;
  last10: ("W" | "D" | "L")[];
  side: "a" | "b";
  favored: boolean;
}) {
  return (
    <div
      className={`mp-player ${side === "b" ? "right" : ""} ${
        favored ? (side === "a" ? "fav-a" : "fav-b") : ""
      }`}
    >
      {player.avatar ? (
        <img className="mp-avatar" src={player.avatar} alt={player.displayName} />
      ) : (
        <div className="mp-avatar" aria-hidden="true">
          {player.displayName.slice(0, 1).toUpperCase()}
        </div>
      )}
      <div className="mp-player-meta">
        <div className="mp-player-name">
          {player.title && <span className="mp-title-tag">{player.title}</span>}
          <a href={player.profileUrl} target="_blank" rel="noopener noreferrer">
            {player.displayName}
          </a>
        </div>
        <div className="mp-player-sub">
          {player.currentRating} {player.speed}
          {player.peakRating ? ` · peak ${player.peakRating}` : ""}
          {player.ageDays != null
            ? player.ageDays < 365
              ? ` · ${player.ageDays}d old`
              : ` · ${(player.ageDays / 365).toFixed(1)}y`
            : ""}
        </div>
        {last10.length > 0 && (
          <div className="mp-spark" title="Last 10 rated games (newest first)">
            {last10.map((r, i) => (
              <i key={i} data-r={r}>
                {r}
              </i>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FactorCard({
  factor,
  nameA,
  nameB,
}: {
  factor: FactorItem;
  nameA: string;
  nameB: string;
}) {
  const shift = factor.eloShift;
  const side: "a" | "b" | "even" = shift >= 5 ? "a" : shift <= -5 ? "b" : "even";
  const pct = Math.min(50, Math.round((Math.abs(shift) / 140) * 50));
  return (
    <article className="mp-card">
      <div className="mp-card-top">
        <span>{factor.label}</span>
        <em data-side={side}>
          {side === "even"
            ? "Even"
            : side === "a"
              ? `+${shift} ${nameA.slice(0, 8)}`
              : `+${Math.abs(shift)} ${nameB.slice(0, 8)}`}
        </em>
      </div>
      <div className="mp-card-vals">
        <b>{factor.aDisplay}</b>
        <b>{factor.bDisplay}</b>
      </div>
      <div className="mp-tug" aria-hidden="true">
        {side === "a" && <i className="a" style={{ width: `${Math.max(4, pct)}%` }} />}
        {side === "b" && <i className="b" style={{ width: `${Math.max(4, pct)}%` }} />}
      </div>
      <p>{factor.summary}</p>
    </article>
  );
}

export default function MatchPredictor() {
  const linked = useMemo(() => readActiveProfile(), []);
  const [searchParams] = useSearchParams();
  const [platform, setPlatform] = useState<PredictorPlatform | "fide">(
    searchParams.get("p") === "fide" ? "fide" : searchParams.get("p") === "lichess"
      ? "lichess"
      : searchParams.get("p") === "chesscom"
        ? "chesscom"
        : (linked?.platform ?? "chesscom"),
  );
  const [playerAInput, setPlayerAInput] = useState(
    (searchParams.get("p") !== "fide" && searchParams.get("a")) || linked?.name || "",
  );
  const [playerBInput, setPlayerBInput] = useState(
    searchParams.get("p") === "fide" ? "" : searchParams.get("b") || searchParams.get("u") || "",
  );
  const [speed, setSpeed] = useState<PredictorSpeed>(
    (["bullet", "blitz", "rapid"].includes(searchParams.get("s") || "")
      ? searchParams.get("s")
      : "blitz") as PredictorSpeed,
  );
  const [colorMode, setColorMode] = useState<ColorMode>(()=>readMode(searchParams.get("color")));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pair, setPair] = useState<{
    a: PlayerSnapshot;
    b: PlayerSnapshot;
  } | null>(null);
  const abortRef = useRef<AbortController>();
  const autoRan = useRef(false);

  usePageSeo({
    title: "Chess Match Predictor — Win / Draw / Loss Odds | ChessReview",
    description:
      "Predict Chess.com and Lichess matches from recent games or compare FIDE players by name or ID for standard, rapid and blitz score projections.",
    path: "/predictor",
  });

  useEffect(() => () => {
    abortRef.current?.abort();
    // A remount must be able to restart an interrupted shared matchup.
    autoRan.current = false;
  }, []);

  async function runPredict(
    uA: string,
    uB: string,
    plat: PredictorPlatform,
    spd: PredictorSpeed,
  ) {
    const cleanA = uA.trim();
    const cleanB = uB.trim();
    if (!cleanA || !cleanB) {
      setError("Enter both player usernames from the same platform.");
      return;
    }
    if (cleanA.toLowerCase() === cleanB.toLowerCase()) {
      setError("Pick two different players to compare.");
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError("");
    setPair(null);

    setCopied(false);
    const startedAt = Date.now();
    try {
      const snapA = await fetchPlayerSnapshot(plat, cleanA, spd, ctrl.signal);
      const snapB = await fetchPlayerSnapshot(plat, cleanB, spd, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setPair({ a: snapA, b: snapB });
      emitCoffeePitch("predictor");
      const pred = predictMatch(snapA, snapB, colorMode);
      recordToolEvent({
        tool: "predictor",
        username: snapA.displayName,
        opponentUsername: snapB.displayName,
        platform: plat,
        speed: spd,
        sampleSize: snapA.games.length + snapB.games.length,
        aWinPct: Math.round(pred.aWin * 10) / 10,
        bWinPct: Math.round(pred.bWin * 10) / 10,
        durationMs: Math.max(0, Date.now() - startedAt),
      });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(
        e instanceof Error
          ? e.message
          : "Could not load both profiles. Check usernames and try again.",
      );
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    if (autoRan.current || platform === "fide" || searchParams.get("p") === "fide") return;
    const qa = searchParams.get("a") || linked?.name || "";
    const qb = searchParams.get("b") || searchParams.get("u") || "";
    if (qa && qb && qa.toLowerCase() !== qb.toLowerCase()) {
      autoRan.current = true;
      void runPredict(qa, qb, platform, speed);
    }
  }, [searchParams, linked, platform, speed]);

  const prediction = useMemo(() => {
    if (!pair) return null;
    return predictMatch(pair.a, pair.b, colorMode);
  }, [pair, colorMode]);

  function invalidateMatch() {
    abortRef.current?.abort();
    setLoading(false);
    setPair(null);
    setError("");
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (platform === "fide") return;
    void runPredict(playerAInput, playerBInput, platform, speed);
  };

  const runDemo = () => {
    setPlatform("chesscom");
    setSpeed("blitz");
    setPlayerAInput("MagnusCarlsen");
    setPlayerBInput("Hikaru");
    void runPredict("MagnusCarlsen", "Hikaru", "chesscom", "blitz");
  };

  const copySummary = async () => {
    if (!pair || !prediction) return;
    const text = [
      `ChessReview Match Predictor (${pair.a.speed.toUpperCase()} · ${pair.a.platform === "lichess" ? "Lichess" : "Chess.com"})`,
      `${pair.a.displayName} (${pair.a.currentRating}) vs ${pair.b.displayName} (${pair.b.currentRating})`,
      `Win: ${pair.a.displayName} ${prediction.aWin.toFixed(1)}% · Draw ${prediction.draw.toFixed(1)}% · ${pair.b.displayName} ${prediction.bWin.toFixed(1)}%`,
      `10-game match projection: ${prediction.predicted10.a.toFixed(1)} – ${prediction.predicted10.b.toFixed(1)} (${prediction.confidence} data coverage)`,
      prediction.verdictTitle,
      colorMode === "balanced" ? "Equal colors" : (colorMode==="a_white" ? pair.a.displayName : pair.b.displayName) + " as White",
      "https://www.chessreview.org/predictor?" + new URLSearchParams({p:pair.a.platform,a:pair.a.username,b:pair.b.username,s:pair.a.speed,color:colorMode}),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const platformField = (
    <label>
      Platform
      <select
        value={platform}
        onChange={(event) => {
          invalidateMatch();
          setPlatform(event.target.value as PredictorPlatform | "fide");
        }}
      >
        <option value="chesscom">Chess.com</option>
        <option value="lichess">Lichess</option>
        <option value="fide">FIDE</option>
      </select>
    </label>
  );

  return (
    <SiteChrome title="Match Predictor">
      <main className="mp">
        <div className="mp-nav">
          <span>▣ &nbsp; CHESSREVIEW &nbsp; / &nbsp; MATCH LAB</span>
          <i />
          <span>
            {platform === "fide" ? "FIDE RATINGS" : loading ? "ANALYZING PROFILES" : pair ? "PREDICTION READY" : "● READY"}
          </span>
        </div>

        <header className="mp-hero">
          <MatchArt />
          <small>{platform === "fide" ? "Over-the-board chess" : "Free multi-factor chess odds"}</small>
          <h1>
            Match <i>Predictor</i>
          </h1>
          <p>
            {platform === "fide"
              ? "Choose two players by name or FIDE ID. We’ll check their ratings and look for recent tournament games, color results and opening choices."
              : "Compare recent form, results with each color and openings both players know. Choose Chess.com, Lichess or FIDE."}
          </p>
        </header>

        {platform === "fide" ? (
          <FidePredictor params={searchParams} platform={platformField} />
        ) : (
        <>
        <form className="mp-form" onSubmit={onSubmit}>
          <div className="mp-form-grid">
            {platformField}
            <label>
              Player A
              <input
                required
                placeholder="Username A"
                value={playerAInput}
                onChange={(e) => {invalidateMatch(); setPlayerAInput(e.target.value)}}
              />
            </label>
            <div className="mp-vs-pill" aria-hidden="true">
              VS
            </div>
            <label>
              Player B
              <input
                required
                placeholder="Username B"
                value={playerBInput}
                onChange={(e) => {invalidateMatch(); setPlayerBInput(e.target.value)}}
              />
            </label>
            <label>
              Format
              <select
                value={speed}
                onChange={(e) => {invalidateMatch(); setSpeed(e.target.value as PredictorSpeed)}}
              >
                <option value="bullet">Bullet</option>
                <option value="blitz">Blitz</option>
                <option value="rapid">Rapid</option>
              </select>
            </label>
            <button type="submit" className="mp-go" disabled={loading}>
              {loading ? "Predicting…" : "Predict →"}
            </button>
          </div>
          {!pair && <ColorChoice mode={colorMode} change={setColorMode} a={playerAInput} b={playerBInput} />}
          <div className="mp-form-foot">
            <span>Up to 80 rated games each · Change colors instantly</span>
            <button type="button" className="mp-demo-btn" onClick={runDemo}>
              Try GM Clash (Magnus vs Hikaru) →
            </button>
          </div>
          {error && (
            <p className="mp-error" role="alert">
              {error}
            </p>
          )}
        </form>

        {loading && (
          <div className="mp-loading" role="status">
            <strong>Checking up to 80 recent rated games per player…</strong>
            <span>
              Comparing opponent strength, recent activity, clock results, colors,
              openings &amp; direct head-to-head.
            </span>
          </div>
        )}

        {pair && prediction && !loading && (
          <section className="mp-arena" aria-label="Match prediction report">
            <div className="mp-arena-top">
              <ColorChoice mode={colorMode} change={value=>{setColorMode(value);setCopied(false)}} a={pair.a.displayName} b={pair.b.displayName}/>
              <div className="mp-actions">
                <button type="button" className="mp-btn-ghost" onClick={copySummary}>
                  {copied ? "Copied ✓" : "Copy prediction"}
                </button>
                <button
                  type="button"
                  className="mp-btn-ghost"
                  onClick={() => {
                    setPair(null);
                    setError("");
                  }}
                >
                  Reset
                </button>
              </div>
            </div>

            {(!pair.a.games.length || !pair.b.games.length) && <p className="mp-error" role="status">Recent games unavailable for {[pair.a,pair.b].filter(p=>!p.games.length).map(p=>p.displayName).join(" and ")}. Only ratings, format experience and the default color advantage can affect the edge.</p>}
            {(pair.a.archiveOnly || pair.b.archiveOnly) && <p className="mp-note">Using the last available game rating for {[pair.a,pair.b].filter(p=>p.archiveOnly).map(p=>p.displayName).join(" and ")}. Full profile statistics were unavailable.</p>}
            {prediction.h2h.total > 0 && (
              <div className="mp-h2h-banner">
                Direct recent H2H found: {pair.a.displayName} {prediction.h2h.aWins} –{" "}
                {prediction.h2h.draws} – {prediction.h2h.bWins} {pair.b.displayName} (
                {prediction.h2h.total} game{prediction.h2h.total === 1 ? "" : "s"})
              </div>
            )}

            <div className="mp-versus">
              <PlayerCard
                player={pair.a}
                last10={prediction.metricsA.last10}
                side="a"
                favored={prediction.aWin > prediction.bWin + 1}
              />
              <div className="mp-center-score">
                <strong>
                  {prediction.predicted10.a.toFixed(1)} –{" "}
                  {prediction.predicted10.b.toFixed(1)}
                </strong>
                <span>Projected 10-game score</span>
              </div>
              <PlayerCard
                player={pair.b}
                last10={prediction.metricsB.last10}
                side="b"
                favored={prediction.bWin > prediction.aWin + 1}
              />
            </div>

            <div className="mp-prob-card">
              <div className="mp-prob-nums">
                <div className="mp-prob-num a">
                  <strong>{prediction.aWin.toFixed(1)}%</strong>
                  <span>
                    {pair.a.displayName} · {prediction.odds.a.toFixed(2)}x
                  </span>
                </div>
                <div className="mp-prob-num center">
                  <strong>{prediction.draw.toFixed(1)}%</strong>
                  <span>Draw · {prediction.odds.draw.toFixed(2)}x</span>
                </div>
                <div className="mp-prob-num b right">
                  <strong>{prediction.bWin.toFixed(1)}%</strong>
                  <span>
                    {pair.b.displayName} · {prediction.odds.b.toFixed(2)}x
                  </span>
                </div>
              </div>
              <div
                className="mp-prob-bar"
                role="img"
                aria-label={`${pair.a.displayName} ${prediction.aWin.toFixed(1)}%, Draw ${prediction.draw.toFixed(1)}%, ${pair.b.displayName} ${prediction.bWin.toFixed(1)}%`}
              >
                <div className="seg-a" style={{ width: `${prediction.aWin}%` }} />
                <div className="seg-d" style={{ width: `${prediction.draw}%` }} />
                <div className="seg-b" style={{ width: `${prediction.bWin}%` }} />
              </div>
              <div className="mp-prob-meta">
                <span>
                  Net edge:{" "}
                  <b>
                    {prediction.effectiveEloDiff >= 0
                      ? `+${prediction.effectiveEloDiff} Elo ${pair.a.displayName}`
                      : `+${Math.abs(prediction.effectiveEloDiff)} Elo ${pair.b.displayName}`}
                  </b>
                </span>
                <span>
                  Upset/draw risk: <b>{prediction.upsetRisk}%</b>
                </span>
                <span className="mp-pill">Data coverage: {prediction.confidence}</span>
              </div>
            </div>

            <div className="mp-verdict">
              <h2>{prediction.verdictTitle}</h2>
              <p>{prediction.verdictBody}</p>
              <p className="mp-wildcard">{prediction.wildcard}</p>
            </div>

            <MatchupPanel a={pair.a.displayName} b={pair.b.displayName} games={[pair.a.games,pair.b.games]} lines={prediction.lines} mode={colorMode}/>
            <section className="mp-grid" aria-label="Factor breakdown">
              {prediction.factors.slice(0, 8).map((f) => (
                <FactorCard
                  key={f.key}
                  factor={f}
                  nameA={pair.a.displayName}
                  nameB={pair.b.displayName}
                />
              ))}
            </section>

            <details className="mp-drawer">
              <summary>
                Full tale of the tape, openings &amp; Elo attribution (
                {prediction.factors.length} factors)
              </summary>
              <div className="mp-drawer-body">
                {prediction.factors.length > 8 && (
                  <div className="mp-grid" style={{ marginBottom: 0 }}>
                    {prediction.factors.slice(8).map((f) => (
                      <FactorCard
                        key={f.key}
                        factor={f}
                        nameA={pair.a.displayName}
                        nameB={pair.b.displayName}
                      />
                    ))}
                  </div>
                )}
                <div className="mp-openings">
                  <div>
                    <h4>{pair.a.displayName} favorite openings</h4>
                    <ul>
                      {prediction.metricsA.topOpenings.length ? (
                        prediction.metricsA.topOpenings.map((o) => (
                          <li key={o.eco + o.name}>
                            <span>{o.name}</span>
                            <b>
                              {o.count}g · {o.score}%
                            </b>
                          </li>
                        ))
                      ) : (
                        <li>No opening headers in recent games</li>
                      )}
                    </ul>
                  </div>
                  <div>
                    <h4>{pair.b.displayName} favorite openings</h4>
                    <ul>
                      {prediction.metricsB.topOpenings.length ? (
                        prediction.metricsB.topOpenings.map((o) => (
                          <li key={o.eco + o.name}>
                            <span>{o.name}</span>
                            <b>
                              {o.count}g · {o.score}%
                            </b>
                          </li>
                        ))
                      ) : (
                        <li>No opening headers in recent games</li>
                      )}
                    </ul>
                  </div>
                </div>
                <p className="mp-note">
                  These are model estimates. Equal colors averages both ways of assigning White.
                  The model uses recent results, opening choices and time control. When fewer than
                  eight games are available for a color, clock, game length and draw rates use both colors.
                  Data coverage reflects sample size and rating uncertainty. It does not measure accuracy.
                </p>
              </div>
            </details>
          </section>
        )}
        </>
        )}
      </main>
    </SiteChrome>
  );
}
