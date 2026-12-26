// Railways: the surveyed links tidied into lines that meet on curves, climb gently, bridge valleys on
// arches and go through a hill rather than over it.
import type { Cell } from '../land/survey';
import { BAY, clamp, F, fieldAt, FW, ground, H, hypot, lerp, measure, MG, rng, sheetOf, spotOn, ss, topY, W } from '../paper';
import type { Pt, Rail } from '../types';
import { grain, land, smoothLine, wet } from './ground';
import { free, HOUSES, mark, towns, type Site } from './stand';

// ---------- the railway map, tidied: junctions a few steps apart become one ----------
interface Link { q: Cell[]; a: string; b: string }
export let LINES: Link[];
export function tidyLines(): void {
  const key = (q: Pt) => q[0] + ',' + q[1], at = (k: string) => k.split(',').map(Number) as Pt, root = new Map<string, string>(), find = (k: string) => { while (root.has(k)) k = root.get(k)!; return k; };
  const T = new Set(land.towns.map((t) => key([t.x, t.y]))), rank = (k: string) => (T.has(k) ? 2 : land.mines.some((m) => hypot(m.x - at(k)[0], m.y - at(k)[1]) < 1.6) ? 1 : 0), L: Link[] = land.chains.map((c) => ({ q: c, a: key(c[0]), b: key(c[c.length - 1]) }));
  for (const c of L) if (c.q.length <= 5) { const a = find(c.a), b = find(c.b); if (a === b || (rank(a) && rank(b) && c.q.length > 3)) continue; if (rank(a) >= rank(b)) root.set(b, a); else root.set(a, b); }
  const got = new Map<string, Link>(); for (const c of L) { const a = find(c.a), b = find(c.b); if (a === b) continue; const A = at(a), B = at(b), k = a < b ? a + ' ' + b : b + ' ' + a, q: Cell[] = [A, ...c.q.filter((p) => hypot(p[0] - A[0], p[1] - A[1]) > 3 && hypot(p[0] - B[0], p[1] - B[1]) > 3), B]; if (!got.has(k) || got.get(k)!.q.length > q.length) got.set(k, { q, a, b }); } LINES = [...got.values()];
}
/** A railway while it is being planned. a and b name the junction, town or mine at each end, g is the ground under it, tun
 *  tells which points run through a hill, and holes where: first and last point inside, and the stretch thick enough to hide a train. */
