// What stands where, and from when: a rough map of taken ground, and the exact ground plans of buildings.
// Times run from 0 (1800) to 1 (1890).
import { clamp, fieldAt, ground, H, hypot, lerp, rng, sheetOf, ss, W } from '../paper';
import type { Foot } from '../footprint';
import type { Style } from '../style';
import type { Field, House, Kind, Lamp, Pt, Road, Smoke, Town, TreeKind } from '../types';

export type Rand = () => number;
/** A way to walk up to a place: its first point is a map cell, the rest leads on to the door or the square. */
export interface Door { c: number; p: Pt; tail: Pt[]; cost: number; bay?: Town['bay'] }
/** A town while it is being planned. */
export interface Site extends Town {
  /** Lines that end here, the side of them it lies on, and how far it is from the station's door to the first street. */
  deg: number; side: number; ahead: number; st: Style;
  to(u: number, v: number): Pt; from(x: number, y: number): Pt;
  /** Whether a point lies on its streets, or within e of them. */
  on(x: number, y: number, e?: number): boolean;
  gates: Door[]; light?: Pt;
}
/** Reads a map of the land at the nearest cell. */
export const cell = (a: ArrayLike<number>, x: number, y: number): number => a[clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)];
export { STYLE } from '../style';
// ---------- what is already standing where, and from when ----------
export const B2 = 2, busy = new Float32Array(W * H * B2 * B2).fill(9);
/** Takes the ground round a point from time t on. */
export const mark = (x: number, y: number, r: number, t = 0): void => { for (let j = Math.floor((y - r) * B2); j <= (y + r) * B2; j++) for (let i = Math.floor((x - r) * B2); i <= (x + r) * B2; i++) if (i >= 0 && j >= 0 && i < W * B2 && j < H * B2 && (i / B2 - x) ** 2 + (j / B2 - y) ** 2 <= r * r) { const k = j * W * B2 + i; if (t < busy[k]) busy[k] = t; } };
/** Gives the ground round a point back, where it was taken at just that time. */
export const free = (x: number, y: number, r: number, t: number): void => { for (let j = Math.floor((y - r) * B2); j <= (y + r) * B2; j++) for (let i = Math.floor((x - r) * B2); i <= (x + r) * B2; i++) if (i >= 0 && j >= 0 && i < W * B2 && j < H * B2 && (i / B2 - x) ** 2 + (j / B2 - y) ** 2 <= r * r && busy[j * W * B2 + i] === t) busy[j * W * B2 + i] = 9; };
/** From when the ground at a point is taken; 9 is never. */
export const when = (x: number, y: number): number => busy[clamp(Math.round(y * B2), 0, H * B2 - 1) * W * B2 + clamp(Math.round(x * B2), 0, W * B2 - 1)];
export const noise = (() => { const r = rng(91), g = new Float32Array(4096).map(r); return (x: number, y: number): number => { const X = Math.floor(x), Y = Math.floor(y), a = ss(0, 1, x - X), b = ss(0, 1, y - Y), q = (i: number, j: number) => g[((j & 63) << 6) | (i & 63)]; return lerp(lerp(q(X, Y), q(X + 1, Y), a), lerp(q(X, Y + 1), q(X + 1, Y + 1), a), b); }; })();
export const sheet = (x: number, y: number): number => sheetOf(fieldAt(x, y)), flatAt = (x: number, y: number, r: number): boolean => { const s = sheet(x, y); return s >= 0 && sheet(x - r, y) === s && sheet(x + r, y) === s && sheet(x, y - r) === s && sheet(x, y + r) === s; };
/** A tree someone planted. b: whose woods its colour comes from, tight: may stand close to a wall. */
export interface Planted { k: TreeKind; x: number; y: number; s: number; from: number; gone?: number; b: number; c?: string; tight?: number }
export const HOUSES: House[] = [], FIELDS: Field[] = [], PLANTED: Planted[] = [], LAMPS: Lamp[] = [], SMOKE: Smoke[] = [];
export let towns: Site[];
export const setTowns = (t: Site[]): void => { towns = t; };
export { PLAN, footprint, touch, type Foot } from '../footprint';
export interface Taken extends Foot { t0: number; t1: number }
const AT = new Map<string, Taken[]>(), hut = (x: number, y: number) => Math.floor(x / 4) + ',' + Math.floor(y / 4);
export const around = (x: number, y: number): Taken[] => { const o: Taken[] = [], X = Math.floor(x / 4), Y = Math.floor(y / 4); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of AT.get(X + a + ',' + (Y + b)) ?? []) o.push(q); return o; };
/** How far a point is from the nearest building that stands at time t. */
export const gapTo = (x: number, y: number, t0 = 0, t1 = 9): number => { let d = 9; for (const q of around(x, y)) { if (q.t0 >= t1 || q.t1 <= t0) continue; const dx = x - q.x, dy = y - q.y, a = Math.abs(dx * q.c - dy * q.n) - q.w, b = Math.abs(dx * q.n + dy * q.c) - q.d; d = Math.min(d, hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0)); } return d; };
export const pickOf = <T>(r: Rand, a: T[]): T => a[Math.floor(r() * a.length)];
export const house = (m: string, x: number, y: number, th: number, o?: Partial<House>): House => { const h = { m, x, y, gy: Math.max(0, ground(x, y)), th, s: 1, sy: 1, w: '#fff', r: '#d9533f', at: 0, gone: 9, o: 0.5, ...o }; HOUSES.push(h); return h; };
/** Books the ground of a building. */
export const claim = (b: Taken): void => { const k = hut(b.x, b.y); if (!AT.has(k)) AT.set(k, []); AT.get(k)!.push(b); };
/** A strip of ground from a to b, w to each side and h high: a hedge, unless k says otherwise. */
export const strip = (a: Pt, b: Pt, w: number, h: number, y: number, c: string, at: number, gone: number, k = 5): void => { const l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * w, ny = ((b[0] - a[0]) / l) * w; FIELDS.push({ q: [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], y, c, kind: k, at, gone, dir: Math.atan2(b[1] - a[1], b[0] - a[0]), h }); };
