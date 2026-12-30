// Where things can stand: what is taken already, the streets of villages still to be founded, and a spot for every
// farm, pit and quarry. All of it follows from the land alone, so a saved game finds everything where it was.
import { type Foot, footprint, PLAN } from '../footprint';
import { BD, BW, clamp, fieldAt, H, hypot, lerp, rng, topY, toMap, W } from '../paper';
import { STYLE } from '../style';
import type { Block, Field, Kind, Plan, Pt, Town } from '../types';
import { book, halt } from './halts';
import { CHIMNEYS, GAME_PLAN } from './models';
import type { Board, Halt, Place, Site } from './net';
import { GOODS, GROUNDS } from './rules';
import { sheet, wet } from './terrain';
import { cellAt, full, type Leap, NO, pave } from './ways';

Object.assign(PLAN, GAME_PLAN);

export const S = 2; const w = W * S, h = H * S; // the map of taken ground has two samples per cell
export type Rand = () => number;
const cell = (x: number, y: number): number => { const i = Math.round((x + 0.5) * S - 0.5), j = Math.round((y + 0.5) * S - 0.5); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
const SOFT = new Set(['rock', 'skiff', 'sheep', 'stop', 'crossing', 'station', 'works', 'pit', 'heap']); // nobody has to go round these, or they are not there in 1800

/** What the helper thread finds out about the land of 1800: which ground is taken, also by streets still to come, and how many trees stand in every cell. */
export function taken(p: Plan): { ground: Ground; wood: Uint8Array } {
  const busy = new Uint8Array(w * h), g = new Ground(busy), wood = new Uint8Array(W * H);
  for (const q of p.houses) if (q.at === 0 && !SOFT.has(q.m) && PLAN[q.m]) g.mark(footprint(q.m, q.x, q.y, q.th, q.s), 0.3); else if (q.at === 0 && (q.m === 'pier' || q.m === 'quay')) g.disc(q.x, q.y, 2.2);
  for (const f of p.fields) if (f.at === 0) g.quad(f.q);
  for (const r of p.roads) if (!r.late) for (const q of r) g.disc(q[0], q[1], 0.75, 3);
  for (const t of p.towns) for (const b of t.blocks) for (let u = -0.56; u <= 0.561; u += 0.08) for (let v = -0.58; v <= 0.581; v += 0.116) g.disc(...toMap(t, (b.i + u) * BW, (b.j + v) * BD), 0.4);
  for (const v of p.woods.groves) if (v.kind !== 'bush' && v.kind !== 'reed') v.x.forEach((x, i) => { if (v.from[i] <= 0) { const c = clamp(Math.round(v.y[i]), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1); if (wood[c] < 255) wood[c]++; } });
  return { ground: g, wood };
}

/** The map of taken ground, and the questions one asks it. 1: a building or a street, 2: a field, 3: an old road; a new road may go over the last two. */
export class Ground {
  constructor(readonly busy: Uint8Array<ArrayBuffer>) {}
  free(x: number, y: number): boolean { const c = cell(x, y); return c >= 0 && !this.busy[c]; }
  /** What lies at a point, or -1 off the map. */
  what(x: number, y: number): number { const c = cell(x, y); return c < 0 ? -1 : this.busy[c]; }
  /** open: only ground that is still free. */
  disc(x: number, y: number, r: number, v = 1, open = false): void { for (let b = Math.ceil((y - r) * S); b <= (y + r) * S; b++) for (let a = Math.ceil((x - r) * S); a <= (x + r) * S; a++) if ((a / S - x) ** 2 + (b / S - y) ** 2 <= r * r) { const c = cell(a / S, b / S); if (c >= 0 && !(open && this.busy[c])) this.busy[c] = v; } }
  /** Takes the ground of a building, and a little more all round. */
  mark(f: Foot, more = 0.1): void { const a = f.w + more, b = f.d + more, n = Math.ceil(a / 0.24), m = Math.ceil(b / 0.24); for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { const u = (a * i) / n, v = (b * j) / m, c = cell(f.x + f.c * u + f.n * v, f.y - f.n * u + f.c * v); if (c >= 0) this.busy[c] = 1; } }
  quad(q: Pt[]): void { const n = Math.ceil(Math.max(hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), hypot(q[2][0] - q[3][0], q[2][1] - q[3][1])) / 0.3), m = Math.ceil(Math.max(hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 0.3); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const c = cell(...inside(q, i / n, j / m)); if (c >= 0) this.busy[c] = 2; } }
  /** Whether a building can stand there: level, dry, and nothing in the way. more: how much room it wants round it. */
  fits(f: Foot, more = 0.12): boolean {
    const s = sheet(f.x, f.y); if (s < 1) return false; const a = f.w + more, b = f.d + more, n = Math.max(1, Math.ceil(a / 0.42)), m = Math.max(1, Math.ceil(b / 0.42));
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { const u = (a * i) / n, v = (b * j) / m, x = f.x + f.c * u + f.n * v, y = f.y - f.n * u + f.c * v; if (!this.free(x, y)) return false; }
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { const u = (a * i) / n, v = (b * j) / m, x = f.x + f.c * u + f.n * v, y = f.y - f.n * u + f.c * v; if (sheet(x, y) !== s || wet(x, y) < 0.2) return false; } return true;
  }
  /** Whether a building stands in nobody's way there. */
  clear(f: Foot): boolean { const n = Math.ceil(f.w / 0.3), m = Math.ceil(f.d / 0.3); for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { const u = (f.w * i) / n, v = (f.d * j) / m; if (!this.free(f.x + f.c * u + f.n * v, f.y - f.n * u + f.c * v)) return false; } return true; }
  /** The same for a field. */
  open(q: Pt[]): boolean { for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) if (!this.free(...inside(q, i / 6, j / 6))) return false; return true; }
  /** The nearest place to x, y where a model fits, its front more or less to the south. */
  near(m: string, x: number, y: number, s: number, r: Rand, { far = 16, more = 0.15, from = 0, worth = null as ((x: number, y: number) => number) | null } = {}): Stand | null {
    const lean = [0, 0.32, -0.32, 0.7, -0.7].map((t) => t + (r() - 0.5) * 0.24); let best: Stand | null = null, top = -1e9;
    for (let d = from; d < far; d += 0.5) { const n = Math.max(1, Math.ceil(d * 4)), a0 = r() * 6.283; for (let k = 0; k < n; k++) { const a = a0 + (k / n) * 6.283, X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d; if (!this.free(X, Y)) continue; const v = worth ? worth(X, Y) - d * 0.35 : 0; if (worth && v <= top) continue; for (const th of lean) { const f = footprint(m, X, Y, th, s); if (!this.fits(f, more)) continue; if (!worth) return { x: X, y: Y, th, f }; best = { x: X, y: Y, th, f }; top = v; break; } } } return best;
  }
}
export interface Stand { x: number; y: number; th: number; f: Foot }
/** A point of a four-cornered piece of land. */
const inside = (q: Pt[], u: number, v: number): Pt => [lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v)];

