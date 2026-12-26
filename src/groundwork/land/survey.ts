// Reads a finished land the way a surveyor would: rivers as lines, how far out the sea is, and which
// places a first set of railways would join. The paper towns and lines of the draft are planned on this.
import { clamp, KM_W, Noise, route, type Deposit, type F32, type Land, type Mineral, type Place, type U8 } from './maker';

export type Cell = [x: number, y: number];
export type River = [x: number, y: number, flow: number][];
export interface Mine extends Place { k: Mineral }
export interface Survey {
  seed: number; W: number; H: number;
  /** Height in metres, in steps of a half; -1 is sea. */
  hM: F32;
  bio: U8;
  /** Distance to land in half kilometres, for the depth of the sea. */
  dep: U8;
  towns: Place[]; res: Deposit[]; rivers: River[]; mines: Mine[];
  /** Railway cells from one junction, town or mine to the next. */
  chains: Cell[][];
}

const LEAST = 22, BIG = 300; // water in a cell that makes a stream, and in a river that is worth drawing
const STEEP = 0.13; // how much railways mind a slope

/** Every stream from its spring to the sea or to the bigger one it joins; only those that end as rivers are kept. */
function rivers(L: Land): River[] {
  const { W, H, flow, sea, rec } = L, fed = new Uint8Array(W * H), done = new Uint8Array(W * H), out: River[] = [];
  for (const i of L.ord) if (flow[i] > LEAST && !sea[rec[i]]) fed[rec[i]] = 1;
  const springs = L.ord.filter((i) => flow[i] > LEAST && !fed[i]).sort((a, b) => flow[b] - flow[a]);
  for (const s of springs) {
    const p: River = [];
    for (let i = s; ; i = rec[i]) { p.push([i % W, (i / W) | 0, Math.round(flow[i])]); if (sea[i] || done[i] || rec[i] === i) break; }
    if (p.length > 5 && p[p.length - 1][2] >= BIG) { out.push(p); for (const [x, y] of p) done[y * W + x] = 1; } // one that is left out must not cut the next one short
  }
  return out;
}

/** The shortest useful tree of railways between the towns, a few links more, and a branch to every mine in reach. */
function network(L: Land): { mines: Mine[]; chains: Cell[][] } {
  const { W, H, towns: T } = L, cs = KM_W / W, cell = (i: number): Cell => [i % W, (i / W) | 0];
  const links: { a: number; b: number; cost: number }[] = [];
  for (let a = 0; a < T.length; a++) {
    const near = T.map((t, b) => [Math.hypot(t.x - T[a].x, t.y - T[a].y), b]).filter(([, b]) => b !== a).sort((p, q) => p[0] - q[0]).slice(0, 5);
    for (const [, b] of near) if (!links.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) { const r = route(L, T[a], T[b], null, STEEP); if (r) links.push({ a, b, cost: r.cost }); }
  }
  links.sort((p, q) => p.cost - q.cost);
  const used = new Uint8Array(W * H), lines: { a: number; b: number; p: number[] }[] = [], lay = (a: number, b: number, p: number[]) => { for (const i of p) used[i] = 1; lines.push({ a, b, p }); };
  const join = (e: { a: number; b: number }) => { const r = route(L, T[e.a], T[e.b], used, STEEP); if (r) lay(e.a, e.b, r.path); };
  const g = T.map((_, i) => i), root = (x: number): number => (g[x] === x ? x : (g[x] = root(g[x])));
  for (const e of links) if (root(e.a) !== root(e.b)) { g[root(e.a)] = root(e.b); join(e); }
  for (const e of links.filter((e) => !lines.some((l) => l.a === e.a && l.b === e.b)).slice(0, 9)) join(e);
  const mines: Mine[] = [];
  for (const r of L.res) {
    if (r.k === 'fish' || r.k === 'geothermal' || r.k === 'uranium' || L.sea[r.y * W + r.x]) continue;
    const near = T.map((q, i) => [Math.hypot(q.x - r.x, q.y - r.y) * cs, i]).sort((p, q) => p[0] - q[0]).slice(0, 2); if (!near.length || near[0][0] > 95) continue;
    let best: ReturnType<typeof route> = null; for (const [, i] of near) { const e = route(L, T[i], r, used, STEEP); if (e && (!best || e.cost < best.cost)) best = e; }
    if (best) { lay(-1, -1, best.path); mines.push({ k: r.k, x: r.x, y: r.y }); }
  }
  // cut the net into chains that run from one joint to the next
  const next = new Map<number, Set<number>>(), tie = (a: number, b: number) => { let s = next.get(a); if (!s) next.set(a, s = new Set()); s.add(b); };
  for (const l of lines) for (let i = 1; i < l.p.length; i++) { tie(l.p[i - 1], l.p[i]); tie(l.p[i], l.p[i - 1]); }
  const stops = new Set([...T, ...mines].map((q) => q.y * W + q.x)), joint = (i: number) => stops.has(i) || next.get(i)!.size !== 2, seen = new Set<string>(), key = (a: number, b: number) => (a < b ? a + '_' + b : b + '_' + a), chains: Cell[][] = [];
  for (const s of next.keys()) if (joint(s)) for (const n of next.get(s)!) {
    if (seen.has(key(s, n))) continue;
    const c = [s]; let p = s, i = n;
    for (;;) { seen.add(key(p, i)); c.push(i); if (joint(i)) break; const q = [...next.get(i)!].find((v) => v !== p)!; p = i; i = q; }
    chains.push(c.map(cell));
  }
  return { mines, chains };
}

