// How a railway runs over the map: long straights where the land lets it, bends with room in them between, and never
// a corner on the spot. The search gives it a rough way from cell to cell; this makes the line of it that is built.
import { hypot, measure, spotOn } from '../paper';
import type { Line, Pt } from '../types';

/** A point of a line that is still being worked out. fast: it stays where it is, as at a stop, at a junction or on a bridge. */
export interface Pin { p: Pt; fast: boolean }
/** The bend trains like, in kilometres from its middle, and over how many points one straight may go. */
const R = 3, FAR = 18;

/** Leaves out all points a line can do without. toll: what a straight from one point to another costs, 1e9 where none can lie. */
export function straights(L: Pin[], toll: (a: Pt, b: Pt) => number): Pin[] {
  const n = L.length; if (n < 3) return L; const T = new Float64Array(n * FAR).fill(1e9), by = new Int16Array(n * FAR).fill(-1), at = (i: number, j: number) => j * FAR + j - i - 1;
  /** What it costs to turn from the straight i-j into j-k: little, as long as a bend with room in it fits between the two. */
  const turn = (i: number, j: number, k: number): number => {
    const a = L[i].p, b = L[j].p, c = L[k].p, u = b[0] - a[0], v = b[1] - a[1], x = c[0] - b[0], y = c[1] - b[1], m = hypot(u, v) || 1, l = hypot(x, y) || 1, cos = Math.min(1, Math.max(-0.999, (u * x + v * y) / (m * l))); if ((L[i].fast && L[j].fast) || (L[j].fast && L[k].fast)) return 0.4 + 40 * (1 - cos);
    const room = R * Math.sqrt((1 - cos) / (1 + cos)); return 0.4 + 1.2 * (1 - cos) + 4 * (Math.max(0, room - m / 2) + Math.max(0, room - l / 2));
  };
  for (let j = 1; j < n; j++) for (let i = j - 1; i >= 0 && j - i <= FAR; i--) {
    if (i < j - 1 && L[i + 1].fast) break; let t = toll(L[i].p, L[j].p); if (t >= 1e9) { if (i < j - 1) continue; t = 3 * hypot(L[j].p[0] - L[i].p[0], L[j].p[1] - L[i].p[1]); } const q = at(i, j); if (!i) { T[q] = t; continue; }
    for (let h = i - 1; h >= 0 && i - h <= FAR; h--) { const c = T[at(h, i)]; if (c < 1e9) { const g = c + t + turn(h, i, j); if (g < T[q]) { T[q] = g; by[q] = h; } } }
  }
  let i = -1, best = 1e9; for (let h = n - 2; h >= 0 && n - 1 - h <= FAR; h--) if (T[at(h, n - 1)] < best) { best = T[at(h, n - 1)]; i = h; } if (i < 0) return L;
  const out = [L[n - 1]]; for (let j = n - 1; i >= 0; ) { out.unshift(L[i]); const h = by[at(i, j)]; j = i; i = h; } return out;
}
/** Bends a line the way a thin strip of steel bends that is held at its fast points. ok: whether a point may move from where the line was meant to go to somewhere else. */
export function swing(pins: Pin[], ok: (x: number, y: number, from: Pt) => boolean): Pt[] {
  const Q: (Pin & { from: Pt })[] = [], put = (p: Pt, fast: boolean) => { Q.push({ p, fast, from: p }); };
  for (let i = 0; i < pins.length; i++) { put(pins[i].p, pins[i].fast); const b = pins[i + 1]; if (!b || (pins[i].fast && b.fast && hypot(b.p[0] - pins[i].p[0], b.p[1] - pins[i].p[1]) < 1.8)) continue; const run = measure([[...pins[i].p], [...b.p]] as Pt[] as Line), m = Math.max(1, Math.round(run.total / 0.9)); for (let k = 1; k < m; k++) { const e = spotOn(run, (k / m) * run.total); put([e.x, e.y], false); } }
  const n = Q.length; for (let t = 0; t < 260; t++) for (let e = 1; e < n - 1; e++) {
    const k = t & 1 ? n - 1 - e : e, q = Q[k]; if (q.fast) continue; const a = Q[k - 1].p, b = Q[k + 1].p, c = Q[k - 2]?.p ?? a, d = Q[k + 2]?.p ?? b, to = (i: 0 | 1) => q.p[i] * 0.25 + 0.75 * (0.9 * ((4 * (a[i] + b[i]) - c[i] - d[i]) / 6) + 0.05 * (a[i] + b[i])), x = to(0), y = to(1); if (ok(x, y, q.from)) q.p = [x, y];
  }
  return Q.map((q) => q.p);
}