// ---------- villages ----------
/** Up to so many blocks, the nearest to the middle first, each beside one that is there already. */
function join(cand: [number, number, number][], want: number): Block[] {
  const has = new Set<string>(), out: Block[] = [], next = (i: number, j: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => has.has(i + a + ',' + (j + b)));
  for (let again = true; again && out.length < want; ) { again = false; for (const [, i, j] of cand) { const k = i + ',' + j; if (has.has(k) || (out.length && !next(i, j))) continue; has.add(k); out.push({ i, j, t: 0 }); again = true; break; } } return out;
}
/** Streets for a village nobody has founded yet: it gets a street plan of its own like the towns that are there. Every block is level, but in the hills one may lie higher than the next, and people whose mine is in the mountains live further down the valley. */
export function village(g: Ground, p: Place, n: number, sea: Uint8Array): Town | null {
  const r = rng(n * 57 + 11), k1 = r() * 6.283, k2 = r() * 6.283, want = 10, E = [-0.58, -0.29, 0, 0.29, 0.58]; let best: { sc: number; t: Town } | null = null;
  for (let d = 0; d <= (best ? 18 : 33) && !(best && best.sc > want - 1.2 - d * 0.3); d += d < 18 ? 1.5 : 3) for (let q = 0, m = Math.max(1, Math.ceil(d * 1.6)); q < m; q++) {
    const cx = p.x + Math.cos((q / m) * 6.283 + d) * d, cy = p.y + Math.sin((q / m) * 6.283 + d) * d, level = sheet(cx, cy); if (level < 1 || wet(cx, cy) < 0.6 || !g.free(cx, cy)) continue;
    for (const rot of [0.12, -0.35, 0.55, -0.8]) {
      const t: Town = { x: cx, y: cy, k: -1, kind: p.kind, cx, cy, rot, k1, k2, level, reach: 0, blocks: [], stn: { x: -999, y: -999, nx: 1, ny: 0, yard: 0 } }, high = (i: number, j: number) => { const s = sheet(...toMap(t, i * BW, j * BD)); return s >= 1 && E.every((a) => E.every((b) => { const [x, y] = toMap(t, (i + a) * BW, (j + b) * BD); return g.free(x, y) && wet(x, y) > 0.45 && sheet(x, y) === s && fieldAt(x, y) > 0.2; })) ? s : -1; };
      if (high(0, 0) < 0) continue; const cand: [number, number, number][] = [[-9, 0, 0]]; for (let j = -4; j <= 4; j++) for (let i = -3; i <= 3; i++) if (i || j) { const s = high(i, j); if (s > 0 && Math.abs(s - level) < 5) cand.push([hypot(i * BW, j * BD) + Math.abs(s - level) * 1.5, i, j]); } cand.sort((a, b) => a[0] - b[0]);
      t.blocks = join(cand, want); const sc = t.blocks.length - d * 0.3; if (best && sc <= best.sc) continue; t.blocks.forEach((b, k) => { b.t = k < 3 ? 0 : 0.12 + (k - 3) * 0.07; }); t.reach = Math.max(...t.blocks.map((b) => hypot(b.i * BW, b.j * BD))) + 2; best = { sc, t };
    }
  }
  if (!best || best.t.blocks.length < 2) return null; for (const b of best.t.blocks) for (let u = -0.56; u <= 0.561; u += 0.08) for (let v = -0.58; v <= 0.581; v += 0.116) g.disc(...toMap(best.t, (b.i + u) * BW, (b.j + v) * BD), 0.4);
  if (p.coast) { const s = shore(g, best.t.cx, best.t.cy, 16, 0.9, sea) ?? shore(g, best.t.cx, best.t.cy, 30, 0.7, sea); if (s) { best.t.bay = { x: s.x, y: s.y, a: s.a, d: 0, h: topY(1) }; g.disc(s.x, s.y, 2.2); } } return best.t;
}
/** Which way a model looks that stands on a street, its front as far to the south as the street allows. */
export const facing = (t: Town, u: number, v: number): number => { const a = toMap(t, u - 0.1, v), b = toMap(t, u + 0.1, v), th = -Math.atan2(b[1] - a[1], b[0] - a[0]); return Math.cos(th) < 0 ? th + Math.PI : th; };
/** Cottages along both sides of a block, the way towns.ts builds them. at: from when, on the town's own clock. */
export function row(t: Town, b: Block, r: Rand, big: number, at: number): Thing[] {
  const st = STYLE[t.kind], out: Thing[] = [], U = b.i * BW, V = b.j * BD, wide = BW - 0.86;
  for (const side of [1, -1]) {
    const L: [m: string, s: number, w: number][] = []; let sum = 0; for (let n = 0; n < 14; n++) { const l = r() < big ? st.big : t.kind === 'dry' ? ['flatroof'] : t.kind === 'hot' ? ['veranda'] : ['cottage', 'ell'], k = l[Math.floor(r() * l.length)], m = k === 'hallet' ? 'town' : k, q = 0.94 + r() * 0.07, e = PLAN[m][0] * q; if (sum + e > wide) continue; L.push([m, q, e]); sum += e + 0.02; }
    const gap = Math.max(0, wide - sum) / L.length; let u = U - wide / 2; L.forEach(([m, q, e], i) => { const uc = u + (e + gap) / 2; u += e + gap + 0.02; if (r() > (big ? 0.95 : 0.74)) return; const v = V + side * (BD / 2 - 0.45 - (PLAN[m][3] + PLAN[m][1] / 2) * q), [x, y] = toMap(t, uc, v), a = toMap(t, uc - 0.1, v), c = toMap(t, uc + 0.1, v); out.push({ m, x, y, th: -Math.atan2(c[1] - a[1], c[0] - a[0]) + (side < 0 ? Math.PI : 0), s: q, w: st.w[Math.floor(r() * st.w.length)], r: st.r[Math.floor(r() * st.r.length)], o: 0.1 + r() * 0.8, at: at + i * 0.012 }); });
  }
  return out;
}

