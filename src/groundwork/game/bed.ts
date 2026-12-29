// The bed of a railway: how high a line lies, where it runs on a bank, on arches or on iron, and how it gets past the
// roads it meets. It looks like the railways one flies over, but it is laid out here, one line at a time, while the
// game runs, and on the land as it is: nothing is cut away for it, and no hill has a tunnel.
import { BAY, clamp, ground, hypot, lerp, measure, spotOn, ss, topY } from '../paper';
import type { Line, Pt, Rail, Road } from '../types';
import { HALF } from './halts';
import { wet } from './terrain';

/** A railway line. It is drawn like a railway, and followed and kept clear like any other way. g: the ground under it. */
export type Bed = Rail & Road & { g: number[] };
/** Where two ways cross: how far along each of them, and the sine of the angle between them. */
export interface Cross { s: number; t: number; sin: number }
/** What a railway finds in its way: where along it, how high that lies, and the sine of the angle. */
export interface Below { s: number; y: number; sin: number }

/** How steep a line is where it can choose, and how steep when it has to get up or down in a hurry beside a stop or a junction. In the mountains it climbs with them, never much higher than HIGH above their side. */
const SLOPE = 0.16, STEEP = 0.42, ROCKY = 0.62, HIGH = 2.6, /** No line in the open runs lower than the plain by the coast, so it crosses a bay or a beach on arches. */ LOW = topY(2);
/** A road as far below a line as this goes under it. Any other meets it on the level: that much lower than the line lies its surface then. */
export const UNDER = 0.55, FLUSH = 0.075; /** Half of what a road needs to get through. */ const DOOR = 0.6;

/** Lines limited to a slope: rise lifts whatever lies too low beside something high, sink lowers what is too high beside something low. */
const rise = (g: number[], len: number[], k: number): number[] => { const y = g.slice(); for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] - k * (len[i] - len[i - 1])); for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - k * (len[i + 1] - len[i])); return y; }, sink = (g: number[], len: number[], k: number): number[] => rise(g.map((v) => -v), len, k).map((v) => -v);
/** Fills every dip up to 2w long to the height of its lower side, so that a short valley is crossed on the level. */
const level = (g: number[], len: number[], w: number): number[] => { const n = g.length, L = len[n - 1], top = g.map((_, i) => { let v = -9; for (let j = i; j >= 0 && len[i] - len[j] <= w; j--) v = Math.max(v, g[j]); for (let j = i; j < n && len[j] - len[i] <= w; j++) v = Math.max(v, g[j]); return v; }), upto: number[] = [], from: number[] = []; g.reduce((m, v, i) => (upto[i] = Math.max(m, v)), -9); g.reduceRight((m, v, i) => (from[i] = Math.max(m, v)), -9); return g.map((_, i) => { let v = 99; for (let j = i; j >= 0 && len[i] - len[j] <= w; j--) v = Math.min(v, top[j]); for (let j = i; j < n && len[j] - len[i] <= w; j++) v = Math.min(v, top[j]); if (len[i] < w) v = Math.min(v, upto[i]); if (L - len[i] < w) v = Math.min(v, from[i]); return v; }); };

