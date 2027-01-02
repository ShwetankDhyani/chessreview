import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  fideId,
  formats,
  getFide,
  isStale,
  fideHistory,
  type History,
  recentProfiles,
  remember,
  searchFide,
  type Format,
  type Profile,
} from "./fide";

import { rankedPlayers } from "./playerSearch";
import { ColorChoice, MatchupPanel } from "./MatchupPanel";
import { recentBroadcasts } from "./broadcasts";
import { readMode } from "./matchup";
import { tournamentForecast, tournamentGames } from "./tournament";
import type { ParsedGame } from "./fetchPlayer";

type Choice = { text: string; id: number };
const choice = (p: Profile) => ({ text: p.name, id: p.id });
const formatName = (f: Format) => f[0].toUpperCase() + f.slice(1);

function PlayerField({
  label,
  value,
  change,
  format,
}: {
  label: string;
  value: Choice;
  change: (v: Choice) => void;
  format: Format;
}) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Profile[]>([]);
  const [message, setMessage] = useState("");
  const [index, setIndex] = useState(-1);
  const query = value.text.trim();
  const visible = open && !value.id;
  const listId = "fide-" + label.slice(-1);

  useEffect(() => {
    setResults([]);
    setIndex(-1);
    setMessage("");
    if (!visible) return;
    if (!query) {
      setMessage("Top players · " + formatName(format));
      setResults(rankedPlayers("", format, recentProfiles()));
      return;
    }
    if (query.length < 3 || /^\d+$/.test(query)) {
      setMessage("Type at least three letters or enter a valid FIDE ID.");
      return;
    }
    const ctrl = new AbortController();
    const local = rankedPlayers(
      query,
      format,
      recentProfiles().filter((p) =>
        p.name.toLowerCase().includes(query.toLowerCase()),
      ),
    );
    setResults(local);
    setMessage(local.length ? "" : "Searching…");
    const timer = setTimeout(async () => {
      try {
        const rows = await searchFide(query, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setResults(rankedPlayers(query, format, rows));
        setMessage(
          rows.length || local.length
            ? ""
            : "No matches. Try a surname or FIDE ID.",
        );
      } catch (error) {
        if (!ctrl.signal.aborted)
          setMessage(
            local.length ? "Showing saved matches" : (error as Error).message,
          );
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [visible, query, format]);

  function select(p: Profile) {
    if (p.checked) remember(p);
    change(choice(p));
    setOpen(false);
  }
  return (
    <div
      className="mp-fide-field"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label>
        {label}
        <input
          role="combobox"
          aria-autocomplete="list"
          autoComplete="off"
          aria-expanded={visible && !!results.length}
          aria-controls={visible && results.length ? listId : undefined}
          aria-activedescendant={
            visible && results[index] ? listId + index : undefined
          }
          placeholder="Name or FIDE ID"
          value={value.text}
          maxLength={90}
          required
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const text = e.target.value;
            change({ text, id: fideId(text) });
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (!visible || !results.length) return;
            if (e.key === "Enter" && results[index]) {
              e.preventDefault();
              select(results[index]);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const next =
                (index < 0 && e.key === "ArrowUp"
                  ? results.length - 1
                  : index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length;
              setIndex(next);
              document
                .getElementById(listId + next)
                ?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
      </label>
      {visible && (message || results.length > 0) && (
        <div className="mp-fide-options">
          {message && <small role="status">{message}</small>}
          {results.length > 0 && (
            <div id={listId} role="listbox" aria-label={label}>
              {results.map((p, i) => (
                <button
                  id={listId + i}
                  type="button"
                  role="option"
                  aria-selected={index === i}
                  key={p.id}
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(p)}
                >
                  {p.title} {p.name}
                  <small>
                    {p.federation} · #{p.id} · {formatName(format)}{" "}
                    {p[format] ?? "—"}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function FidePredictor({
  platform,
  params,
}: {
  platform: ReactNode;
  params: URLSearchParams;
}) {
  const [format, setFormat] = useState<Format>(
    () => formats.find((f) => f === params.get("s")) ?? "standard",
  );
  const [players, setPlayers] = useState(() =>
    ["a", "b"].map((k) => {
      const id = params.get("p") === "fide" ? fideId(params.get(k) || "") : 0;
      return { id, text: id ? String(id) : "" };
    }),
  );
  const [pair, setPair] = useState<[Profile, Profile] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState("");
  const [mode, setMode] = useState(() => readMode(params.get("color")));
  const [history, setHistory] = useState<(History | null)[]>([null, null]);
  const [checking, setChecking] = useState(false);
  const [automatic, setAutomatic] = useState<Awaited<
    ReturnType<typeof recentBroadcasts>
  > | null>(null);
  const [archive, setArchive] = useState<{
    format: Format;
    games: ParsedGame[][];
  } | null>(null);
  const [fileError, setFileError] = useState("");
  const fileVersion = useRef(0);
  const active = useRef<AbortController>();
  const report = useRef<HTMLElement>(null);

  useEffect(() => {
    if (pair && window.matchMedia("(max-width: 980px)").matches)
      report.current?.scrollIntoView({ block: "nearest" });
  }, [pair]);

  function clear() {
    active.current?.abort();
    setError("");
    setBusy(false);
    setPair(null);
    setAutomatic(null);
    setHistory([null, null]);
    setChecking(false);
    setArchive(null);
    fileVersion.current++;
    setFileError("");
    setCopy("");
  }
  async function compare(a: number, b: number) {
    clear();
    if (!a || !b)
      return setError(
        "Choose each name from the suggestions or enter two FIDE IDs.",
      );
    if (a === b) return setError("Choose two different FIDE players.");
    const ctrl = new AbortController();
    active.current = ctrl;
    setBusy(true);
    try {
      const first = await getFide(a, ctrl.signal);
      const second = await getFide(b, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setPair([first, second]);
      setChecking(true);
      void recentBroadcasts([a, b], ctrl.signal).then((rows) => {
        if (!ctrl.signal.aborted) setAutomatic(rows);
      });
      void Promise.all(
        [a, b].map((id) => fideHistory(id, ctrl.signal).catch(() => null)),
      ).then((rows) => {
        if (ctrl.signal.aborted) return;
        setHistory(rows);
        setChecking(false);
      });
      setPlayers([choice(first), choice(second)]);
    } catch (error) {
      if (!ctrl.signal.aborted) setError((error as Error).message);
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (players[0].id && players[1].id)
      void compare(players[0].id, players[1].id);
    return () => active.current?.abort();
  }, []);
  const manual = archive?.format === format;
  const games = manual
    ? archive.games
    : (automatic?.map((row) => row.games[format]) ?? [[], []]);
  const hasGames = games.some((row) => row.length);
  const alternatives = formats.filter(
    (f) =>
      f !== format &&
      pair?.every((p) => p[f]) &&
      automatic?.some((row) => row.games[f].length),
  );
  function changeFormat(value: Format) {
    fileVersion.current++;
    setFileError("");
    setFormat(value);
    setCopy("");
  }
  const result = pair && tournamentForecast(pair, format, mode, history, games);
  async function addGames(file: File) {
    if (!pair) return;
    const version = ++fileVersion.current;
    setArchive(null);
    setFileError("");
    try {
      if (file.size > 5 * 1024 * 1024)
        throw Error("Choose a tournament PGN up to 5 MB.");
      const text = await file.text();
      if (version !== fileVersion.current) return;
      const rows = tournamentGames(
        text,
        pair.map((p) => p.id),
        format,
      );
      if (!rows.some((g) => g.length))
        throw Error(
          "No completed games matched these FIDE IDs, dates and format.",
        );
      setArchive({ games: rows, format });
      setCopy("");
    } catch (err) {
      if (version === fileVersion.current) setFileError((err as Error).message);
    }
  }
  const colorChoice = (
    <ColorChoice
      mode={mode}
      change={(value) => {
        setMode(value);
        setCopy("");
      }}
      a={players[0].id ? players[0].text : "Player A"}
      b={players[1].id ? players[1].text : "Player B"}
    />
  );
  const demo =
    format === "standard"
      ? { a: 25002767, b: 5010608, label: "Iniyan vs Gupta" }
      : { a: 1503014, b: 2093596, label: "Carlsen vs Niemann" };
  const field = (i: number) => (
    <PlayerField
      label={i === 0 ? "Player A" : "Player B"}
      value={players[i]}
      format={format}
      change={(v) => {
        clear();
        setPlayers((old) => old.map((p, n) => (n === i ? v : p)));
      }}
    />
  );
  return (
    <>
      <form
        className="mp-form"
        onSubmit={(e) => {
          e.preventDefault();
          void compare(players[0].id, players[1].id);
        }}
      >
        <div className="mp-form-grid">
          {platform}
          {field(0)}
          <div className="mp-vs-pill" aria-hidden="true">
            VS
          </div>
          {field(1)}
          <label>
            Format
            <select
              value={format}
              onChange={(e) => changeFormat(e.target.value as Format)}
            >
              {formats.map((f) => (
                <option key={f} value={f}>
                  {formatName(f)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="mp-go" disabled={busy}>
            {busy ? "Checking…" : "Predict →"}
          </button>
        </div>
        {!pair && colorChoice}
        <div className="mp-form-foot">
          <span>Published games load automatically · No PGN needed</span>
          <button
            className="mp-demo-btn"
            type="button"
            disabled={busy}
            onClick={() => void compare(demo.a, demo.b)}
          >
            Try {demo.label} →
          </button>
        </div>
        {error && (
          <p className="mp-error" role="alert">
            {error}
          </p>
        )}
      </form>
      {pair && (
        <section
          ref={report}
          className="mp-arena mp-fide"
          aria-label="FIDE projection"
          aria-live="polite"
        >
          <div className="mp-arena-top">
            <strong>
              FIDE · {formatName(format)} · Expected points over 10 games
            </strong>
            <button
              type="button"
              className="mp-demo-btn"
              onClick={async () => {
                const link = new URL("/predictor", location.origin);
                link.search = new URLSearchParams({
                  p: "fide",
                  a: String(pair[0].id),
                  b: String(pair[1].id),
                  s: format,
                  color: mode,
                }).toString();
                try {
                  await navigator.clipboard.writeText(link.href);
                  setCopy("Link copied");
                } catch {
                  setCopy(link.href);
                }
              }}
            >
              {archive?.format === format
                ? "Copy link without PGN ↗"
                : "Copy matchup link ↗"}
            </button>
          </div>
          {colorChoice}
          {copy && <p role="status">{copy}</p>}
          {result && (
            <>
              <div className="mp-fide-score">
                <b>{result.a.toFixed(1)}</b>
                <small>
                  {result.gap ? result.gap + " Elo apart" : "Equal ratings"}
                </small>
                <b>{result.b.toFixed(1)}</b>
              </div>
              <div className="mp-fide-bar">
                <i style={{ width: result.a * 10 + "%" }} />
              </div>
            </>
          )}
          <div className="mp-fide-pair">
            {pair.map((p, i) => (
              <article key={p.id}>
                <a
                  href={"https://ratings.fide.com/profile/" + p.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  {p.title} {p.name} ↗
                </a>
                <small>
                  {p.federation} · #{p.id}
                  {p.inactive && " · Inactive"}
                </small>
                <dl>
                  {formats.map((f) => (
                    <div key={f} className={format === f ? "selected" : ""}>
                      <dt>{formatName(f)}</dt>
                      <dd>{p[f] ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
                {result && (
                  <small>
                    {checking
                      ? "Checking rating history…"
                      : result.trends[i]
                        ? `Rating change · ${result.trends[i]!.change > 0 ? "+" : ""}${result.trends[i]!.change} over ${result.trends[i]!.months} months`
                        : "No recent rating trend"}
                  </small>
                )}
                <small className="mp-game-count">
                  {!manual && !automatic
                    ? "Finding published games…"
                    : games[i].length
                      ? games[i].length +
                        " " +
                        format +
                        " " +
                        (games[i].length === 1 ? "game" : "games") +
                        (manual ? " from PGN" : " found")
                      : manual
                        ? "No matches in this PGN"
                        : automatic?.[i].source === "offline"
                          ? "Game lookup unavailable"
                          : "No " + format + " games found"}
                </small>
                {result && games[i].length > 0 && (
                  <small>
                    {result.activeDays[i]} playing{" "}
                    {result.activeDays[i] === 1 ? "day" : "days"} recorded in 90
                    days
                  </small>
                )}
                {result &&
                  !checking &&
                  (result.forms[i] != null || result.trends[i]) && (
                    <small>
                      {result.forms[i] != null
                        ? "Form and activity"
                        : "Rating trend"}{" "}
                      · {result.adjustments[i] > 0 ? "+" : ""}
                      {result.adjustments[i]} model points
                    </small>
                  )}
                <small>
                  {isStale(p) ? "Refresh failed · Saved" : "Checked"}{" "}
                  {new Date(p.checked).toLocaleDateString()}
                </small>
              </article>
            ))}
          </div>
          {!manual && automatic && (
            <div className="mp-auto-source">
              <small>
                {automatic.some((row) => row.source === "offline")
                  ? "Some game data is unavailable. "
                  : automatic.some((row) => row.source === "snapshot")
                    ? "Using saved events with limited coverage. "
                    : ""}
                {hasGames
                  ? "Up to 80 games per player from the last 180 days. "
                  : "Using ratings and available rating history. "}
                Only published games with matching FIDE IDs count.{" "}
                <a
                  href="https://database.lichess.org/#broadcasts"
                  target="_blank"
                  rel="noreferrer"
                >
                  Lichess broadcasts
                </a>{" "}
                ·{" "}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC BY-SA 4.0
                </a>
              </small>
              {(!result || games.some((row) => !row.length)) &&
                alternatives.length > 0 && (
                  <div>
                    Games also available in{" "}
                    {alternatives.map((f) => (
                      <button
                        type="button"
                        className="mp-demo-btn"
                        key={f}
                        onClick={() => changeFormat(f)}
                      >
                        {formatName(f)} →
                      </button>
                    ))}
                  </div>
                )}
            </div>
          )}
          {result ? (
            <>
              <p>
                Each draw earns half a point.{" "}
                {mode === "balanced"
                  ? "Each player has White five times."
                  : "The same player has White in all ten games."}{" "}
                The model starts with 25 extra rating points for White and gives
                recent rating changes a small weight when game results are
                unavailable.
              </p>
              {hasGames && (
                <MatchupPanel
                  a={pair[0].name}
                  b={pair[1].name}
                  games={games}
                  lines={result.lines}
                  mode={mode}
                />
              )}
              {hasGames && (
                <details className="mp-fide-source">
                  <summary>Recent {format} games and opening moves</summary>
                  <div className="mp-side-stats">
                    {pair.map((player, i) => (
                      <article key={player.id}>
                        <strong>{player.name}</strong>
                        {games[i].length === 0 && <p>No matching games</p>}
                        {games[i].slice(0, 5).map((game, j) => (
                          <div key={j} className="mp-fide-game">
                            <small>
                              {new Date(game.endTime)
                                .toISOString()
                                .slice(0, 10)}{" "}
                              · {game.color === "white" ? "White" : "Black"} ·{" "}
                              {game.result === "win"
                                ? "Won"
                                : game.result === "loss"
                                  ? "Lost"
                                  : "Drew"}
                              {game.opponentRating > 0
                                ? " vs " + game.opponentRating
                                : ""}
                            </small>
                            <span>
                              {game.line
                                ?.split(" ")
                                .map((move, n) =>
                                  n % 2 ? move : n / 2 + 1 + ". " + move,
                                )
                                .join(" ")}
                            </span>
                          </div>
                        ))}
                      </article>
                    ))}
                  </div>
                </details>
              )}
              {manual && (
                <button
                  type="button"
                  className="mp-demo-btn"
                  onClick={() => {
                    fileVersion.current++;
                    setArchive(null);
                    setFileError("");
                    setCopy("");
                  }}
                >
                  Remove PGN and restore automatic games
                </button>
              )}
              <details className="mp-fide-source" key={format}>
                <summary>Optional · Use your own {format} PGN</summary>
                <p>
                  A file replaces the automatic games for this format. Choose
                  one {format} event with dates, results and WhiteFideId or
                  BlackFideId tags. Games without time controls use the selected
                  format. Files stay on this device.
                </p>
                <input
                  type="file"
                  aria-label="Tournament PGN"
                  accept=".pgn"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void addGames(file);
                    e.target.value = "";
                  }}
                />
                {fileError && <p role="alert">{fileError}</p>}
              </details>
            </>
          ) : (
            <p role="status">
              Missing {format} rating for{" "}
              {pair
                .filter((p) => !p[format])
                .map((p) => p.name)
                .join(" and ")}
              . Choose a format where both have a rating.
            </p>
          )}
        </section>
      )}
    </>
  );
}
