// The sheet of paper everything stands on: one smooth height field, measured in paper levels, and the
// small tools shared by the planner (which runs ahead of time) and the page. One land per page load.
import type { Line, Town } from './types';

export const W = 1024, H = 768; // the map, in cells of one km
export const MG = 144, FW = W + 2 * MG, FH = H + 2 * MG; // the field reaches out over the sea around the map
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ss = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rng = (seed: number) => (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const hypot = Math.hypot;
export const BERTH = 0.95; // how far from the middle of a pier a ship lies beside it
export const wx = (x: number): number => x + 0.5 - W / 2, wz = (y: number): number => y + 0.5 - H / 2; // map cell to world

// ---------- paper levels ----------
export const FAN = 0.5; // each step is three thin sheets, fanned out over this much of a level
export const Yc = (L: number): number => L * (0.95 + 0.045 * L); // how high a level lies; mountains get thicker sheets
/** Which sheet a field value lies on: three to a level, below zero the sheets of the sea. */
export const sheetOf = (f: number): number => { if (f < 0) return Math.floor(f); const L = Math.floor(f); return L * 3 + Math.min(2, Math.floor(((f - L) * 3) / FAN)); };
export const topY = (i: number): number => (i >= 0 ? Yc((i + 1) / 3) : -0.28 - 0.5 * (-i - 1));

export let F: Float32Array;
export const setField = (f: Float32Array): void => { F = f; };
const bs = (t: number): [number, number, number, number] => [((1 - t) ** 3) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6];
/** The same smooth surface the graphics chip draws, for placing things. Takes map cells. */
export function fieldAt(x: number, y: number): number {
  x = clamp(x + MG, 1, FW - 3); y = clamp(y + MG, 1, FH - 3); const X = Math.floor(x), Y = Math.floor(y), a = bs(x - X), b = bs(y - Y); let s = 0;
  for (let j = 0; j < 4; j++) { const o = (Y + j - 1) * FW + X - 1; s += b[j] * (F[o] * a[0] + F[o + 1] * a[1] + F[o + 2] * a[2] + F[o + 3] * a[3]); } return s;
}
export const ground = (x: number, y: number): number => topY(sheetOf(fieldAt(x, y)));
/** Reads a grid between its cells. */
export const at = (a: ArrayLike<number>, w: number, h: number, x: number, y: number): number => { x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001); const X = x | 0, Y = y | 0, fx = x - X, fy = y - Y, i = Y * w + X; return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy; };

// ---------- lines ----------
/** Works out how far along the line each of its points lies. */
export const measure = <T extends Line>(p: T): T => { let s = 0; p.len = p.map((q, i) => (i ? (s += hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1])) : 0)); p.total = s; return p; };
/** Rounds the corners of a line. */
export const chaikin = <P extends number[]>(p: P[]): P[] => { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; o.push(a.map((v, k) => lerp(v, b[k], 0.25)) as P, a.map((v, k) => lerp(v, b[k], 0.75)) as P); } o.push(p[p.length - 1]); return o; };
export interface Spot { x: number; y: number; h: number; tx: number; ty: number; i: number }
/** A point on a line, in map cells: where, how high, which way the line runs there, and after which corner. */
export const spotOn = (p: Line, s: number): Spot => { s = clamp(s, 0.001, p.total - 0.001); let a = 0, b = p.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (p.len[m] <= s) a = m; else b = m; } const f = (s - p.len[a]) / (p.len[b] - p.len[a] || 1), A = p[a], B = p[b], l = hypot(B[0] - A[0], B[1] - A[1]) || 1; return { x: lerp(A[0], B[0], f), y: lerp(A[1], B[1], f), h: p.y ? lerp(p.y[a], p.y[b], f) : 0, tx: (B[0] - A[0]) / l, ty: (B[1] - A[1]) / l, i: a }; };
/** The same in the world: x, height, z, and the angle a model on the line takes. */
export const along = (p: Line, s: number): [number, number, number, number] => { const q = spotOn(p, s); return [wx(q.x), q.h, wz(q.y), Math.atan2(-q.ty, q.tx)]; };
export const TILE = 64, PART = 128; // trees, and railways and roads, are drawn by patches of land this wide
export const BAY = 1.3; // one arch of a railway bridge

// ---------- towns ----------
export const BW = 3.7, BD = 2.7; // a block of houses, from street to street
type Bent = Pick<Town, 'cx' | 'cy' | 'rot' | 'k1' | 'k2'>;
/** Streets are bent a little, no two towns the same way: from a town's own street plan to the map. */
export const toMap = (t: Bent, u: number, v: number): [number, number] => { const c = Math.cos(t.rot), s = Math.sin(t.rot), a = u + 0.55 * Math.sin(v * 0.4 + t.k1), b = v + 0.5 * Math.sin(u * 0.36 + t.k2); return [t.cx + a * c - b * s, t.cy + a * s + b * c]; };
/** And back. */
export const toPlan = (t: Bent, x: number, y: number): [number, number] => { const c = Math.cos(t.rot), s = Math.sin(t.rot), dx = x - t.cx, dy = y - t.cy, a = dx * c + dy * s, b = dy * c - dx * s; let u = a, v = b; for (let i = 0; i < 4; i++) { const n = a - 0.55 * Math.sin(v * 0.4 + t.k1); v = b - 0.5 * Math.sin(u * 0.36 + t.k2); u = n; } return [u, v]; };
export const ROUND = 2 * (BW + BD); // all the way round one block
/** Walks round a block: s along its streets, o to the side of their middle. */
export const stroll = (t: Bent, b: { i: number; j: number }, s: number, o: number): [number, number] => { const a = BW / 2, c = BD / 2; let u, v; s = ((s % ROUND) + ROUND) % ROUND; if (s < BW) { u = -a + s; v = -c - o; } else if (s < BW + BD) { u = a + o; v = -c + s - BW; } else if (s < 2 * BW + BD) { u = a - (s - BW - BD); v = c + o; } else { u = -a - o; v = c - (s - 2 * BW - BD); } return toMap(t, b.i * BW + u, b.j * BD + v); };
