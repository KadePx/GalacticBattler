// Where trains can stop at a place: a straight, level and dry strip beside its streets, with room for a platform on
// the side of the town, and a way out to open land at one end at least. All rails of a place meet in the middle of it.
import { footprint } from '../footprint';
import { BD, BW, hypot, toPlan, W } from '../paper';
import type { Pt, Town } from '../types';
import type { Halt } from './net';
import type { Ground } from './plots';
import { sheet, wet } from './terrain';
import { cellAt, type Door, full, NO } from './ways';

/** The eight ways a train can look on a map of squares, in a ring, and the one of them that comes closest to a direction. */
export const RING: Pt[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], look = (x: number, y: number): number => { let h = 0, best = -1e9; for (let i = 0; i < 8; i++) { const d = (RING[i][0] * x + RING[i][1] * y) * (i & 1 ? 0.70710678 : 1); if (d > best) { best = d; h = i; } } return h; };

/** Half the length of the strip, how far to its side the platform lies, and how far past its end there has to be open land. */
export const HALF = 3.6, SIDE = 0.78; const OUT = 1.8;
/** How far a point is from the streets of a town; below zero on them. */
export function off(t: Town, x: number, y: number): number { const [u, v] = toPlan(t, x, y); let d = 1e9; for (const b of t.blocks) { const p = Math.abs(u - b.i * BW) - BW / 2, q = Math.abs(v - b.j * BD) - BD / 2; d = Math.min(d, p > 0 && q > 0 ? hypot(p, q) : Math.max(p, q)); } return d; }
/** Which side of the rails the town lies on: 1 or -1, as seen along them. */
export const townSide = (t: { cx: number; cy: number }, h: Halt): number => ((t.cx - h.x) * -h.ty + (t.cy - h.y) * h.tx < 0 ? -1 : 1);
/** The platform: its middle, and the angle of a model whose front looks to the rails. */
export function platform(t: { cx: number; cy: number }, h: Halt): { x: number; y: number; th: number } { const e = townSide(t, h), nx = -h.ty * e, ny = h.tx * e; return { x: h.x + nx * SIDE, y: h.y + ny * SIDE, th: Math.atan2(-nx, -ny) }; }