// ---------- farms, pits, quarries ----------
/** A thing that stands somewhere. gy: how high, unless it stands on the ground. at: when, on the clock of its town. */
export interface Thing { m: string; x: number; y: number; th: number; s: number; sy?: number; w?: string; r?: string; o?: number; gy?: number; at?: number }
export interface Puff { x: number; y: number; up: number; small: 0 | 1 | 2 }
/** What one more level of a site brings. fell: circles in which the trees go. */
export interface Part { things: Thing[]; fields: Field[]; smoke: Puff[]; fell: [x: number, y: number, r: number][] }
/** A site on the land: its middle, where its track begins, and what comes with each level. */
export interface Plot { x: number; y: number; gate: Pt; parts: Part[]; foots: Foot[]; /** What comes when a steam pump runs here. */ pump?: Part }

const HEAP: Record<string, string> = { coal: '#3a3548', ironore: '#a8452f', copperore: '#2f8f7e' }, HEDGE: Record<Kind, string[]> = { cold: ['#5f8f6a', '#6f9a6e'], mild: ['#4f9152', '#5f9f55', '#6da858'], dry: ['#8b9d50', '#9aa85a'], hot: ['#4f9152', '#5f9f55', '#6da858'] };
const pick = <T>(r: Rand, a: T[]): T => a[Math.floor(r() * a.length)], part = (): Part => ({ things: [], fields: [], smoke: [], fell: [] });
/** A point in a model's own measure, on the map. */
export const spotOf = (s: { x: number; y: number; th: number }, a: number, b: number): Pt => { const c = Math.cos(s.th), n = Math.sin(s.th); return [s.x + c * a + n * b, s.y - n * a + c * b]; };
/** The chimneys of a model smoke. */
const reek = (p: Part, m: string, s: { x: number; y: number; th: number; s: number }): void => { for (const c of CHIMNEYS[m] ?? []) { const [x, y] = spotOf(s, c.x * s.s, c.z * s.s); p.smoke.push({ x, y, up: c.y * s.s, small: c.small }); } };
const hedge = (a: Pt, b: Pt, c: string): Field => { const l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * 0.055, ny = ((b[0] - a[0]) / l) * 0.055; return { q: [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], y: topY(sheet((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), c, kind: 5, at: 0, gone: 9, dir: Math.atan2(b[1] - a[1], b[0] - a[0]), h: 0.16 }; };

/** Fields or pastures round a farmhouse: a patchwork that bends a little, the nearest patches first. Where a whole patch does not lie level, halves and quarters of it follow the terraces. Gives as many lists as asked for, each about as large as want patches. */
function patches(g: Ground, s: Stand, lists: number, want: number, pw: number, pd: number, r: Rand): Pt[][][] {
  const k1 = r() * 6.283, k2 = r() * 6.283, fw = (u: number, v: number): Pt => spotOf(s, u + 0.45 * Math.sin(v * 0.42 + k1), v + 0.4 * Math.sin(u * 0.38 + k2)), L: [number, number, number][] = [], out: Pt[][][] = Array.from({ length: lists }, () => []), e = 0.08; let sum = 0;
  for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) L.push([hypot(i * pw, j * pd) + r() * 1.1 - (j > 0 ? 0.6 : 0), i, j]); L.sort((a, b) => a[0] - b[0]);
  const lies = (q: Pt[], n: number) => { const [mx, my] = inside(q, 0.5, 0.5), S0 = sheet(mx, my); if (S0 < 1 || !g.free(mx, my)) return false; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const [X, Y] = inside(q, i / n, j / n); if (!g.free(X, Y) || sheet(X, Y) !== S0 || wet(X, Y) < 0.3) return false; } return true; };
  const take = (a: number, b: number, x: number, y: number, part: number): void => { if (sum >= lists * want) return; const q = [fw(a + e, b + e), fw(x - e, b + e), fw(x - e, y - e), fw(a + e, y - e)]; if (lies(q, part > 0.6 ? 4 : 3)) { out[Math.min(lists - 1, Math.floor(sum / want + 1e-6))].push(q); sum += part; } else if (part > 0.3) { if (x - a > y - b) { const m = (a + x) / 2; take(a, b, m, y, part / 2); take(m, b, x, y, part / 2); } else { const m = (b + y) / 2; take(a, b, x, m, part / 2); take(a, m, x, y, part / 2); } } };
  for (const [, i, j] of L) take((i - 0.5) * pw, (j - 0.5) * pd, (i + 0.5) * pw, (j + 0.5) * pd, 1); for (const l of out) for (const q of l) g.quad(q); return out;
}
const sown = (q: Pt[], c: string, kind: number, dir: number): Field => ({ q: q as Field['q'], y: topY(sheet(...inside(q, 0.5, 0.5))), h: 0.075, c, kind, at: 0, gone: 9, dir });

