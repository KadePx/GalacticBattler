// Everything about one round that can be worked out ahead: which balls there are, where the view travels, when each one lands.
import { type M4, type Seen, type Spot, START, go, mul, onward, round, see, touching, turn } from './pack';

/** How fine to go: the largest bend (one over radius) shown in the level layer, inside the globe and on its skin; and how many
    neighbours are kept per ball. */
export interface Fine { flat: number; deep: number; skin: number; near: number }
export const BEAT = 0.6, BAR = BEAT * 4;

/** The acts, in seconds. */
export const ACT = (() => {
  const open = 0.5, empty = 3, fill = 3.6, full = fill + 12.5 * BAR, flow = full + 0.75 * BAR, still = flow + 9.5 * BAR, dome = still + 0.25 * BAR, whole = dome + 6.5 * BAR, lift = whole + 0.5 * BAR, turnA = lift + 1.25 * BAR, turnB = turnA + 11 * BAR, one = turnB + 0.25 * BAR, single = one + 4 * BAR, end = single + 1.5 * BAR;
  return { open, empty, fill, full, flow, still, dome, whole, lift, turnA, turnB, one, single, end };
})();

/** One golden step: the pattern in the bowl comes back to itself. */
export const STEP = 2 * Math.log((1 + Math.sqrt(5)) / 2);
/** One step of the globe: two giants part, and two others come through between them at right angles. */
export const PART = 1.3169578969248166;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** 0 to 1 with a soft start and a soft stop, straight in between: `a` and `b` are the parts spent speeding up and slowing down. */
export function glide(x: number, a = 0.18, b = 0.22) {
  x = clamp(x); const v = 1 / (1 - a / 2 - b / 2), S = (y: number) => y * y * y - (y * y * y * y) / 2; // (the area under a smooth step)
  return x < a ? v * a * S(x / a) : x < 1 - b ? v * (a / 2 + x - a) : 1 - v * b * S((1 - x) / b);
}

/** The way: straight stretches through hyperbolic space, each some number of equal steps in one direction. */
export interface Leg { u: [number, number, number]; step: number; n: number; twist: number }
export interface Place { leg: number; d: number }
const along = (l: Leg, d: number): M4 => { const g = go(...l.u, l.step * d); return l.twist ? mul(turn(...l.u, l.twist * d), g) : g; };
/** The motion that takes the view from one place on the way to another. */
export function motion(legs: Leg[], from: Place, to: Place): M4 {
  if (from.leg === to.leg) return along(legs[from.leg], to.d - from.d);
  const up = from.leg < to.leg; let m = along(legs[from.leg], (up ? legs[from.leg].n : 0) - from.d);
  for (let k = from.leg + (up ? 1 : -1); k !== to.leg; k += up ? 1 : -1) m = mul(along(legs[k], up ? legs[k].n : -legs[k].n), m);
  return mul(along(legs[to.leg], up ? to.d : to.d - legs[to.leg].n), m);
}

export interface Plan {
  index: number; n: number; flat: number;    // number of balls in all, and in the first half of the round (these come first)
  w: Float64Array; s: Float32Array;          // each ball as seen from its home
  home: Uint8Array; homes: Place[]; legs: Leg[];
  kind: Uint8Array; seed: Float32Array;
  land: Float32Array;                        // when it lands (−1: it was always there; 1e9: never, it only comes up out of the dust)
  part: Uint8Array;                          // 0 level layer, 1 under it, 2 above it
  near: Uint16Array; nearN: number;          // the biggest balls that touch it
  order: Uint32Array;                        // the balls that land, in order
  last: number;                              // the ball that fills everything in the end
}

/** Which of the ten materials of a round ball i is made of: two for each kind, the second one rarer. */
export const made = (p: Plan, i: number) => p.kind[i] * 2 + ((p.seed[i] * 977) % 1 < 0.36 ? 1 : 0);

