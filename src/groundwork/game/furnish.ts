// The last touches to a land of 1800 before it is drawn. Whatever comes or goes with the growth of a town is taken
// off the common clock and put on a list of that town's own, and there is made room for what the player will build.
import { type Copies, copies, NEVER } from '../gfx/shapes';
import { TOWNS } from '../gfx/uniforms';
import type { House, Town } from '../types';
import { H, rng, W } from '../paper';
import type { Ready } from '../prepare';
import type { More } from './early';
import { inTown } from './early';
import { AXLE, GAME_MODELS, WAGONS, WHEELS } from './models';

/** The moments of one town, the earliest first. key: which list the thing is on (twice its number in keys, and one more if it goes), id: its place there. */
export interface Beats { t: Float32Array; key: Uint16Array; id: Uint32Array }
/** keys: h and a model, w and a patch of woods, or field, lamp, post, road, smoke, beam. */
export interface Clocks { keys: string[]; towns: Beats[]; /** For every town the copy that is its well, its quay and its pier, or -1. */ own: Record<'well' | 'quay' | 'pier', Int32Array> }

/** How many more copies of a model may come: enough for every place on the map to be settled. */
const ROOM: Record<string, number> = { cottage: 700, ell: 500, veranda: 500, flatroof: 500, town: 450, gable: 300, row: 200, barn: 90, church: 60, hall: 60, stall: 140, well: 60, storehouse: 60, rock: 120, pit: 40, heap: 80, sheep: 900, skiff: 160, stump: 900, cow: 420, haystack: 260, logpile: 120, stack: 260, pegs: 40, scaffold: 40, tent: 40, jetty: 60, halt: 60, stop: 120, crossing: 220, pumphouse: 60, flue: 60, cranes: 60, watercastle: 30, springhouse: 30, trench: 40, lane: 800, steps: 90, stairs: 90, flight: 90, post: 900, stepped: 110, guild: 110, mansard: 110, parade: 110, terraces: 110, khan: 110, galleries: 110, shophouses: 110 };
export function pad(c: Copies, more: number): Copies { const n = c.n + more, f = (a: Float32Array) => { const o = new Float32Array(n * 4); o.set(a); return o; }, u = (a: Uint8Array) => { const o = new Uint8Array(n * 4); o.set(a); return o; }; return { n: c.n, a: f(c.a), b: f(c.b), c: u(c.c), d: u(c.d) }; }
/** Everyone who walks or drives gets a colour of their own; more of them come with new villages. */
const COATS = ['#d9533f', '#2f8f88', '#e9b949', '#3d4f86', '#f3e6d2', '#8a4a6b', '#5c8f4f', '#e58a4f', '#46343f'], HATS = ['#2c2540', '#7a4a3a', '#4a3340', '#c9483a', '#2f5f66'];