/** Water a ship can come to from the edge of the map; lakes and closed lagoons are not among it. */
export function openSea(): Uint8Array { const o = new Uint8Array(W * H), l: number[] = [], ask = (x: number, y: number) => { const c = y * W + x; if (x < 0 || y < 0 || x >= W || y >= H || o[c] || fieldAt(x, y) >= -0.03) return; o[c] = 1; l.push(c); }; for (let x = 0; x < W; x++) { ask(x, 0); ask(x, H - 1); } for (let y = 0; y < H; y++) { ask(0, y); ask(W - 1, y); } while (l.length) { const c = l.pop()!, x = c % W, y = (c / W) | 0; ask(x + 1, y); ask(x - 1, y); ask(x, y + 1); ask(x, y - 1); } return o; }
const reaches = (b: { x: number; y: number; a: number }, sea: Uint8Array): boolean => [2, 4, 6].some((d) => sea[cellAt(b.x + Math.cos(b.a) * d, b.y + Math.sin(b.a) * d)]);
/** The nearest stretch of beach with open water before it: a point at the water's edge, and which way the sea lies. sea: only where ships can come. */
export function shore(g: Ground, x: number, y: number, far: number, room = 1.2, sea: Uint8Array | null = null): { x: number; y: number; a: number } | null {
  const f3 = (X: number, Y: number) => { let s = 0; for (const [a, b] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) s += clamp(fieldAt(X + a, Y + b), -2, 1); return s; }; let best: { x: number; y: number; a: number } | null = null, top = -1e9;
  for (let j = Math.ceil(y - far); j <= y + far; j++) for (let i = Math.ceil(x - far); i <= x + far; i++) {
    const d0 = hypot(i - x, j - y); if (d0 > far || i < 14 || j < 14 || i > W - 14 || j > H - 14 || 10 - d0 * 0.4 <= top) continue; const f = fieldAt(i, j); if (f < 0.03 || f > 0.4 || !g.free(i, j) || wet(i, j) < 0.9) continue;
    const a = Math.atan2(f3(i, j - 1.2) - f3(i, j + 1.2), f3(i - 1.2, j) - f3(i + 1.2, j)), c = Math.cos(a), s = Math.sin(a); let d = 0; while (d < 3 && fieldAt(i + c * d, j + s * d) > 0) d += 0.1; if (d >= 3 || d < 0.2) continue;
    const bx = i + c * d, by = j + s * d; let open = 0; for (let e = 1; e < 11; e++) if (fieldAt(bx + c * e, by + s * e) < -0.05) open++; if (open < 6 || [room, -room].some((v) => fieldAt(bx + c * 0.4 - s * v, by + s * 0.4 + c * v) > 0 || fieldAt(bx - c * 0.55 - s * v, by - s * 0.55 + c * v) < 0.01 || !g.free(bx - c - s * v, by - s + c * v))) continue; const v = open - d0 * 0.4; if (v > top && (!sea || reaches({ x: bx, y: by, a }, sea))) { top = v; best = { x: bx, y: by, a }; }
  }
  return best;
}