/** Whether a train gets away from a point: it cannot turn on the spot, and has to go a little straight on between two turns to the same side. */
function runs([x, y]: Pt, tx: number, ty: number, busy: Uint8Array, cost: Float32Array, far = 15): boolean {
  const c0 = cellAt(x, y), shut = (c: number) => cost[c] > NO || full(busy, c)[0] > 1, h0 = look(tx, ty), l = [(c0 * 8 + h0) * 3], seen = new Set(l); if (shut(c0)) return false;
  for (const q of l) { const t = q % 3, h = ((q / 3) | 0) & 7, c = Math.floor(q / 24); if (hypot((c % W) - x, ((c / W) | 0) - y) > far) return true; for (const s of [0, 1, 2]) { if (s && s === t) continue; const o = (h + (s === 2 ? 7 : s)) & 7, [i, j] = RING[o], n = c + j * W + i, e = (n * 8 + o) * 3 + s; if (seen.has(e) || shut(n) || (i && j && (shut(c + i) || shut(c + j * W)))) continue; seen.add(e); l.push(e); } } return false;
}
/** Finds one. leaves: whether one gets away from a point to open land; hint: where the railway of 1890 has its station. */
export function halt(t: Town, g: Ground, cost: Float32Array, leaves: (p: Pt, closed: Set<number>) => boolean, hint?: Halt): Halt | null {
  const list: { sc: number; h: Halt }[] = [];
  /** How bad a spot is, or -1 where no train can stop. */
  const judge = (h: Halt): number => {
    const S = sheet(h.x, h.y); if (S < 1) return -1; const d = off(t, h.x, h.y); if (d < 0.62 || d > 6) return -1; const e = townSide(t, h), on = (a: number, w: number): Pt => [h.x + h.tx * a - h.ty * e * w, h.y + h.ty * a + h.tx * e * w]; let sc = d * 1.1;
    for (let a = -HALF; a <= HALF + 0.01; a += 0.45) for (const w of [-0.4, 0, 0.4]) { const [x, y] = on(a, w), c = g.what(x, y); if (c === 1 || c < 0 || sheet(x, y) !== S || wet(x, y) < 0.5) return -1; if (c === 2) sc += 0.04; else if (c === 3) sc += 0.16; }
    for (const a of [-1, -0.5, 0, 0.5, 1]) for (const w of [0.7, 1.15]) { const [x, y] = on(a, w), c = g.what(x, y); if (c === 1 || c < 0 || sheet(x, y) !== S || wet(x, y) < 0.3) return -1; if (c === 3) sc += 0.3; }
    let ways = 0; for (const k of [1, -1]) { const p = on(k * (HALF + OUT), 0), c = cellAt(...p); if (cost[c] < NO && full(g.busy, c)[0] < 2 && Math.abs(sheet(...p) - S) < 3) ways++; } return ways ? sc + (ways < 2 ? 2.5 : 0) + hypot(h.x - t.cx, h.y - t.cy) * 0.12 : -1;
  }, look = (h: Halt, plus: number) => { const sc = judge(h); if (sc >= 0) list.push({ sc: sc + plus, h }); };
  if (hint) for (let a = -4; a <= 4; a++) for (const w of [-0.2, 0, 0.2]) for (const turn of [-0.08, 0, 0.08]) { const c = Math.cos(turn), s = Math.sin(turn); look({ x: hint.x + hint.tx * a * 0.4 - hint.ty * w, y: hint.y + hint.ty * a * 0.4 + hint.tx * w, tx: hint.tx * c - hint.ty * s, ty: hint.tx * s + hint.ty * c }, -2 + Math.abs(a) * 0.1 + Math.abs(w) + Math.abs(turn) * 3); }
  const R = t.reach + 5; for (let j = -R; j <= R; j += 0.5) for (let i = -R; i <= R; i += 0.5) { const x = t.cx + i, y = t.cy + j; if (g.what(x, y) === 1) continue; const d = off(t, x, y); if (d < 0.62 || d > 6) continue; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI; look({ x, y, tx: Math.cos(a), ty: Math.sin(a) }, 0); } }
  list.sort((a, b) => a.sc - b.sc); const short = (v: number, k: number) => Math.round(v * k) / k; let tries = 0, one: Halt | null = null, late = 0; const closed = new Set<number>();
  for (const { sc, h: { x, y, tx, ty } } of list) { if (tries > 90 || (one && sc > late + 5)) break; const h = { x: short(x, 1000), y: short(y, 1000), tx: short(tx, 1e5), ty: short(ty, 1e5) }, ends = [1, -1].map((k): [Pt, number] => [[h.x + h.tx * k * (HALF + 0.9), h.y + h.ty * k * (HALF + 0.9)], k]).filter(([p]) => !closed.has(cellAt(...p))); if (!ends.length) continue; tries++; const n = ends.filter(([p, k]) => runs(p, h.tx * k, h.ty * k, g.busy, cost) && leaves(p, closed)).length; if (n > 1) return h; if (n && !one) { one = h; late = sc; } } return one;
}
/** Nothing is built there or right at its ends any more, and roads go another way if they can. */
export function book(g: Ground, t: Town, h: Halt): void { for (let a = -HALF - 3; a <= HALF + 3; a += 0.2) g.disc(h.x + h.tx * a, h.y + h.ty * a, 0.45, 2, true); const p = platform(t, h); g.mark(footprint('halt', p.x, p.y, p.th, 1), 0.05); }
/** The two ways in: from where the strip ends to its middle. */
export const doors = (h: Halt, cost: Float32Array): Door[] => [1, -1].flatMap((k) => { const at = (d: number): Pt => [h.x + h.tx * k * d, h.y + h.ty * k * d], c = cellAt(...at(HALF + 0.9)); return cost[c] > NO ? [] : [{ c, tail: [HALF + 0.4, HALF - 0.6, 2, 1, 0].map(at), cost: 0 }]; });