/** Lays out a line. from, to: how high the line lies that it leaves or joins; NaN at a stop, where it lies on the ground. others: lines that are there already. ways: roads it crosses. */
export function bed(pts: Pt[], from: number, to: number, others: Bed[], ways: Below[]): Bed {
  const p = measure(pts.map((e): Pt => [e[0], e[1]]) as Pt[] as Bed), n = p.length, len = p.len, left = (i: number) => p.total - len[i], stop = [Number.isNaN(from), Number.isNaN(to)];
  const g = (p.g = p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (-(b[1] - a[1]) / l) * 0.27, y = ((b[0] - a[0]) / l) * 0.27; return Math.max(-0.1, ground(q[0], q[1]), ground(q[0] + x, q[1] + y), ground(q[0] - x, q[1] - y)); }));
  const near = (i: number) => (stop[0] && len[i] < HALF) || (stop[1] && left(i) < HALF), base = g.map((v, i) => (near(i) ? v : Math.max(LOW, v))); for (const c of ways) for (let i = 0; i < n; i++) if (Math.abs(len[i] - c.s) < 0.45) base[i] = Math.max(base[i], c.y - 0.02); // it never dips under a road that lies high, as on a bridge
  const yA = stop[0] ? base[0] : from - 0.1, yB = stop[1] ? base[n - 1] : to - 0.1, flat = level(base, len, 7.5), cap = sink(base.map((v, i) => (near(i) ? v : Math.max(yA - SLOPE * len[i], yB - SLOPE * left(i), v + 2.3))), len, SLOPE);
  let y = rise(base.map((v, i) => (!i ? yA : i === n - 1 ? yB : Math.max(v, Math.min(flat[i], cap[i])))), len, SLOPE); const hill = rise(base.map((v, i) => (!i ? yA : i === n - 1 ? yB : v)), len, ROCKY); y = y.map((v, i) => Math.max(base[i], Math.min(v, hill[i] + HIGH, yA + STEEP * Math.max(0, len[i] - (stop[0] ? HALF - 0.4 : 0)), yB + STEEP * Math.max(0, left(i) - (stop[1] ? HALF - 0.4 : 0)))));
  for (let t = 0; t < 14; t++) y = y.map((v, i) => (i && i < n - 1 ? (y[i - 1] + v * 2 + y[i + 1]) / 4 : v)); p.y = y.map((v, i) => Math.max(v, g[i]) + 0.1); p.y[0] = Math.max(p.y[0], yA + 0.1); p.y[n - 1] = Math.max(p.y[n - 1], yB + 0.1);
  p.over = new Uint8Array(n); p.t0 = 0; p.late = 0; p.gone = p.map(() => 9); p.bridges = []; beside(p, others); dress(p, others, ways); return p;
}
/** How far a point is from the nearest of some lines, if it is nearer than r, and how high that line lies there. */
function next(q: Pt, others: Bed[], r: number): { d: number; h: number } {
  let d = 9, h = 0; for (const o of others) for (let j = 1; j < o.length; j++) { const A = o[j - 1], B = o[j]; if (Math.abs(A[0] - q[0]) > r + 0.6 || Math.abs(A[1] - q[1]) > r + 0.6) continue; const vx = B[0] - A[0], vy = B[1] - A[1], f = clamp(((q[0] - A[0]) * vx + (q[1] - A[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1), l = hypot(q[0] - A[0] - vx * f, q[1] - A[1] - vy * f); if (l < d) { d = l; h = lerp(o.y[j - 1], o.y[j], f); } } return { d, h };
}
/** As long as a line still lies on the one it leaves or joins, it runs as high as that one, its deck a paper's thickness lower; after that it goes its own way bit by bit. */
function beside(p: Bed, others: Bed[]): void {
  const n = p.length; if (others.length) for (const e of [0, 1]) { let off = 0, last = -1; for (let c = 0; c < n; c++) { const i = e ? n - 1 - c : c, s = e ? p.total - p.len[i] : p.len[i]; if (s > 16 && s - last > 7) break; const { d, h } = next(p[i], others, 0.6); if (d < 0.6) { off = h - p.y[i]; last = s; p.over[i] = 1; p.y[i] = h; } else if (last >= 0) p.y[i] = Math.max(p.g[i] + 0.1, p.y[i] + off * (1 - ss(0, 7, s - last))); } }
}
/** Finds what carries a line where it lies high: arches over dry land, iron over water and over the roads that go under it. Asked again when another road comes. */
export function dress(p: Bed, others: Bed[], ways: Below[]): void {
  const side = (s: number, k: number): Pt => { const q = spotOn(p, s); return [q.x - q.ty * k, q.y + q.tx * k]; }, all = (s: number, f: (x: number, y: number) => number) => Math.min(f(...side(s, 0)), f(...side(s, 0.27)), f(...side(s, -0.27))), clear = (s: number) => spotOn(p, s).h - all(s, ground);
  const doors = ways.filter((c) => spotOn(p, c.s).h - c.y >= UNDER).map((c) => { const w = Math.min(1.15, DOOR / Math.max(0.3, c.sin)); return { a: Math.max(0, c.s - w), b: Math.min(p.total, c.s + w), iron: true }; }).sort((u, v) => u.a - v.a), open: Rail['spans'] = []; for (const d of doors) { const o = open[open.length - 1]; if (o && d.a < o.b + 0.35) o.b = Math.max(o.b, d.b); else open.push(d); }
  const high = new Set<number>(); for (let k = 0; k * BAY + 1.25 < p.total; k++) { const s = k * BAY; if (!open.some((d) => d.b > s && d.a < s + BAY) && clear(s + 0.65) > 0.62 && clear(s + 0.217) > 0.3 && clear(s + 1.083) > 0.3) high.add(k); } p.arch = Array.from(high);
  // water that is crossed too low for arches, looked at twelve times in every bay
  const step = BAY / 12, m = Math.floor(p.total / step), bay = (i: number) => Math.floor(i / 12), river = (i: number) => i <= m && !high.has(bay(i)) && !open.some((d) => i * step > d.a - 0.05 && i * step < d.b + 0.05), on = Uint8Array.from({ length: m + 2 }, (_, i) => (river(i) && all(i * step, wet) < 0.03 ? 1 : 0)), iron = (a: number, b: number) => { for (let s = a; s <= b; s += 0.2) if (next(side(s, 0), others, 0.75).d < 0.75) return false; return true; }, spans: Rail['spans'] = open.map((d) => ({ ...d, iron: iron(d.a, d.b) }));
  for (let i = 0, a = -1; i <= m + 1; i++) { if (on[i]) { if (a < 0) a = i; continue; } if (a < 0) continue; let b = i - 1; if (b - a > 2) { for (let k = 0; k < 2; k++) { if (a > 0 && river(a - 1)) a--; if (b < m && river(b + 1)) b++; } const parts = Math.max(1, Math.round(((b - a) * step) / 2.3)), at = (k: number) => +(lerp(a, b, k / parts) * step).toFixed(4); for (let k = 0; k < parts; k++) spans.push({ a: at(k), b: at(k + 1), iron: iron(at(k), at(k + 1)) }); } a = -1; }
  p.spans = spans.sort((u, v) => u.a - v.a);
}

/** The corners of the map a line lies between. */
const box = (p: Pt[]): [number, number, number, number] => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of p) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return [a, b, c, d]; };
/** Every point where two lines cross. */
export function meet(p: Line, q: Line): Cross[] {
  const out: Cross[] = [], [a0, a1, b0, b1] = box(p), [c0, c1, d0, d1] = box(q); if (a1 < c0 || c1 < a0 || b1 < d0 || d1 < b0) return out;
  for (let i = 1; i < p.length; i++) {
    const A = p[i - 1], B = p[i], x0 = Math.min(A[0], B[0]), x1 = Math.max(A[0], B[0]), y0 = Math.min(A[1], B[1]), y1 = Math.max(A[1], B[1]); if (x1 < c0 || x0 > c1 || y1 < d0 || y0 > d1) continue; const ux = B[0] - A[0], uy = B[1] - A[1], lu = hypot(ux, uy);
    for (let j = 1; j < q.length; j++) { const C = q[j - 1], D = q[j]; if ((C[0] < x0 && D[0] < x0) || (C[0] > x1 && D[0] > x1) || (C[1] < y0 && D[1] < y0) || (C[1] > y1 && D[1] > y1)) continue; const vx = D[0] - C[0], vy = D[1] - C[1], lv = hypot(vx, vy), d = ux * vy - uy * vx; if (Math.abs(d) < 1e-9) continue; const X = C[0] - A[0], Y = C[1] - A[1], f = (X * vy - Y * vx) / d, g = (X * uy - Y * ux) / d; if (f >= 0 && f < 1 && g >= 0 && g < 1) out.push({ s: p.len[i - 1] + f * lu, t: q.len[j - 1] + g * lv, sin: Math.abs(d) / (lu * lv) }); }
  } return out;
}
/** Brings a road to height h where it crosses the rails on the level, with a short slope on either side. Gives the first and last of its points that lie elsewhere now, or null. */
export function ramp(r: Road, t: number, h: number): [number, number] | null {
  const far = Math.max(1, Math.abs(h - spotOn(r, t).h) / 0.3); let a = -1, b = -1; for (let i = 0; i < r.length; i++) { const d = Math.abs(r.len[i] - t) - 0.45; if (d > far) continue; const y = Math.max(ground(r[i][0], r[i][1]), lerp(h, r.y[i], ss(0, far, d))); if (Math.abs(y - r.y[i]) < 0.001) continue; r.y[i] = y; if (a < 0) a = i; b = i; } return a < 0 ? null : [a, b];
}