/** Finds the ground for one site and takes it. */
export function plot(g: Ground, q: Site, home: Place, wood: Uint8Array, cost: Float32Array, n: number): Plot | null {
  const r = rng(n * 131 + 7), kind = home.kind, st = STYLE[kind], parts = Array.from({ length: q.rich }, part), foots: Foot[] = [], green = () => pick(r, HEDGE[kind]);
  /** Books the ground for one model near a point. */
  const stand = (m: string, x: number, y: number, s = 1, o: Parameters<Ground['near']>[5] = {}): (Stand & { s: number }) | null => { for (const k of [1, 0.82, 0.68]) { const e = g.near(m, x, y, s * k, r, k < 0.7 && !o.from ? { ...o, far: 27, more: 0.12 } : o); if (e) { g.mark(e.f, 0.12); foots.push(e.f); return { ...e, s: s * k }; } } return null; };
  /** Keeps the way in free: nothing is built there, and a road may come. */
  const aisle = (x: number, y: number, dx: number, dy: number): void => { const l = hypot(dx, dy) || 1; for (let d = 0; d < 4.6; d += 0.45) { const X = x + (dx / l) * d, Y = y + (dy / l) * d; if (d && !g.free(X, Y) && d > 0.7) break; g.disc(X, Y, 0.62, 3); } };
  const clear = (x: number, y: number) => g.free(x, y) && sheet(x, y) >= 1 && wet(x, y) > 0.55 && cost[cellAt(x, y)] < NO;
  /** Where the track begins: before the front if one can walk on from there, or else on the side with the clearest way out. */
  const gate = (e: Stand): Pt => {
    let best: Pt = [e.f.x + e.f.n * (e.f.d + 0.8), e.f.y + e.f.c * (e.f.d + 0.8)], top = 0, out: Pt = [e.f.n, e.f.c];
    [[0, 1], [0.4, 1], [-0.4, 1], [1, 0.4], [-1, 0.4], [1, -0.4], [-1, -0.4], [0.4, -1], [-0.4, -1]].forEach(([a, b], k) => { for (const m of [0.75, 1.1, 1.6]) { const X = e.f.x + e.f.c * a * (e.f.w + m) + e.f.n * b * (e.f.d + m), Y = e.f.y - e.f.n * a * (e.f.w + m) + e.f.c * b * (e.f.d + m); if (!clear(X, Y)) continue; const l = hypot(X - e.f.x, Y - e.f.y) || 1, dx = (X - e.f.x) / l, dy = (Y - e.f.y) / l; let d = 0; while (d < 5 && clear(X + dx * d, Y + dy * d)) d += 0.45; if (d - k * 0.12 - m * 0.2 > top) { top = d - k * 0.12 - m * 0.2; best = [X, Y]; out = [dx, dy]; } } });
    aisle(best[0], best[1], out[0], out[1]); return best;
  };
  const put = (p: Part, m: string, e: { x: number; y: number; th: number }, s = 1, more: Partial<Thing> = {}): void => { p.things.push({ m, x: e.x, y: e.y, th: e.th, s, o: 0.06, ...more }); }, done = (e: Stand, way = gate(e)): Plot => ({ x: e.f.x, y: e.f.y, gate: way, parts, foots });
  /** Small things strewn about, clear of what stands there. */
  const strew = (p: Part, m: string, x: number, y: number, r0: number, r1: number, many: number, more: () => Partial<Thing> = () => ({})): void => { for (let k = 0, t = 0; k < many && t < many * 6; t++) { const a = r() * 6.283, d = Math.sqrt(lerp(r0 * r0, r1 * r1, r())), X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d; if (!g.free(X, Y) || sheet(X, Y) < 1 || wet(X, Y) < 0.25) continue; p.things.push({ m, x: X, y: Y, th: r() * 6.283, s: 0.9 + r() * 0.25, o: 0.3 + r() * 0.5, ...more() }); k++; } };

  if (q.good === 'timber') {
    const many = (x: number, y: number) => { let s = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) s += wood[clamp(Math.round(y) + j, 0, H - 1) * W + clamp(Math.round(x) + i, 0, W - 1)]; return Math.min(s, 60) * 0.12; }, e = stand('camp', q.x, q.y, 1.1, { far: 15, worth: many }); if (!e) return null; const way = gate(e);
    parts.forEach((p, k) => { const R = 2.5 + k * 0.95; p.fell.push([e.f.x, e.f.y, R]); if (!k) { put(p, 'camp', e, e.s, { r: st.r[1] }); reek(p, 'camp', e); } const l = g.near('logpile', e.f.x, e.f.y, 1, r, { from: 1.3 + k * 0.4, far: 6 }); if (l) { g.mark(l.f, 0.1); put(p, 'logpile', l, 1, { o: 0.2 }); } strew(p, 'stump', e.f.x, e.f.y, k ? R - 1 : 1.2, R, 7 + k * 3); }); return done(e, way);
  }
  if (q.good === 'fish') {
    const b = shore(g, q.x, q.y, 22) ?? shore(g, q.x, q.y, 40); if (!b) return null; const at = (a: number, c: number): Pt => [b.x + Math.cos(b.a) * a - Math.sin(b.a) * c, b.y + Math.sin(b.a) * a + Math.cos(b.a) * c], e: Stand = { x: b.x, y: b.y, th: -b.a, f: { x: b.x, y: b.y, c: Math.cos(b.a), n: -Math.sin(b.a), w: 1, d: 0.3 } }; aisle(...at(-1.5, 0), -Math.cos(b.a), -Math.sin(b.a)); g.disc(...at(-0.4, 0), 0.9); let boats: Pt[] = [];
    parts.forEach((p, k) => {
      if (!k) { const [x, y] = at(0.6, 0); p.things.push({ m: 'jetty', x, y, th: -b.a, s: 1, gy: 0.2, o: 0.06 }); } const hut = k < 2 ? g.near('fishhut', ...at(-1.5, k ? -1.6 : 1.5), 1, r, { far: 4 }) : null; if (hut) { g.mark(hut.f, 0.1); foots.push(hut.f); put(p, 'fishhut', hut, 1, { w: pick(r, st.w), r: pick(r, st.r), o: 0.1 }); } const net = g.near('netrack', ...at(-1.2, k % 2 ? 2.4 : -1.4), 1, r, { far: 5 }); if (net) { g.mark(net.f, 0.1); put(p, 'netrack', net, 1, { o: 0.3 }); }
      for (let t = 0, m = 0; t < 90 && m < 3; t++) { const [x, y] = at(0.9 + r() * 3.4, (r() < 0.5 ? -1 : 1) * (0.55 + r() * 2.8)), f = fieldAt(x, y); if (f > -0.09 || f < -0.95 || boats.some((c) => hypot(c[0] - x, c[1] - y) < 0.7)) continue; boats.push([x, y]); p.things.push({ m: 'skiff', x, y, th: -b.a + (r() - 0.5) * 1.6, s: 1.05, gy: topY(sheet(x, y)) - 0.012, w: pick(r, ['#d9503f', '#f3e3c4', '#2f938b', '#e9b949', '#3f5f8f']), o: 0.4 }); m++; }
    });
    boats = []; const way = at(-1.5, 0); return { x: b.x, y: b.y, gate: way, parts, foots };
  }
  if (q.good === 'grain') {
    const m = kind === 'dry' ? 'flatroof' : kind === 'hot' ? 'veranda' : 'ell', e = stand(m, q.x, q.y, 1, { far: 20, more: 0.7 }); if (!e) return null; const way = gate(e), barn = g.near('barn', e.x, e.y, 1, r, { from: 1, far: 4 }); if (barn) { g.mark(barn.f, 0.1); foots.push(barn.f); } const crops = [pick(r, st.f), pick(r, st.f), '#e8c654'], dir = -e.th + (r() < 0.5 ? 0 : 1.571), all = patches(g, e, q.rich, 6, 2.5, 2.0, r);
    parts.forEach((p, k) => { if (!k) { put(p, m, e, e.s, { w: pick(r, st.w), r: pick(r, st.r), o: 0.04 }); if (barn) put(p, 'barn', barn); p.smoke.push({ x: e.x, y: e.y, up: 0.75, small: 2 }); } for (const f of all[k]) { p.fields.push(sown(f, pick(r, crops), Math.floor(r() * 3), dir + (r() < 0.25 ? 1.571 : 0))); if (r() < 0.55) p.fields.push(hedge(f[0], f[1], green())); if (r() < 0.4) p.fields.push(hedge(f[1], f[2], green())); if (r() < 0.3) { const [x, y] = inside(f, 0.2 + r() * 0.6, 0.2 + r() * 0.6); p.things.push({ m: 'haystack', x, y, th: r() * 6, s: 0.9 + r() * 0.3, gy: p.fields[p.fields.length - 1].y + 0.07, o: 0.5 }); } } }); return done(e, way);
  }
  if (q.good === 'cotton') { // rows of bushes with white tufts, and bales that wait for a cart
    const m = kind === 'dry' ? 'flatroof' : 'veranda', e = stand(m, q.x, q.y, 1, { far: 20, more: 0.7 }); if (!e) return null; const way = gate(e), barn = g.near('barn', e.x, e.y, 1, r, { from: 1, far: 4 }), dir = -e.th; if (barn) { g.mark(barn.f, 0.1); foots.push(barn.f); } const by = barn?.f ?? e.f, all = patches(g, e, q.rich, 6, 2.6, 2.1, r);
    parts.forEach((p, k) => { if (!k) { put(p, m, e, e.s, { w: pick(r, st.w), r: pick(r, st.r), o: 0.04 }); if (barn) put(p, 'barn', barn); p.smoke.push({ x: e.x, y: e.y, up: 0.75, small: 2 }); } for (const f of all[k]) { p.fields.push(sown(f, pick(r, ['#5d9450', '#6aa257', '#74a95c']), 6, dir + (r() < 0.2 ? 1.571 : 0))); if (r() < 0.3) p.fields.push(hedge(f[0], f[1], green())); } strew(p, 'bales', by.x, by.y, 0.8, 2.3, 2); }); return done(e, way);
  }
  if (q.good === 'cattle' || q.good === 'wool') {
    const cow = q.good === 'cattle', m = cow ? 'cowshed' : 'fold', e = stand(m, q.x, q.y, 1, { far: 20, more: 0.6 }); if (!e) return null; const way = gate(e), all = patches(g, e, q.rich, 3, 3.1, 2.4, r), grass = kind === 'cold' ? '#a9c27c' : kind === 'dry' ? '#b9c26c' : '#9fcb68';
    parts.forEach((p, k) => { if (!k) put(p, m, e, e.s, { w: '#b8463c', r: st.r[0] }); for (const f of all[k]) { const small = hypot(f[1][0] - f[0][0], f[1][1] - f[0][1]) * hypot(f[2][0] - f[1][0], f[2][1] - f[1][1]) < 4; const F0 = sown(f, grass, 3, -e.th); p.fields.push(F0); f.forEach((a, i) => { const b = f[(i + 1) % 4]; for (const [u, v] of [[0.03, 0.4], [0.58, 0.97]]) p.fields.push(hedge([lerp(a[0], b[0], u), lerp(a[1], b[1], u)], [lerp(a[0], b[0], v), lerp(a[1], b[1], v)], green())); }); for (let c = 0; c < (cow ? 4 : 6) / (small ? 2 : 1); c++) { const [x, y] = inside(f, 0.15 + r() * 0.7, 0.15 + r() * 0.7); p.things.push({ m: cow ? 'cow' : 'sheep', x, y, th: r() * 6.283, s: cow ? 1.15 : 1.2, gy: F0.y + 0.075, w: cow ? pick(r, ['#a5583f', '#fff4e0', '#7a4a3a', '#c98a55']) : undefined, o: 0.35 + r() * 0.4 }); } } if (cow) strew(p, 'haystack', e.f.x, e.f.y, 1, 2.6, 1); }); return done(e, way);
  }
  if (HEAP[q.good]) {
    const e = stand('pit', q.x, q.y, 1.15, { far: q.good === 'copperore' ? 44 : 18, more: 0.5 }); if (!e) return null; const way = gate(e), c = HEAP[q.good];
    parts.forEach((p, k) => { if (!k) { put(p, 'pit', e, e.s, { o: 0.02 }); const [x, y] = spotOf(e, -0.98 * e.s, -0.02); p.smoke.push({ x, y, up: 0.78 * e.s, small: 1 }); } else if (k === 2) { const t = stand('pit', e.x, e.y, 1.05, { from: 2, far: 8 }); if (t) { put(p, 'pit', t, t.s); const [x, y] = spotOf(t, -0.98 * t.s, -0.02); p.smoke.push({ x, y, up: 0.78 * t.s, small: 1 }); } } const t = stand('heap', e.x, e.y, 0.62, { from: 1.2, far: 7 }); if (t) put(p, 'heap', t, t.s, { w: c, o: 0.05 }); for (let i = 0; i < 2; i++) { const o = stand(kind === 'dry' ? 'flatroof' : 'cottage', e.x, e.y, 0.86, { from: 2, far: 8, more: 0.2 }); if (o) put(p, kind === 'dry' ? 'flatroof' : 'cottage', o, o.s, { w: pick(r, st.w), r: '#4a4560', o: 0.2 }); } }); return done(e, way);
  }
  const m = { stone: 'quarry', clay: 'claypit', salt: 'saltpans', nitrates: 'nitrepit', sulphur: 'sulphur', limestone: 'limepit', sand: 'sandpit' }[q.good]; if (!m) return null; const e = stand(m, q.x, q.y, 1, { far: 18, more: 0.4 }); if (!e) return null; const way = gate(e);
  parts.forEach((p, k) => { const t = k ? stand(m, e.x, e.y, 1, { from: 1.6, far: 9 }) : e; if (t) { put(p, m, t, t.s, { w: pick(r, st.w), r: st.r[0], o: 0.02 }); reek(p, m, t); } }); return done(e, way);
}