export function furnish(ready: Ready): void {
  const { shapes: S, life: L } = ready, more = ready.more as More, T = L.towns, keys: string[] = [], lists: [t: number, key: number, id: number][][] = T.map(() => []);
  /** The town a point in the world belongs to. */
  const of = (x: number, z: number): number => { let b = -1, d = 46; T.forEach((t: Town, k) => { const e = Math.hypot(t.cx - (x + W / 2 - 0.5), t.cy - (z + H / 2 - 0.5)); if (e < d) { d = e; b = k; } }); return b; };
  const list = (name: string): number => keys.push(name) * 2 - 2;
  for (const [m, make] of Object.entries(GAME_MODELS)) { S.models[m] = make().geo(); S.houses[m] ??= copies([]); } for (const [m, make] of Object.entries(WAGONS)) S.models[m] = make().geo(); for (const m in ROOM) if (S.models[m]) S.houses[m] ??= copies([]);
  S.axles = Object.fromEntries([...WHEELS].map((m) => [m, AXLE]));

  // where fields and farmhouses are still to come, by squares of four cells: trees go there when they do
  const later = new Map<number, number[][]>(), sq = (x: number, z: number) => Math.floor((x + W) / 4) * 1000 + Math.floor((z + H) / 4), soon = (e: number[], x: number, z: number, r: number) => { for (let i = Math.floor((x - r) / 4); i <= (x + r) / 4; i++) for (let j = Math.floor((z - r) / 4); j <= (z + r) / 4; j++) { const q = sq(i * 4, j * 4), l = later.get(q); if (l) l.push(e); else later.set(q, [e]); } };
  for (let f = 0, { position: P, aT, aM } = S.fields; f * 80 < aT.length; f++) if (aT[f * 80] > 0 && aT[f * 80] <= 1) soon([0, 1, 2, 3].flatMap((c) => [P[f * 60 + c * 3], P[f * 60 + c * 3 + 2]]), aM[f * 60], aM[f * 60 + 2], 2.4);
  for (const m in S.houses) { const { n, a, b } = S.houses[m]; for (let j = 0; j < n * 4; j += 4) if (b[j + 2] > 0 && b[j + 2] <= 1) soon([a[j], a[j + 2]], a[j], a[j + 2], 0.9); }
  const falls = (x: number, z: number) => (later.get(sq(x, z)) ?? []).some((q) => { if (q.length < 8) return Math.hypot(q[0] - x, q[1] - z) < 0.9; let s = 0; for (let i = 0; i < 4; i++) { const j = ((i + 1) % 4) * 2, c = (q[j] - q[i * 2]) * (z - q[i * 2 + 1]) - (q[j + 1] - q[i * 2 + 1]) * (x - q[i * 2]); s += Math.sign(c); } return Math.abs(s) > 3; });

  const own = { well: new Int32Array(TOWNS).fill(-1), quay: new Int32Array(TOWNS).fill(-1), pier: new Int32Array(TOWNS).fill(-1) };
  for (const m in S.houses) {
    const { n, a, b } = S.houses[m], key = list('h' + m), mine = own[m as 'well'] as Int32Array | undefined;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const at = b[j + 2], gone = b[j + 3], k = of(a[j], a[j + 2]); b[j + 2] = at > 0 ? NEVER : 0; b[j + 3] = NEVER;
      if (mine) { if (k >= 0) mine[k] = i; b[j + 2] = NEVER; continue; } // these three wait until somebody builds them
      if (k < 0) continue; if (at > 0 && at <= 1) lists[k].push([at, key, i]); if (gone <= 1) lists[k].push([gone, key + 1, i]);
    }
    S.houses[m] = pad(S.houses[m], ROOM[m] ?? 45);
  }
  S.woods.forEach((p, w) => { const key = list('w' + w); for (let i = 0, j = 0; i < p.n; i++, j += 4) { const from = p.aR[j + 2], gone = p.aR[j + 3], x = p.aP[j], z = p.aP[j + 2], k = from > 0 || gone <= 1 ? of(x, z) : -1; p.aR[j + 2] = from > 0 ? NEVER : 0; p.aR[j + 3] = NEVER; if (k < 0) continue; if (from > 0 && from <= 1) lists[k].push([from, key, i]); if (gone <= 1 && (inTown(T[k], x + W / 2 - 0.5, z + H / 2 - 0.5) || falls(x, z))) lists[k].push([gone, key + 1, i]); } });
  { const { aT, aM } = S.fields, key = list('field'); for (let f = 0; f * 80 < aT.length; f++) { const j = f * 80, at = aT[j], gone = aT[j + 1], x = aM[f * 60], z = aM[f * 60 + 2], k = of(x, z), goes = gone <= 1 && k >= 0 && inTown(T[k], x + W / 2 - 0.5, z + H / 2 - 0.5, 1.6); for (let c = 0; c < 80; c += 4) { aT[j + c] = at > 0 ? NEVER : 0; aT[j + c + 1] = NEVER; } if (k >= 0 && at > 0 && at <= 1) lists[k].push([at, key, f]); if (goes) lists[k].push([gone, key + 1, f]); } }
  { const { position: P, aO } = S.lamps, key = list('lamp'); for (let i = 0; i * 2 < aO.length; i++) { const at = aO[i * 2], k = of(P[i * 3], P[i * 3 + 2]); if (!at) continue; aO[i * 2] = at > 0 ? NEVER : 0; if (k >= 0 && Math.abs(at) <= 1) lists[k].push([Math.abs(at), at > 0 ? key : key + 1, i]); } }
  { const { n, a, b } = S.posts, key = list('post'); for (let i = 0; i < n; i++) { const at = b[i * 4 + 2], k = of(a[i * 4], a[i * 4 + 2]); b[i * 4 + 3] = NEVER; if (at <= 0) continue; b[i * 4 + 2] = NEVER; if (k >= 0 && at <= 1) lists[k].push([at, key, i]); } }
  { const { position: P, aS, aK } = S.lines, key = list('road'); for (let v = 0; v * 3 < P.length; v++) { const q = aK[v * 4]; if (q !== 3 && q !== 4) continue; const gone = aS[v * 3 + 2], k = gone <= 1 ? of(P[v * 3], P[v * 3 + 2]) : -1; if (gone > 0) aS[v * 3 + 2] = NEVER; if (gone > 0 && k >= 0) lists[k].push([gone, key + 1, v]); } }
  { const key = list('smoke'); L.smoke.forEach((s, i) => { if (s.at <= 0) return; const k = of(s.x, s.z); if (k >= 0 && s.at <= 1) lists[k].push([s.at, key, i]); s.at = NEVER; }); for (let i = 0; i < 280; i++) L.smoke.push({ x: 0, z: 0, gy: 0, up: 0, at: NEVER, small: 0, on: 0 }); }
  { const { a, b } = S.beams, key = list('beam'); for (let i = 0; i * 4 < a.length; i++) { const at = b[i * 2 + 1], k = of(a[i * 4], a[i * 4 + 2]); if (at <= 0) continue; b[i * 2 + 1] = NEVER; if (k >= 0 && at <= 1) lists[k].push([at, key, i]); } }
  { const add = 2400, o = S.lamps, n = o.aO.length / 2, P = new Float32Array((n + add) * 3), A = new Float32Array((n + add) * 4), O = new Float32Array((n + add) * 2); P.set(o.position); A.set(o.aL); O.set(o.aO); for (let i = n; i < n + add; i++) O[i * 2] = NEVER; more.lamps = n; S.lamps = { position: P, aL: A, aO: O }; }
  { const r = rng(77), any = (c: string[]) => c[Math.floor(r() * c.length)], dress = (n: number): Partial<House>[] => Array.from({ length: n }, () => ({ w: any(COATS), r: any(HATS) })), f = S.movers.folk, c = copies(dress(700)), o = pad(f, 700); o.c.set(c.c, f.n * 4); o.d.set(c.d, f.n * 4); o.n = f.n + 700; S.movers.folk = o; }
  { const b = new Uint8Array(256 * TOWNS); b.set(ready.blocks); ready.blocks = b; }
  more.clocks = { keys, own, towns: lists.map((l) => { l.sort((a, b) => a[0] - b[0]); return { t: Float32Array.from(l, (e) => e[0]), key: Uint16Array.from(l, (e) => e[1]), id: Uint32Array.from(l, (e) => e[2]) }; }) };
}
