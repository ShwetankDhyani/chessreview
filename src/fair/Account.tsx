import { useState, useEffect } from "react";

export type Source = { name: string; platform: string; speed: string };
type Profile = {
  joined: number | null;
  games: number | null;
  title: string | null;
  status: string | null;
};
export function useProfile(source?: Source) {
  const [result, setResult] = useState<{
    source: Source;
    record: Profile | null;
  }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      player: source.name.toLowerCase(),
      platform: source.platform,
      speed: source.speed,
      view: "profile",
    });
    fetch("/api/game-import?" + params, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const record = await r.json();
        if (!record || !("status" in record)) throw Error();
        if (!controller.signal.aborted) setResult({ source, record });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ source, record: null });
      });
    return () => controller.abort();
  }, [source, attempt]);
  const record = result && result.source === source ? result.record : undefined;
  return {
    record,
    retry: () => {
      setResult(undefined);
      retry((n) => n + 1);
    },
  };
}
export function Account({
  source,
  profile,
}: {
  source: Source;
  profile: ReturnType<typeof useProfile>;
}) {
  const { record, retry } = profile;
  const href =
    (source.platform === "Lichess"
      ? "https://lichess.org/@/"
      : "https://www.chess.com/member/") + encodeURIComponent(source.name);
  return (
    <div
      role="status"
      className="case-account platform-status"
      data-flag={!!record?.status}
    >
      {record ? (
        <>
          <b>
            {record.status
              ? record.status.startsWith("Closed by")
                ? record.status
                : source.platform + " · " + record.status
              : source.platform +
                " · No public closure or violation flag returned"}
          </b>{" "}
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
          <a href={href} target="_blank" rel="noreferrer">
            {source.name} ↗
          </a>
        </>
      ) : record === null ? (
        <button onClick={retry}>
          {source.platform} status unavailable · Retry
        </button>
      ) : (
        <span>Checking {source.platform} status…</span>
      )}
      {record?.status && (
        <span>
          Reported by the platform. The game analysis below can’t identify which
          games led to this action.
        </span>
      )}
    </div>
  );
}
