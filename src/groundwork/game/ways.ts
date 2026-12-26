// The land as somebody sees it who plans a road: what every square kilometre costs, where a river can be
// crossed, and how one walks into a town. The helper thread works this out once.
import { drawn } from '../maps';
import { BD, BW, fieldAt, H, hypot, lerp, sheetOf, toMap, topY, W } from '../paper';
import type { Plan, Pt, Town } from '../types';
import { price, sheet, wet } from './terrain';

/** Anything dearer than this cannot be crossed. */
export const NO = 1e8;
export const cellAt = (x: number, y: number): number => Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)));
/** Where a road can cross a river square on, from one cell to another, and the bridge it takes. */
export interface Leap { a: number; b: number; cost: number; x: number; y: number; nx: number; ny: number; half: number; h: number }
/** A way into a town: the cell where it leaves the open land, and the streets from there to the square. */
export interface Door { c: number; tail: Pt[]; cost: number }
/** doors: for every place of the board. */
export interface Grid { cost: Float32Array; high: Float32Array; leaps: Leap[]; doors: Door[][] }

/** Where streets leave a town, and the way from there along the streets to its square. The streets are those of 1890, so a road never ends at a wall later on. */
export function gates(t: Town, cost: Float32Array): Door[] {
  const has = new Set(t.blocks.map((b) => b.i + ',' + b.j)), Bk = (i: number, j: number) => has.has(i + ',' + j), runs = (I: number, J: number, a: number, b: number) => (a ? Bk(a > 0 ? I + 1 : I, J) || Bk(a > 0 ? I + 1 : I, J + 1) : Bk(I, b > 0 ? J + 1 : J) || Bk(I + 1, b > 0 ? J + 1 : J)), D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], prev = new Map<string, Pt | null>(), q: [I: number, J: number, n: number][] = [], out: Door[] = [];
  const { i: i0, j: j0 } = t.blocks[0]; for (const I of [i0 - 1, i0]) for (const J of [j0 - 1, j0]) { prev.set(I + ',' + J, null); q.push([I, J, 0]); }
  for (let h = 0; h < q.length; h++) { const [I, J, n] = q[h]; for (const [a, b] of D4) if (runs(I, J, a, b) && !prev.has(I + a + ',' + (J + b))) { prev.set(I + a + ',' + (J + b), [I, J]); q.push([I + a, J + b, n + 1]); } }
  for (const [I, J, n] of q) for (const [a, b] of D4) {
    if (runs(I, J, a, b)) continue; const at = (d: number) => toMap(t, (I + 0.5) * BW + a * d, (J + 0.5) * BD + b * d), level = t.k < 0 ? sheet(...at(0.6)) : t.level; if ([0.6, 1.2, 1.8, 2.5].some((d) => sheet(...at(d)) !== level || wet(...at(d)) < 0.35) || cost[cellAt(...at(2.5))] > NO) continue;
    const pts: Pt[] = [at(2.5), at(1.7), at(0.9), at(0.3), at(0)]; for (let k: Pt = [I, J]; ; ) { const m = prev.get(k[0] + ',' + k[1]); if (!m) break; for (let f = 1; f <= 6; f++) pts.push(toMap(t, (lerp(k[0], m[0], f / 6) + 0.5) * BW, (lerp(k[1], m[1], f / 6) + 0.5) * BD)); k = m; } out.push({ c: cellAt(...pts[0]), tail: pts, cost: 0.5 + n * 0.7 });
  }
  return out;
}

/** How much of a cell stands full: samples of the map of taken ground (see Ground in plots.ts) with a building in them, and with a field. */
export function full(busy: Uint8Array, c: number): [house: number, field: number] { const w = W * 2, i = (c % W) * 2, j = ((c / W) | 0) * 2; let house = 0, field = 0; for (const k of [j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1]) { if (busy[k] === 1) house++; else if (busy[k] === 2) field++; } return [house, field]; }
/** Nobody lays a road where a town has its streets. */
export const pave = (t: Town, cost: Float32Array): void => { for (const b of t.blocks) for (let u = -2.4; u <= 2.41; u += 0.48) for (let v = -1.9; v <= 1.91; v += 0.475) cost[cellAt(...toMap(t, b.i * BW + u, b.j * BD + v))] = 1e9; };
export function survey(p: Plan): Omit<Grid, 'doors'> {
  const N = W * H, cost = new Float32Array(N), high = new Float32Array(N), leaps: Leap[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = y * W + x, f = fieldAt(x, y); high[c] = topY(sheetOf(f)); cost[c] = f < 0.03 || x < 3 || y < 3 || x > W - 4 || y > H - 4 || wet(x, y) < 0.55 ? 1e9 : price(x, y, f); }
  for (const t of p.towns) pave(t, cost);
  for (const h of p.houses) if (['mill', 'barn', 'cottage', 'ell', 'veranda', 'flatroof'].includes(h.m) && h.at === 0) cost[cellAt(h.x, h.y)] = 1e9;
  for (const r of drawn(p.maps.rivers)) for (let i = 3; i < r.length - 3; i += 2) {
    const a = r[i - 2], b = r[i + 2], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, [x, y, hw] = r[i], far = hw + 1.2, E = [1, -1].map((e): Pt => [x + nx * far * e, y + ny * far * e]), S = sheet(x, y);
    if (S < 1 || E.some((e) => sheet(...e) !== S || wet(...e) < 0.6) || [1, -1].some((e) => [0.35, 0.6, 0.85].some((d) => wet(x + nx * (hw + d) * e, y + ny * (hw + d) * e) < 0.12))) continue;
    const A = cellAt(...E[0]), B = cellAt(...E[1]); if (A !== B && cost[A] < NO && cost[B] < NO) leaps.push({ a: A, b: B, cost: 2.5 + 2.5 * hw, x, y, nx, ny, half: hw + 0.34, h: topY(S) });
  }
  return { cost, high, leaps };
}
