// Where people can walk and ships can lie, the sea lanes, and the clouds over them.
import { at, clamp, fieldAt, ground, H, hypot, measure, rng, ROUND, stroll, W, wx, wz } from '../paper';
import type { Cloud, Line, Plan, Pt, Ship } from '../types';
import { land, smoothLine, wet } from './ground';
import { HOUSES, sheet, towns } from './stand';

/** Places over the map where a cloud hides no town, no name and no summit. Seen the way one first sees the land, a cloud covers what lies UP to the north of the ground right under it. */
const UP = 26;
export function skySpots(n: number): Cloud[] {
  const r = rng(230), out: Cloud[] = [], o = openSea(), star = Math.min(52, o.d * 0.62); for (let g = 0; g < 4000 && out.length < n; g++) { const s = 30 + r() ** 1.5 * 34, x = -40 + r() * (W + 80), y = 60 + r() * (H - 100); if (towns.some((t) => Math.abs(t.cx - x) < 42 + s * 1.2 && y - UP - t.cy < 18 + s * 0.6 && t.cy - (y - UP) < 36 + s * 0.6) || hypot(o.x - x, (o.y - (y - UP)) * 1.3) < star + 8 + s * 1.25 || out.some((q) => hypot(q.mx - x, (q.my - y) * 1.6) < 175)) continue; let high = 0; for (let a = -1; a <= 1; a += 0.5) for (let b = -0.6; b <= 0.6; b += 0.6) high = Math.max(high, fieldAt(clamp(x + a * s, 1, W - 2), clamp(y + b * s, 1, H - 2))); if (high > 4.5) continue; out.push({ mx: x, my: y, x: wx(x), z: wz(y), s }); } return out;
}

/** How far round each block people can walk without leaving the town's level or getting wet: the longest stretch of its streets. */
export function walks(): void {
  const N = 26; for (const t of towns) for (const b of t.blocks) { const fine = Array.from({ length: N }, (_, i) => { const [x, y] = stroll(t, b, (i / N) * ROUND, 0); return sheet(x, y) === t.level && wet(x, y) > 0.35; }); let best = [0, 0]; for (let i = 0; i < N; i++) { let k = 0; while (k < N && fine[(i + k) % N]) k++; if (k > best[1]) best = [i, k]; } if (best[1] >= 5) b.walk = [(best[0] / N) * ROUND, best[1] >= N ? ROUND : ((best[1] - 1) / N) * ROUND]; }
}
export function fleet(): Ship[] {
  const r = rng(29), out: Ship[] = []; for (const t of towns) { if (!t.bay) continue; const b = t.bay, got: Pt[] = [[b.x + Math.cos(b.a) * 1.2, b.y + Math.sin(b.a) * 1.2]]; for (let g = 0; g < 260 && got.length < 7; g++) { const a = b.a + (r() - 0.5) * 2.5, d = 2.8 + r() * 9, x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d, f = fieldAt(x, y); if (f > -0.45 || f < -5 || [0, 1, 2, 3].some((e) => fieldAt(x + Math.cos(e * 1.571) * 1.3, y + Math.sin(e * 1.571) * 1.3) > -0.3) || [0, 1, 2, 3, 4, 5, 6, 7].some((e) => sheet(x + Math.cos(e * 0.785) * 1.4, y + Math.sin(e * 0.785) * 1.4) !== sheet(x, y)) || got.some((q) => hypot(q[0] - x, q[1] - y) < 2.3) || HOUSES.some((h) => h.m === 'skiff' && hypot(h.x - x, h.y - y) < 1.9)) continue; got.push([x, y]); out.push({ x, y, gy: ground(x, y), a: r() * 0.9 - 0.45 + t.k, big: got.length > 5, late: got.length > 3 }); } } return out;
}

// ---------- shipping ----------
/** The widest patch of open sea on the map, for the compass star. */
export function openSea(): Plan['rose'] { let b = { x: 0, y: 0, d: 0 }; for (let y = 70; y < H - 60; y += 6) for (let x = 70; x < W - 60; x += 6) { const d = Math.min(land.dep[y * W + x] / 2, x * 0.8, (W - x) * 0.8, y * 0.9, (H - y) * 0.9); if (d > b.d) b = { x, y, d }; } return b; }
export function seaways(): Line[] {
  const r = rng(77), out: Line[] = [], sd = (x: number, y: number) => at(land.dep, W, H, x, y) / 2;
  for (let t = 0; t < 900 && out.length < 18; t++) { let x = 40 + r() * (W - 80), y = 40 + r() * (H - 80); const keep = 8 + r() * 16; if (Math.abs(sd(x, y) - keep) > 3 || out.some((p) => p.some((q) => hypot(q[0] - x, q[1] - y) < 45))) continue; const p: Pt[] = [], dir = r() < 0.5 ? 1 : -1; for (let i = 0; i < 150; i++) { const gx = sd(x + 3, y) - sd(x - 3, y), gy = sd(x, y + 3) - sd(x, y - 3), l = hypot(gx, gy) || 1, e = clamp((sd(x, y) - keep) * 0.12, -1, 1); x += ((-gy / l) * dir - (gx / l) * e) * 1.5; y += ((gx / l) * dir - (gy / l) * e) * 1.5; if (x < 25 || y < 25 || x > W - 25 || y > H - 25 || sd(x, y) < 4) break; p.push([x, y]); } if (p.length > 50) { const q = smoothLine(p, 8, 1) as Line; let y = q.map((e) => ground(e[0], e[1])); for (let k = 0; k < 10; k++) y = y.map((v, i) => (y[Math.max(0, i - 1)] + v * 2 + y[Math.min(y.length - 1, i + 1)]) / 4); q.y = y; out.push(measure(q)); } }
  return out;
}