const hash = (b: number[], k: number) => { let h = 2166136261 ^ k; for (const v of b) { h = Math.imul(h ^ (v & 0xffff), 16777619); h = Math.imul(h ^ (v >> 16), 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const UNDER = 20;

/** `whole` = false: only what the first minute needs, which is quick. The balls keep their numbers when the rest is added. */
export function plan(index: number, fine: Fine, whole: boolean): Plan {
  const legs: Leg[] = [{ u: [1 / Math.sqrt(5), 0, 2 / Math.sqrt(5)], step: STEP, n: 9, twist: 0 }], homes: Place[] = [], spots: Spot[] = [];
  let at = START(); for (let k = 0; k <= legs[0].n; k++) { homes.push({ leg: 0, d: k }); spots.push(at); if (k < legs[0].n) at = onward(at, along(legs[0], 1), true); }
  // the pair of giants the bowl ends with lies along some level line; the globe opens at right angles to it
  const giants = (s: Spot) => see(s, 2.2).filter((x) => x.b[4] === 1).map((x) => ({ ...x, p: round(x.w, 1) })), g = giants(at)[0].p, gl = Math.hypot(g[0], g[2]), up = Math.PI / 6;
  legs.push({ u: [(-g[2] / gl) * Math.cos(up), Math.sin(up), (g[0] / gl) * Math.cos(up)], step: PART, n: 5, twist: 0 });
  const mid = homes.length; for (let k = 0; k <= legs[1].n * 2; k++) { homes.push({ leg: 1, d: k / 2 }); spots.push(at); if (k < legs[1].n * 2) at = onward(at, along(legs[1], 0.5)); }
  // and last of all, straight towards the point where one giant touches the bowl: it swells until it is all there is
  const end = giants(at).sort((p, q) => q.p[0] - p.p[0])[0], el = Math.hypot(end.p[0], end.p[1], end.p[2]);
  legs.push({ u: [end.p[0] / el, end.p[1] / el, end.p[2] / el], step: 1, n: 6.5, twist: 0 });
  for (const d of [1, 2, 3, 4]) { homes.push({ leg: 2, d }); spots.push(onward(at, along(legs[2], d))); }

  const id = new Map<string, number>(), B: Seen[] = [], home: number[] = [], part: number[] = [], add = (l: Seen[], h: number) => { for (const x of l) { const k = x.b.join(); if (id.has(k)) continue; id.set(k, B.length); B.push(x); home.push(h); part.push(x.b[1] === 0 ? 0 : x.b[1] < 0 ? 1 : 2); } };
  const views: Seen[][] = [], num = (x: Seen) => id.get(x.b.join())!;
  for (let k = 0; k < mid; k++) { const v = [...see(spots[k], fine.flat + 1e-6, true), ...see(spots[k], UNDER + 1e-6).filter((x) => x.b[1] < 0)]; add(v, k); views.push(v); }
  const flat = B.length;
  if (whole) for (let k = mid; k < homes.length; k++) { const v = see(spots[k], fine.skin + 1e-6).filter((x) => x.b[4] === 1 || x.bend <= fine.deep); add(v, k); views.push(v); }

  const n = B.length, w = new Float64Array(n * 4), s = new Float32Array(n), seed = new Float32Array(n), land = new Float32Array(n).fill(1e9);
  B.forEach((x, i) => { w.set(x.w, i * 4); s[i] = x.b[4]; seed[i] = hash(x.b, 7 + index); });

  // ---- when they land. First the ones that lie under the rest: always the biggest that has nothing left to wait for
  const low = views[0].filter((x) => x.b[1] < 0).map((x) => ({ i: num(x), p: round(x.w, x.b[4]), wait: 0, then: [] as number[] }));
  low.forEach((a, i) => low.forEach((b, j) => { if (i !== j && a.p[1] < b.p[1] && Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < a.p[3] + b.p[3] - 1e-9) { a.then.push(j); b.wait++; } }));
  const free = low.map((_, i) => i).filter((i) => !low[i].wait), first: number[] = [];
  while (free.length) { free.sort((a, b) => low[b].p[3] - low[a].p[3] || low[a].p[0] - low[b].p[0]); const a = free.shift()!; first.push(low[a].i); for (const j of low[a].then) if (!--low[j].wait) free.push(j); }
  const tLow = 6 * BEAT; first.forEach((i, k) => { land[i] = ACT.fill + (k < 2 ? k * BEAT : 2 * BEAT + (tLow - 2.5 * BEAT) * Math.log(1 + ((k - 2) / (first.length - 2)) * 14) / Math.log(15)); });
  // then the level layer. Each halving of size gets about the same time, so the pace doubles and doubles again
  const level = views[0].filter((x) => x.b[1] === 0).map((x) => ({ i: num(x), e: Math.round(x.bend), p: round(x.w, x.b[4]) }));
  level.sort((p, q) => p.e - q.e || Math.atan2(p.p[2], p.p[0]) - Math.atan2(q.p[2], q.p[0]));
  const t0 = ACT.fill + tLow, big = 8, tail = level.length - big, t1 = t0 + 6 * BEAT, len = ACT.full - t1;
  level.forEach((x, k) => { land[x.i] = k < 2 ? t0 + k * BEAT : k < big ? t0 + 2 * BEAT + ((k - 2) * BEAT) / 2 : t1 + (len * Math.log(1 + ((k - big) / tail) * 60)) / Math.log(61); });
  if (whole) { // the upper half, from the bottom up: like this nothing is ever in the way
    const v = views[mid], over: { i: number; y: number }[] = []; for (const x of v) { const i = num(x); if (part[i] === 2) over.push({ i, y: x.w[1] / (x.w[3] + x.b[4]) }); else if (land[i] > 1e8) land[i] = -1; }
    over.sort((p, q) => p.y - q.y); const m = over.length, T = ACT.whole - ACT.dome;
    over.forEach((x, k) => { land[x.i] = ACT.dome + T * (0.4 * x.y ** 0.8 + 0.6 * (k / (m - 1)) ** 0.75); });
    for (let k = 1; k < m; k++) land[over[k].i] = Math.max(land[over[k].i], land[over[k - 1].i]);
  }
  for (let k = 1; k < mid; k++) for (const x of views[k]) { const i = num(x); if (part[i] === 1 && land[i] > 1e8) land[i] = -1; }
  const order = Uint32Array.from({ length: n }, (_, i) => i).filter((i) => land[i] >= 0 && land[i] < 1e8).sort((p, q) => land[p] - land[q]);

  // ---- who touches whom, biggest first
  const K = fine.near, near = new Uint16Array(n * K).fill(65535);
  views.forEach((v, k) => {
    const ids = v.map(num), p = new Float64Array(v.length * 4), lists = new Map<number, number[]>(); v.forEach((x, j) => { p.set(round(x.w, x.b[4]), j * 4); if (home[ids[j]] === k) lists.set(j, []); });
    touching(p, v.length, (i, j) => { lists.get(i)?.push(j); lists.get(j)?.push(i); });
    for (const [j, l] of lists) { l.sort((x, y) => p[y * 4 + 3] - p[x * 4 + 3]); for (let q = 0; q < Math.min(K, l.length); q++) near[ids[j] * K + q] = ids[l[q]]; }
  });
  return { index, n, flat, w, s, home: Uint8Array.from(home), homes, legs, kind: Uint8Array.from(B, (x) => x.kind), seed, land, part: Uint8Array.from(part), near, nearN: K, order, last: id.get(end.b.join()) ?? -1 };
}
