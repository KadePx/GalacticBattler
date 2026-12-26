// Puts everything on the land that is built in one place: towns, mines, roads, farms, harbours, and what goes with them.
import { fieldAt, ground, H, hypot, lerp, rng, spotOn, W, wx, wz } from '../paper';
import type { House } from '../types';
import { put, room } from './build';
import { dig, farms, HUTS } from './farms';
import { clim, land } from './ground';
import { ends, rails, trim } from './rails';
import { CROSS, network, roads } from './roads';
import { cell, flatAt, footprint, house, HOUSES, mark, pickOf, SMOKE, towns, when } from './stand';
import { settle } from './towns';

/** How likely bare stone is, by climate. */
const STONY: Record<number, number | undefined> = { 17: 0.5, 13: 0.12, 9: 0.06, 2: 0.03, 10: 0.03, 1: 0.03 };
export function plots(): void {
  const r = rng(21); land.mines.forEach((m, k) => mark(m.x, m.y, 3, 0.3 + (k % 7) * 0.08)); // no crops where a mine will be
  for (const t of towns) settle(t, r); trim(); network(land.mines.map((m, k) => dig(m, k, r)).filter((m) => m !== null));
  for (const h of HUTS) { const f = footprint(h.m, h.x, h.y, h.th, h.s); if (roads.some((w) => w.some((q, i) => i && [0, 0.33, 0.67].some((e) => { const dx = lerp(q[0], w[i - 1][0], e) - f.x, dy = lerp(q[1], w[i - 1][1], e) - f.y; return Math.abs(dx * f.c - dy * f.n) < f.w + 0.11 && Math.abs(dx * f.n + dy * f.c) < f.d + 0.11; })))) HOUSES.splice(HOUSES.indexOf(h), 1); } // the road to the pit came through here
  for (const t of towns) farms(t, r);
  for (const t of towns) if (t.bay) { // a quay, a pier, and a light on the point
    const b = t.bay, X = (d: number) => b.x + Math.cos(b.a) * d, Y = (d: number) => b.y + Math.sin(b.a) * d; house('pier', X(1.5), Y(1.5), -b.a, { at: 0, o: 0.1, gy: 0.2 }); house('quay', X(0), Y(0), -b.a, { at: 0, o: 0.1, gy: 0.3217, w: '#d9cfc0' }); mark(b.x, b.y, 1.5, 0);
    const paths = roads.flatMap((w) => w.filter((q) => hypot(q[0] - b.x, q[1] - b.y) < 19)); let L: { x: number; y: number; v: number; th: number } | null = null; for (let d = 3; d < 17; d += 0.6) for (let k = 0, m = Math.ceil(d * 8); k < m; k++) { const a = (k / m) * 6.2832, x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d; if (when(x, y) < 9 || fieldAt(x, y) < 0.2 || paths.some((q) => hypot(q[0] - x, q[1] - y) < 0.75) || HOUSES.some((h) => h.m === 'works' && hypot(h.x - x, h.y - y) < 5)) continue; let sea = 0; for (let e = 0; e < 16; e++) for (const d2 of [2.5, 5]) if (fieldAt(x + Math.cos(e * 0.3927) * d2, y + Math.sin(e * 0.3927) * d2) < 0) sea++; const v = Math.min(sea, 15) - 0.45 * d; if (sea < 9 || (L && v <= L.v)) continue; const th = [0, 1, 2, 3, 4, 5].map((q) => q + 0.4).find((q) => room('light', x, y, q, { s: 1.35, low: 0 })); if (th) L = { x, y, v, th }; } if (L) { put('light', L.x, L.y, L.th, { s: 1.35, at: 0.2, o: 0.05, low: 0 }); mark(L.x, L.y, 1.2, 0.2); } }
  { const q = HOUSES.filter((h) => h.gone > 1 && ['cottage', 'ell', 'gable', 'town'].includes(h.m)); for (let i = 0; i < 90 && q.length; i++) { const h = q[Math.floor(r() * q.length)]; SMOKE.push({ x: wx(h.x), z: wz(h.y), gy: h.gy, up: h.m === 'town' || h.m === 'gable' ? 1.0 * h.sy : 0.68, at: h.at, small: 2 }); } }
  // seen from far off, a dozen houses stand for a whole town: spread out, the oldest quarter for 1800 and the rest for 1890
  for (const t of towns) { const homes = ['cottage', 'ell', 'town', 'gable', 'flatroof', 'veranda'], big = HOUSES.filter((h) => ['church', 'light'].includes(h.m) && hypot(h.x - t.cx, h.y - t.cy) < t.reach + 8), near = HOUSES.filter((h) => homes.includes(h.m) && hypot(h.x - t.cx, h.y - t.cy) < t.reach + 1).map((h): [number, House] => [hypot(h.x - t.cx, h.y - t.cy), h]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
    for (const [most, ok] of [[5, (h) => h.at === 0], [14, (h) => h.gone > 1]] as [number, (h: House) => boolean][]) { const got: House[] = []; for (const h of near) { if (got.length >= most || !ok(h)) continue; const free = (q: House, w: number, d: number) => { const [a, b] = t.from(q.x, q.y), [u, v] = t.from(h.x, h.y); return Math.abs(a - u) > w || Math.abs(b - v) > d; }; if (got.every((q) => free(q, 4, 3.2)) && big.every((q) => (q.m === 'light' ? free(q, 3, 3) : free(q, 5.6, 3.1)))) { got.push(h); h.o = 0.03; } } } }
  for (const [p, e, [ux, uy]] of ends) { const q = e ? p[p.length - 1] : p[0]; (p.caps ??= []).push(e); house('stop', q[0] - ux * 0.2, q[1] - uy * 0.2, Math.atan2(-uy, ux), { gy: p.y[e ? p.length - 1 : 0], at: p.t0 + 0.42 * e, o: 0.4 }); }
  // where a line goes into a hill: its mouth stands where the rails still lie in the open, and masonry covers them from there until the hill does
  for (const p of rails) for (const h of p.holes) for (const [from, deep, e] of [[h.a, h.i, -1], [h.b, h.j, 1]]) {
    let s = p.len[from]; const open = () => { const q = spotOn(p, s); return [-0.46, 0, 0.46].every((d) => ground(q.x - q.ty * d, q.y + q.tx * d) < q.h + 0.02); }; while (s > 0.4 && s < p.total - 0.4 && !open()) s += e * 0.05; s += e * 0.08;
    for (let d = 0; d < Math.abs(p.len[deep] - s) + 0.1; d += 1.2) { const q = spotOn(p, s - e * d); house(d ? 'hood' : 'portal', q.x, q.y, Math.atan2(-q.ty * e, q.tx * e), { gy: q.h, at: p.t0 + 0.42 * (s / p.total), o: 0.3 }); } }
  for (const c of CROSS) house('crossing', c.x, c.y, c.th!, { gy: c.h, at: Math.max(c.at!, c.late ?? 0), o: 0.45 }); // where a road meets the rails
  // bare stones where little grows
  for (let n = 0, g = 0; g < 60000 && n < 1500; g++) { const x = r() * W, y = r() * H, b = cell(clim, x, y), p = STONY[b]; if (!p || r() > p || fieldAt(x, y) < 0.3 || !flatAt(x, y, 0.5) || [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, c]) => when(x + a, y + c) < 9)) continue; house('rock', x, y, r() * 6, { s: 0.6 + r() * 0.9, w: b === 17 ? pickOf(r, ['#a08f92', '#8d8088', '#b7a6a2']) : b === 13 ? '#e08a5c' : b === 9 ? '#cda183' : '#b9b3a2', o: 0.3 + r() * 0.7 }); mark(x, y, 0.8); n++; }
}
