import type { Format, Profile } from "./fide";
import data from "./topPlayers.json";

// January 2027 open and women's top lists for each format from
// https://ratings.fide.com/top_lists.phtml. Search hints only, never cached as profiles.
const leaders: Profile[] = data.map(
  ([id, name, federation, standard, rapid, blitz]) => ({
    id: Number(id),
    name: String(name),
    federation: String(federation),
    title: "",
    inactive: false,
    checked: 0,
    standard: Number(standard) || null,
    rapid: Number(rapid) || null,
    blitz: Number(blitz) || null,
  }),
);
const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const simplify = (s: string) => s.replace(/(.)\1+/g, "$1").replace(/h/g, "");
function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(
        prev + Number(a[i - 1] !== b[j - 1]),
        row[j] + 1,
        row[j - 1] + 1,
      );
      prev = old;
    }
  }
  return row[b.length];
}
function match(q: string, w: string) {
  if (q === w) return 0;
  if (w.startsWith(q)) return 1;
  if (q.length < 4) return Infinity;
  const a = simplify(q),
    b = simplify(w);
  if (Math.min(a.length, b.length) < 3) return Infinity;
  const budget = Math.min(3, Math.floor(q.length / 4));
  if (Math.abs(a.length - b.length) > budget) return Infinity;
  const d = distance(a, b);
  return d <= budget ? 2 + d : Infinity;
}
export function rankedPlayers(
  query: string,
  format: Format,
  directory: Profile[] = [],
) {
  const terms = words(query);
  if (query.trim() && !terms.length) return directory.slice(0, 12);
  const pool = new Map([...leaders, ...directory].map((p) => [p.id, p]));
  const remote = new Set(directory.map((p) => p.id));
  return [...pool.values()]
    .map((p) => {
      const tokens = words(p.name);
      const cost = terms.reduce(
        (sum, q) => sum + Math.min(...tokens.map((w) => match(q, w))),
        0,
      );
      return {
        p,
        cost: Number.isFinite(cost) ? cost : remote.has(p.id) ? 100 : Infinity,
        rating:
          p[format] ??
          Math.max(p.standard || 0, p.rapid || 0, p.blitz || 0) - 250,
      };
    })
    .filter((x) => Number.isFinite(x.cost))
    .sort((a, b) => a.cost - b.cost || b.rating - a.rating)
    .slice(0, query ? 12 : 6)
    .map((x) => x.p);
}
