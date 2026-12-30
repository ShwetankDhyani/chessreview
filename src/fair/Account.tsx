import { useState } from "react";

export type Source = { name: string; platform: string; speed: string };
type Profile = {
  joined: number | null;
  games: number | null;
  title: string | null;
  status: string | null;
};
export function Account({ source }: { source: Source }) {
  const [record, setRecord] = useState<Profile | null>(null);
  const [state, setState] = useState("Check public profile");
  async function load() {
    setState("Looking up profile…");
    try {
      const params = new URLSearchParams({
        player: source.name.toLowerCase(),
        platform: source.platform,
        speed: source.speed,
        view: "profile",
      });
      const result = await fetch("/api/game-import?" + params);
      if (!result.ok) throw Error();
      setRecord(await result.json());
    } catch {
      setState("Profile unavailable · Retry");
    }
  }
  const href =
    (source.platform === "Lichess"
      ? "https://lichess.org/@/"
      : "https://www.chess.com/member/") + encodeURIComponent(source.name);
  return (
    <div className="case-account">
      {record ? (
        <>
          <b>{source.platform} profile</b>{" "}
          {record.title && <span>{record.title}</span>}
          {record.joined && (
            <span>
              Joined{" "}
              {new Date(record.joined).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              })}
            </span>
          )}
          {record.games != null && (
            <span>{record.games.toLocaleString()} games</span>
          )}
          {record.status && <span>{record.status}</span>}
          <a href={href} target="_blank" rel="noreferrer">
            View profile ↗
          </a>
        </>
      ) : (
        <button disabled={state.endsWith("…")} onClick={load}>
          {state}
        </button>
      )}
      <span>Account history doesn’t affect this result.</span>
    </div>
  );
}