/** Exact distance to the nearest marked cell, in cells: two passes of parabolas. */
function reach(on: U8, W: number, H: number): Float64Array {
  const INF = 1e12, g = new Float64Array(W * H).map((_, i) => (on[i] ? 0 : INF));
  const run = (n: number, get: (i: number) => number, set: (i: number, d: number) => void) => {
    const v = new Int32Array(n), z = new Float64Array(n + 1), q = new Float64Array(n); for (let i = 0; i < n; i++) q[i] = get(i); let k = 0; z[0] = -INF; z[1] = INF;
    for (let i = 1; i < n; i++) { let s; for (;;) { s = (q[i] + i * i - q[v[k]] - v[k] * v[k]) / (2 * i - 2 * v[k]); if (s > z[k] || k === 0) break; k--; } if (s <= z[k]) v[k] = i; else { k++; v[k] = i; z[k] = s; } z[k + 1] = INF; }
    k = 0; for (let i = 0; i < n; i++) { while (z[k + 1] < i) k++; set(i, (i - v[k]) ** 2 + q[v[k]]); }
  };
  for (let x = 0; x < W; x++) run(H, (y) => g[y * W + x], (y, d) => { g[y * W + x] = d; });
  for (let y = 0; y < H; y++) run(W, (x) => g[y * W + x], (x, d) => { g[y * W + x] = d; });
  return g.map(Math.sqrt);
}

export function survey(L: Land): Survey {
  const { W, H, seed, sea, h } = L, cs = KM_W / W, n = W * H, hM = new Float32Array(n), dep = new Uint8Array(n);
  const off = reach(sea.map((s) => (s ? 0 : 1)), W, H), nz = new Noise(seed + 77);
  for (let i = 0; i < n; i++) {
    if (!sea[i]) { hM[i] = (clamp(Math.round(h[i] * 2) + 1, 1, 32000) - 1) / 2; continue; }
    const x = (i % W) * cs, y = ((i / W) | 0) * cs, d = off[i] * cs; hM[i] = -1; // a little uneven, so the sea does not fall away in even bands
    dep[i] = clamp(Math.round(Math.max(d * (1 + 0.55 * nz.n(x / 95, y / 95)) + 9 * nz.n((x + 300) / 34, y / 34) * Math.min(1, d / 14), 0.5) * 2), 1, 255);
  }
  return { seed, W, H, hM, bio: L.B, dep, towns: L.towns.map(({ x, y }) => ({ x, y })), res: L.res, rivers: rivers(L), ...network(L) };
}