/** Puts a model of a site where room was found for it, with its smoke. */
const put = (p: Part, m: string, e: { x: number; y: number; th: number }): void => { p.things.push({ m, x: e.x, y: e.y, th: e.th, s: 1, o: 0.03 }); reek(p, m, { ...e, s: 1 }); };
/** Whether one gets away from a gate at all: out of the crowd that has grown up around it, to open land. */
function leaves([x, y]: Pt, busy: Uint8Array, cost: Float32Array, far = 13, /** Gets every cell one can reach, where one does not get away. */ closed?: Set<number>): boolean {
  const c0 = cellAt(x, y), seen = new Set([c0]), l = [c0]; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (hypot((c0 % W) + i - x, ((c0 / W) | 0) + j - y) < 1.15) { const c = c0 + j * W + i; if (!seen.has(c)) { seen.add(c); l.push(c); } } const shut = (c: number) => cost[c] > NO || full(busy, c)[0] > 1;
  for (const c of l) { if (hypot((c % W) - x, ((c / W) | 0) - y) > far) return true; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const n = c + j * W + i; if (seen.has(n) || shut(n) || (i && j && (shut(c + i) || shut(c + j * W)))) continue; seen.add(n); l.push(n); } } if (closed) for (const c of l) closed.add(c); return false;
}
/** Which piece of land everything lies on: people go from any point of one to any other, over bridges too. Gives the number of the nearest piece that is more than a scrap, or -1. */
function pieces(cost: Float32Array, leaps: Leap[]): (x: number, y: number, r: number) => number {
  const at = new Int32Array(cost.length).fill(-1), size: number[] = [], l: number[] = [], root: number[] = [], find = (i: number): number => { while (root[i] !== i) i = root[i]; return i; };
  for (let c0 = 0; c0 < at.length; c0++) { if (at[c0] >= 0 || cost[c0] > NO) continue; const k = size.length; l.length = 0; l.push(c0); at[c0] = k; for (let i = 0; i < l.length; i++) for (const d of [1, -1, W, -W]) { const n = l[i] + d; if (n >= 0 && n < at.length && at[n] < 0 && cost[n] <= NO) { at[n] = k; l.push(n); } } size.push(l.length); root.push(k); }
  for (const e of leaps) { const a = at[e.a] < 0 ? -1 : find(at[e.a]), b = at[e.b] < 0 ? -1 : find(at[e.b]); if (a >= 0 && b >= 0 && a !== b) { root[Math.max(a, b)] = Math.min(a, b); size[Math.min(a, b)] += size[Math.max(a, b)]; } }
  return (x, y, r) => { let best = -1, near = 1e9; for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) { const k = i < 0 || j < 0 || i >= W || j >= H ? -1 : at[j * W + i], d = (i - x) * (i - x) + (j - y) * (j - y); if (k >= 0 && d < near && size[find(k)] >= 60) { near = d; best = find(k); } } return best; };
}
/** What the map says about the board. towns: the streets of every place, laid out or still to come. */
export interface Lots { towns: (Town | null)[]; plots: Plot[] }
/** Finds the ground for everything on the board and moves its sites there. Places and sites without any room leave the board, so that nobody is ever sent to one. What came into the game after its first age gets what is left, and may shut nobody in: so on a land that is being played nothing ever moves. stops: where the railway of 1890 has its stations. */
export function settle(b: Board, towns: Town[], g: Ground, wood: Uint8Array, cost: Float32Array, stops: (Halt | undefined)[] = [], leaps: Leap[] = []): Lots {
  const sea = openSea(), T = b.places.map((p, n) => { if (p.town >= 0) return towns[p.town]; const t = village(g, p, n, sea); if (t) pave(t, cost); return t; }), first = (q: Site) => GOODS[q.good].age === 1, all = b.sites.map((q, i) => (T[q.node] && first(q) ? plot(g, q, b.places[q.node], wood, cost, i) : null)); all.forEach((p, i) => { if (p && !leaves(p.gate, g.busy, cost)) all[i] = null; });
  const was = new Uint8Array(g.busy.length), land = pieces(cost, leaps), shut = (x: number, y: number) => all.some((p) => p && hypot(p.gate[0] - x, p.gate[1] - y) < 30 && !leaves(p.gate, g.busy, cost)), later = (goods: string[]) => b.sites.forEach((q, i) => {
    if (!goods.includes(q.good)) return; const on = land(q.x, q.y, 3), same = (t: Town | null): t is Town => !!t && land(t.cx, t.cy, t.reach + 3) === on; if (!same(T[q.node])) { let d = 110; q.node = -1; T.forEach((t, n) => { const e = same(t) ? hypot(t.cx - q.x, t.cy - q.y) : d; if (e < d) { d = e; q.node = n; } }); } if (q.node < 0) return; was.set(g.busy); // up in the mountains there is often no room for a village: then people come from the nearest one that has a way there
    const p = (all[i] = plot(g, q, b.places[q.node], wood, cost, i)); if (p && (shut(p.x, p.y) || !leaves(p.gate, g.busy, cost, 50))) all[i] = null; if (!all[i]) g.busy.set(was);
  });
  later(GROUNDS[0]); T.forEach((t, n) => { const p = b.places[n], h = t && halt(t, g, cost, (e, closed) => leaves(e, g.busy, cost, 50, closed), p.town >= 0 ? stops[p.town] : undefined); if (!t || !h) return; was.set(g.busy); book(g, t, h); if (shut(h.x, h.y)) g.busy.set(was); p.halt = h; });
  b.sites.forEach((q, i) => { const p = all[i], r = rng(i * 53 + 5); if (!p || !HEAP[q.good]) return; for (let k = 0; k < 6 && !p.pump; k++) { const e = g.near('pumphouse', p.x, p.y, 1, r, { from: 1.4 + k, far: 13, more: 0.1 }); if (!e) continue; was.set(g.busy); g.mark(e.f, 0.1); if (shut(p.x, p.y)) { g.busy.set(was); continue; } p.foots.push(e.f); put(p.pump = part(), 'pumphouse', e); } }); // hardly any mine has no room for one
  for (const goods of GROUNDS.slice(1)) later(goods); const plots = all.filter((p) => !!p);
  b.sites = b.sites.filter((q, i) => { const p = all[i]; if (p) { const t = T[q.node]!; q.x = p.gate[0]; q.y = p.gate[1]; q.far = Math.max(4, Math.round(hypot(q.x - t.cx, q.y - t.cy) * 1.25 + 2)); } return !!p; }); b.ways = b.ways.filter((w) => T[w.a] && T[w.b]); b.places.forEach((p, n) => { const s = T[n]?.bay; if (p.coast && !(s && reaches(s, sea))) p.coast = false; }); b.sea = b.sea.filter((l) => T[l.a] && T[l.b] && b.places[l.a].coast && b.places[l.b].coast); return { towns: T, plots };
}