export type Track = Rail & { a: string; b: string; g: number[]; tun: Uint8Array; holes: { a: number; b: number; i: number; j: number }[] };
export let rails: Track[];
export const RAIL = 0.0625; // when the ground beside a track is taken; a number that survives being stored
/** Where a line simply stops: which line, 0 for its start or 1 for its end, and which way is out. */
export const ends: [p: Track, e: number, out: Pt][] = [];
const RAILAT = new Map<number, Pt[]>(), byCell = (x: number, y: number) => Math.round(y) * W + Math.round(x);
/** Takes the ground every railway in the open lies on. */
function claimAll(): void {
  RAILAT.clear(); for (const p of rails) for (let i = 0, n = p.length; i < n; i++) { if (p.tun[i] && p.g[i] > p.y[i] + 0.7) continue; const q = p[i], b = p[Math.min(n - 1, i + 1)]; mark(q[0], q[1], 0.75, RAIL); for (const e of [q, [(q[0] + b[0]) / 2, (q[1] + b[1]) / 2] as Pt]) { const c = byCell(e[0], e[1]); if (!RAILAT.has(c)) RAILAT.set(c, []); RAILAT.get(c)!.push(e); } }
}
/** Takes up the last stretch of a line that simply stops, s long, at its start (e = 0) or its end. */
function shorten([p, e, out]: (typeof ends)[0], s: number): void {
  const n = p.length, measured = !!p.y; let k = 0; while (k < n - 4 && (e ? p.total - p.len[n - 1 - k] : p.len[k]) < s) k++; if (!k) return;
  if (measured) for (let i = 0; i < k; i++) { const q = p[e ? n - 1 - i : i]; free(q[0], q[1], 1.2, RAIL); }
  const from = e ? 0 : k, to = e ? n - k : n, keep = [...p].slice(from, to); p.length = 0; p.push(...keep); measure(p); if (measured) { p.y = p.y.slice(from, to); p.g = p.g.slice(from, to); p.tun = p.tun.slice(from, to); p.over = p.over.slice(from, to); for (const h of p.holes) { h.a -= from; h.b -= from; h.i -= from; h.j -= from; } }
  const a = e ? p[p.length - 1] : p[0], b = e ? p[p.length - 4] : p[3], l = hypot(a[0] - b[0], a[1] - b[1]) || 1; out[0] = (a[0] - b[0]) / l; out[1] = (a[1] - b[1]) / l;
}
/** A line that ends in a town stops a little way past the station and the works beside it, not somewhere out in the fields. */
export function trim(): void {
  const far = (p: Track, e: number, x: number, y: number): [off: number, along: number] => { let d = 9e9, s = 0; p.forEach((q, i) => { const v = hypot(q[0] - x, q[1] - y); if (v < d) { d = v; s = e ? p.total - p.len[i] : p.len[i]; } }); return [d, s]; };
  for (const end of ends) { const [p, e] = end, key = e ? p.b : p.a, t: Site | undefined = towns.find((o) => o.x + ',' + o.y === key); if (!t) continue; let s = far(p, e, t.stn.x, t.stn.y)[1]; for (const h of HOUSES) if (h.m === 'works') { const [d, a] = far(p, e, h.x, h.y); if (d < 2.4) s = Math.min(s, a); } if (s > 4) shorten(end, s - 2.8); }
  claimAll();
}
/** How far the nearest railway in the open is, up to about one cell. */
export const track = (x: number, y: number): number => { let d = 9; for (const b of [-W, 0, W]) for (const a of [-1, 0, 1]) for (const q of RAILAT.get(byCell(x, y) + a + b) ?? []) d = Math.min(d, hypot(q[0] - x, q[1] - y)); return d; };
/** Lines meet on a curve, the way real junctions do: the two straightest run through, the rest swing in beside them. */
interface Arm { p: Track; e: number; q: Pt[]; i: number; d: Pt; t: Pt }
const NODES: Arm[][] = [];
function join(ps: Track[]): void {
  const at = new Map<string, [Track, number][]>(), unit = (x: number, y: number): Pt => { const l = hypot(x, y) || 1; return [x / l, y / l]; }; for (const p of ps) for (const [k, e] of [[p.a, 0], [p.b, 1]] as [string, number][]) { if (!at.has(k)) at.set(k, []); at.get(k)!.push([p, e]); }
  for (const L of at.values()) { if (L.length < 2) { const [p, e] = L[0], n = p.length, a = e ? p[n - 1] : p[0], b = e ? p[Math.max(0, n - 3)] : p[Math.min(n - 1, 2)]; ends.push([p, e, unit(a[0] - b[0], a[1] - b[1])]); continue; }
    const arms = L.map(([p, e]): Arm => { const q = e ? [...p].reverse() : [...p], R = Math.min(12, p.total * 0.42); let i = 1, s = 0; while (i < q.length - 2 && s < R) { s += hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); i++; } return { p, e, q, i, d: unit(q[i][0] - q[0][0], q[i][1] - q[0][1]), t: unit(q[i + 1][0] - q[i - 1][0], q[i + 1][1] - q[i - 1][1]) }; });
    let A!: Arm, B!: Arm, low = 9; for (const a of arms) for (const b of arms) { const c = a.d[0] * b.d[0] + a.d[1] * b.d[1]; if (a !== b && c < low) { low = c; A = a; B = b; } } const T = unit(A.d[0] - B.d[0], A.d[1] - B.d[1]);
    let same = 0; for (const a of arms) { const g = a.d[0] * T[0] + a.d[1] * T[1] >= 0 ? 1 : -1; same += g; a.p[a.e ? 'tb' : 'ta'] = [T[0] * g * (a.e ? -1 : 1), T[1] * g * (a.e ? -1 : 1)]; } if (Math.abs(same) === arms.length) ends.push([A.p, A.e, [-T[0] * Math.sign(same), -T[1] * Math.sign(same)]]);
    NODES.push([A, B, ...arms.filter((a) => a !== A && a !== B)]);
    for (const a of arms) { const N = a.q[0], P = a.q[a.i], l = hypot(P[0] - N[0], P[1] - N[1]), g = a.d[0] * T[0] + a.d[1] * T[1] >= 0 ? 1 : -1, n = Math.max(6, Math.ceil(l / 0.5)), o: Pt[] = []; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2; o.push([0, 1].map((c) => h0 * N[c] + h1 * T[c] * g * l * 1.15 + h2 * P[c] + h3 * a.t[c] * l * 1.15) as Pt); } o[0] = N; const all = [...o, ...a.q.slice(a.i)]; if (a.e) all.reverse(); a.p.length = 0; a.p.push(...all); measure(a.p); } }
}
/** Lines limited to a slope: rise lifts the ground until nothing is steeper, sink lowers it. */
export const rise = (g: number[], len: number[], k: number): number[] => { const y = g.slice(); for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] - k * (len[i] - len[i - 1])); for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - k * (len[i + 1] - len[i])); return y; }, sink = (g: number[], len: number[], k: number): number[] => rise(g.map((v) => -v), len, k).map((v) => -v);
/** Fills every dip up to 2w cells long to the height of its lower side, so a short gap is crossed on the level. */
const level = (g: number[], len: number[], w: number): number[] => { const n = g.length, L = len[n - 1], top = g.map((_, i) => { let v = -9; for (let j = i; j >= 0 && len[i] - len[j] <= w; j--) v = Math.max(v, g[j]); for (let j = i; j < n && len[j] - len[i] <= w; j++) v = Math.max(v, g[j]); return v; }), upto: number[] = [], from: number[] = []; g.reduce((m, v, i) => (upto[i] = Math.max(m, v)), -9); g.reduceRight((m, v, i) => (from[i] = Math.max(m, v)), -9); return g.map((_, i) => { let v = 99; for (let j = i; j >= 0 && len[i] - len[j] <= w; j--) v = Math.min(v, top[j]); for (let j = i; j < n && len[j] - len[i] <= w; j++) v = Math.min(v, top[j]); if (len[i] < w) v = Math.min(v, upto[i]); if (L - len[i] < w) v = Math.min(v, from[i]); return v; }); };
/** The stretches of 0 to n where f holds, as first and last. */
const runsOf = (n: number, f: (i: number) => unknown): [number, number][] => { const o: [number, number][] = []; for (let i = 0, a = -1; i <= n; i++) if (i < n && f(i)) { if (a < 0) a = i; } else if (a >= 0) { o.push([a, i - 1]); a = -1; } return o; };
/** Lowers the land along part of a line, so that it runs in an open cutting up to where the hill is high enough for a tunnel. */
function cut(p: Track, a: number, b: number): void {
  const low = new Map<number, number>(); for (let i = a; i <= b; i++) { let S = Math.max(1, sheetOf(fieldAt(...p[i]))); while (S > 1 && topY(S) > p.y[i] - 0.06) S--; const f = Math.floor(S / 3) + [0.09, 0.25, 0.5][S % 3], [x, y] = p[i]; for (let Y = Math.ceil(y - 2.7); Y <= y + 2.7; Y++) for (let X = Math.ceil(x - 2.7); X <= x + 2.7; X++) { const k = (Y + MG) * FW + X + MG, v = f + Math.max(0, hypot(X - x, Y - y) - 1.2) * 1.3; if (v < (low.get(k) ?? 99)) low.set(k, v); } }
  for (const [k, v] of low) if (F[k] > v) F[k] = grain(v);
}
/** No line runs lower than the plain by the coast, so it crosses a bay or a beach on arches. */
const LOW = topY(2);
/** Trains climb gently: over valleys on arches up to a fair height, and through a hill rather than over it when it is in the way. */
export function routes(): void {
  const thin = (p: Pt[], k: number) => p.filter((_, i) => i % k === 0 || i === p.length - 1), town = new Set(towns.map((t) => t.x + ',' + t.y)), nodeY = (q: Pt) => Math.max(LOW, ground(q[0], q[1]));
  rails = LINES.map((c) => { const p = measure(smoothLine(thin(c.q, 2), 40, 2) as Track); p.a = c.a; p.b = c.b; return p; }); join(rails);
  for (const end of ends) { const [p, e] = end, at = () => (e ? p[p.length - 1] : p[0]), [x, y] = at(); let s = 0; while (s < 5 && Math.min(...[0, 0.6, 1.2].map((d) => { const q = spotOn(p, e ? p.total - s - d : s + d); return wet(q.x, q.y); })) < 0.9) s += 0.5; if (!s) continue; shorten(end, s); const m = land.mines.find((o) => hypot(o.x - x, o.y - y) < 1.7); if (m) [m.x, m.y] = at(); } // not in a river: the mine moves with its line
  const under3 = (p: Track, i: number) => { const q = p[i], a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (-(b[1] - a[1]) / l) * 0.27, y = ((b[0] - a[0]) / l) * 0.27; return Math.max(-0.1, ground(q[0], q[1]), ground(q[0] + x, q[1] + y), ground(q[0] - x, q[1] - y)); };
  for (const p of rails) { measure(p); const n = p.length, g = (p.g = p.map((_, i) => under3(p, i))), base = g.map((v) => Math.max(LOW, v)), yA = nodeY(p[0]), yB = nodeY(p[n - 1]), endA = ends.some((e) => e[0] === p && !e[1]) ? 2.4 : 0, endB = ends.some((e) => e[0] === p && e[1]) ? 2.4 : 0, k = Math.max(0.16, (Math.abs(yA - yB) / Math.max(4, p.total - endA - endB)) * 1.1), left = (i: number) => p.total - p.len[i], // a line that stops somewhere is level there
      fixed = (i: number) => (i === 0 || (p.len[i] < endA && g[i] < yA + 0.02) ? yA : i === n - 1 || (left(i) < endB && g[i] < yB + 0.02) ? yB : null), hold = (i: number) => (town.has(p.a) && p.len[i] < 8) || (town.has(p.b) && left(i) < 8);
    const lim = base.map((v, i) => Math.max(yA - k * p.len[i], yB - k * left(i), v + (hold(i) ? 0.02 : 2.3))); for (let i = 0; i < n; i++) lim[i] = fixed(i) ?? lim[i]; const cap = sink(lim, p.len, k), keep = new Uint8Array(n), flat = level(base, p.len, 7.5); let y: number[] = [];
    for (let t = 0; t < 5; t++) { y = rise(base.map((v, i) => fixed(i) ?? (keep[i] ? Math.max(v, Math.min(flat[i], cap[i])) : Math.min(flat[i], cap[i]))), p.len, k); let again = false; for (const [a, b] of runsOf(n, (i) => y[i] < g[i] - 0.06)) { let deep = 0; for (let i = a; i <= b; i++) deep = Math.max(deep, g[i] - y[i]); if (deep < 1.25 || p.len[b] - p.len[a] < 3) { for (let i = a; i <= b; i++) keep[i] = 1; again = true; } } if (!again) break; } // a hill that is only grazed is climbed instead
    const under = runsOf(n, (i) => y[i] < g[i] - 0.06); p.tun = new Uint8Array(n); for (const [a, b] of under) p.tun.fill(1, a, b + 1);
    for (let t = 0; t < 14; t++) y = y.map((v, i) => (i && i < n - 1 ? (y[i - 1] + v * 2 + y[i + 1]) / 4 : v)); p.y = y.map((v, i) => (p.tun[i] ? v : Math.max(v, g[i])) + 0.1);
    for (const [a, b] of under) { let i = a, j = b; while (i < j && g[i] < p.y[i] + 1) i++; while (j > i && g[j] < p.y[j] + 1) j--; if (p.len[j] - p.len[i] < 3) cut(p, a, b); else { if (i > a) cut(p, a, i - 1); if (j < b) cut(p, j + 1, b); } }
    if (under.length) for (const last of [0, 1]) { for (let i = 0; i < n; i++) { g[i] = under3(p, i); p.tun[i] = p.tun[i] && g[i] > p.y[i] + 0.2 ? 1 : 0; } for (const [a, b] of runsOf(n, (i) => p.tun[i])) if (p.len[b] - p.len[a] < 3) { if (last) p.tun.fill(0, a, b + 1); else cut(p, Math.max(0, a - 1), Math.min(n - 1, b + 1)); } } if (under.length) for (let i = 0; i < n; i++) if (!p.tun[i]) p.y[i] = Math.max(p.y[i], g[i] + 0.1);
    p.holes = runsOf(n, (i) => p.tun[i]).map(([a, b]) => { let i = a, j = b; while (i < j && g[i] < p.y[i] + 0.95) i++; while (j > i && g[j] < p.y[j] + 0.95) j--; return { a, b, i, j }; }); // i and j: where the hill is thick enough to hide a train
  }
  claimAll();
  // where a branch still overlaps the line it leaves it runs at that line's height, its deck a paper's thickness lower
  for (const p of rails) p.over = new Uint8Array(p.length);
  for (const arms of NODES) { const laid: { p: Track; e: number }[] = []; for (const { p, e } of arms) { const n = p.length; let off = 0, last = -1; if (laid.length) for (let c = 0; c < n; c++) { const i = e ? n - 1 - c : c, s = e ? p.total - p.len[i] : p.len[i]; if (s > 16 && s - last > 7) break; let d = 9, h = 0; for (const o of laid) { const m = o.p.length; for (let k = 0; k < m; k++) { const j = o.e ? m - 1 - k : k, j2 = o.e ? j - 1 : j + 1; if ((o.e ? o.p.total - o.p.len[j] : o.p.len[j]) > 20 || j2 < 0 || j2 >= m) break; const A = o.p[j], B = o.p[j2], vx = B[0] - A[0], vy = B[1] - A[1], f = clamp(((p[i][0] - A[0]) * vx + (p[i][1] - A[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1), l = hypot(p[i][0] - A[0] - vx * f, p[i][1] - A[1] - vy * f); if (l < d) { d = l; h = lerp(o.p.y[j], o.p.y[j2], f); } } } if (d < 0.6) { off = h - p.y[i]; last = s; p.over[i] = 1; p.y[i] = h; } else if (last >= 0) p.y[i] = Math.max(p.tun[i] ? -9 : p.g[i] + 0.1, p.y[i] + off * (1 - ss(0, 7, s - last))); } laid.push({ p, e }); } }
  { const r = rng(8); for (const p of rails) p.t0 = 0.06 + r() * 0.45; } // when each line is laid
}
const clear = (p: Track, s: number) => { const q = spotOn(p, s); return q.h - Math.min(ground(q.x, q.y), ground(q.x - q.ty * 0.27, q.y + q.tx * 0.27), ground(q.x + q.ty * 0.27, q.y - q.tx * 0.27)); };
/** Whether bay k of a line stands on an arch. */
export const arch = (p: Track, k: number): boolean => { const s = k * BAY; return s + 1.25 < p.total && !p.tun[spotOn(p, s + 0.65).i] && clear(p, s + 0.65) > 0.62 && clear(p, s + 0.217) > 0.3 && clear(p, s + 1.083) > 0.3; };
/** Where a line crosses water that runs too high for arches. Once p.arch is known. */
export function spans(p: Track): Rail['spans'] {
  const step = BAY / 12, n = Math.floor(p.total / step), on = new Uint8Array(n + 1), high = new Set(p.arch), bay = (i: number) => Math.floor(i / 12);
  for (let i = 0; i <= n; i++) { const q = spotOn(p, i * step); on[i] = !p.tun[q.i] && !high.has(bay(i)) && Math.min(wet(q.x, q.y), wet(q.x - q.ty * 0.27, q.y + q.tx * 0.27), wet(q.x + q.ty * 0.27, q.y - q.tx * 0.27)) < 0.03 ? 1 : 0; }
  return runsOf(n + 1, (i) => on[i]).filter(([a, b]) => b - a > 2).flatMap(([a, b]) => {
    for (let k = 0; k < 2; k++) { if (a > 0 && !high.has(bay(a - 1))) a--; if (b < n && !high.has(bay(b))) b++; }
    const parts = Math.max(1, Math.round(((b - a) * step) / 2.3)), at = (k: number) => +(lerp(a, b, k / parts) * step).toFixed(4);
    return Array.from({ length: parts }, (_, k) => { const A = at(k), B = at(k + 1); let iron = true; for (let s = A; iron && s <= B; s += 0.2) { const q = spotOn(p, s); iron = !p.over[q.i] && !rails.some((o) => o !== p && o.some((v) => Math.abs(v[0] - q.x) < 0.75 && hypot(v[0] - q.x, v[1] - q.y) < 0.75)); } return { a: A, b: B, iron }; });
  });
}
