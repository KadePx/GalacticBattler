// Turns the plan of a land into what the graphics chip draws: corners, colours and lists of copies, all as plain
// arrays. Nothing of the page is used here, so a helper thread can do it.
import { bytes, linear } from '../colour';
import { CARS, type Life } from '../life';
import { BAY, clamp, F, FH, fieldAt, FW, ground, H, lerp, PART, rng, spotOn, TILE, W, wx, wz, Yc } from '../paper';
import type { Field, House, Lamp, Plan, Pt, Rail, Road, TreeKind, Woods } from '../types';
import { clouds, type Cut, MODELS, type Model, norms, puff, trees } from './kit';

/** A moment that does not come: far beyond any clock, but near enough that the small steps after it still count. */
export const NEVER = 1e5;
/** Copies of one model. The lists may be longer than n, so that more can be added. a: place and size, b: turn, height, when it comes and goes, c: wall colour and from how far off it shows, d: roof colour and a number of its own. */
export interface Copies { n: number; a: Float32Array; b: Float32Array; c: Uint8Array; d: Uint8Array }
/** The trees of one kind on one patch of land, the most important ones first. */
export interface Patch { kind: TreeKind; n: number; x: number; y: number; aP: Float32Array; aC: Uint8Array; aR: Float32Array }
export interface Meadow { position: Float32Array; normal: Int8Array; aU: Float32Array; aC: Uint8Array; aT: Float32Array; aM: Float32Array; index: Uint32Array }
export interface Linework { position: Float32Array; normal: Int8Array; aS: Float32Array; aK: Float32Array; parts: { x: number; y: number; index: Uint32Array }[] }
export interface Shapes {
  trees: Record<TreeKind, Cut[]>; puff: Cut; clouds: Cut[]; models: Record<string, Model>;
  /** Models with a wheel that turns, besides the old mills: how high its axle lies. */
  axles?: Record<string, number>;
  woods: Patch[]; houses: Record<string, Copies>; movers: Record<string, Copies>; fields: Meadow; lines: Linework;
  lamps: { position: Float32Array; aL: Float32Array; aO: Float32Array }; posts: Copies;
  /** Lighthouses, for their beams: place and size, turn and when. */
  beams: { a: Float32Array; b: Float32Array };
  cover: { position: Float32Array; index: Uint32Array };
  /** The highest level in every square of land 4 km wide, then 8, 16 and 32: as a part of the highest of all, never too low. */
  tops: { data: Uint8Array<ArrayBuffer>; width: number; height: number }[];
}

export function copies(L: Partial<House>[]): Copies {
  const n = L.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Uint8Array(n * 4), d = new Uint8Array(n * 4), r = rng(n * 13 + 1);
  L.forEach((h, i) => { const j = i * 4; a.set([wx(h.x ?? 0), h.gy ?? 0, wz(h.y ?? 0), h.s ?? 1], j); b.set([h.th ?? 0, h.sy ?? 1, h.at ?? 0, h.gone ?? NEVER], j); c.set(bytes(h.w ?? '#ffffff'), j); c[j + 3] = clamp(h.o ?? 0, 0, 1) * 250; d.set(bytes(h.r ?? '#ffffff'), j); d[j + 3] = r() * 255; });
  return { n, a, b, c, d };
}

function patches(w: Woods): Patch[] {
  const out: Patch[] = [], cols = Math.ceil(W / TILE), hue = w.colours.map(bytes), who = rng(5);
  for (const g of w.groves) {
    const by = new Map<number, number[]>(), rank = Float32Array.from(g.x, who); g.x.forEach((x, i) => { const k = Math.floor(g.y[i] / TILE) * cols + Math.floor(x / TILE), l = by.get(k); if (l) l.push(i); else by.set(k, [i]); });
    for (const [k, l] of by) {
      const n = l.length, x = k % cols, y = Math.floor(k / cols), r = rng(n + x * 91 + y * 7), aP = new Float32Array(n * 4), aC = new Uint8Array(n * 4), aR = new Float32Array(n * 4); l.sort((i, j) => rank[i] - rank[j]);
      l.forEach((t, i) => { const j = i * 4, v = 0.93 + r() * 0.14, c = hue[g.c[t]], X = g.x[t], Y = g.y[t]; aP[j] = wx(X); aP[j + 1] = Math.max(0, ground(X, Y)) - 0.02; aP[j + 2] = wz(Y); aP[j + 3] = g.s[t]; for (let e = 0; e < 3; e++) aC[j + e] = clamp(c[e] * v, 0, 255); aC[j + 3] = rank[t] * 250; aR[j] = r() * 6.283; aR[j + 1] = 0.88 + r() * 0.32; aR[j + 2] = g.from[t]; aR[j + 3] = g.gone[t]; });
      out.push({ kind: g.kind, n, x, y, aP, aC, aR });
    }
  }
  return out;
}

/** All fields as one mesh: a sheet each, with four cut sides. Every corner knows how far it is from the four edges. */
export function meadow(fields: Field[]): Meadow {
  const n = fields.length * 20, P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Float32Array(n * 4), C = new Uint8Array(n * 4), T = new Float32Array(n * 4), M = new Float32Array(n * 3), I = new Uint32Array(fields.length * 30); let v = 0, e = 0;
  for (const f of fields) {
    const q = f.q.map(([x, y]) => [wx(x), wz(y)]), y1 = f.y + f.h, y0 = f.y - 0.02, c = bytes(f.c), mx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, mz = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, cs = Math.cos(f.dir), sn = Math.sin(f.dir);
    const far = q.map(([x, z]) => q.map((a, i) => { const b = q[(i + 1) % 4], dx = b[0] - a[0], dz = b[1] - a[1]; return Math.abs(dx * (z - a[1]) - dz * (x - a[0])) / Math.hypot(dx, dz); }));
    const put = (i: number, y: number, nx: number, ny: number, nz: number) => { const k = v * 4, j = v * 3; P[j] = q[i][0]; P[j + 1] = y; P[j + 2] = q[i][1]; N[k] = Math.round(nx * 127); N[k + 1] = Math.round(ny * 127); N[k + 2] = Math.round(nz * 127); U.set(far[i], k); C.set(c, k); C[k + 3] = f.kind; T[k] = f.at; T[k + 1] = f.gone; T[k + 2] = cs; T[k + 3] = sn; M[j] = mx; M[j + 1] = f.y; M[j + 2] = mz; v++; };
    I.set([v, v + 2, v + 1, v, v + 3, v + 2], e); e += 6; for (let i = 0; i < 4; i++) put(i, y1, 0, 1, 0);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, nx = q[j][1] - q[i][1], nz = q[i][0] - q[j][0], l = Math.hypot(nx, nz) || 1; I.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], e); e += 6; put(i, y0, nx / l, 0, nz / l); put(i, y1, nx / l, 0, nz / l); put(j, y0, nx / l, 0, nz / l); put(j, y1, nx / l, 0, nz / l); }
  }
  return { position: P, normal: N, aU: U, aC: C, aT: T, aM: M, index: I };
}

/** Which way is sideways at every point of a line. */
const sides = (p: Pt[]): Pt[] => p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; });
/** What tells the arches of an aqueduct from those of a railway: how long a bay is, how wide its opening, and for two rows of them how far down the lower row begins and how far down the floor of the upper one lies. The shader knows the same numbers. */
export const VIADUCT = { bay: BAY, r: 0.5, floor: 0, next: 0, canal: false }, CANAL = { bay: 0.8, r: 0.3, floor: 1, next: 1.12, canal: true };
/** Railways and roads. A railway is a deck with skirts, a bank where it is low and arches where it is high; a road is a deck with skirts, and short bridges. An aqueduct is built like a railway, with water where the rails would lie. */
export function linework(rails: Rail[], roads: Road[], { bay: BAY, r: ARC, floor: FLOOR, next: NEXT, canal } = VIADUCT): Linework {
  const P: number[] = [], N: number[] = [], S: number[] = [], K: number[] = [], I = new Map<string, number[]>();
  /** One corner: place, normal, how it widens, the height it hangs from, then its kind, how far along, how far across or down, and when it is laid. */
  const at = (x: number, y: number, z: number, n: number[], sx: number, sz: number, top: number, kind: number, s: number, c: number, t: number) => { P.push(wx(x), y, wz(z)); N.push(n[0], n[1], n[2]); S.push(sx, sz, top); K.push(kind, s, c, t); };
  /** Closes the last four corners to a piece, kept with the others of its patch. */
  const close = () => { const o = P.length / 3 - 4, k = Math.floor((P[o * 3] + W / 2) / PART) + ' ' + Math.floor((P[o * 3 + 2] + H / 2) / PART); let l = I.get(k); if (!l) I.set(k, (l = [])); l.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }, UP = [0, 1, 0];

  for (const p of rails) {
    const n = p.length, side = sides(p), arches = new Set(p.arch), two = new Set(p.rows), hid = (s: number) => p.under?.some((w) => s > w.a && s < w.b), when = (s: number) => p.t0 + 0.42 * (s / p.total); if (p.ta) side[0] = [-p.ta[1], p.ta[0]]; if (p.tb) side[n - 1] = [-p.tb[1], p.tb[0]]; // lines that meet share one direction, so no gap opens between them
    const put = (j: number, y: number, sx: number, kind: number, c: number, top: number, nn: number[]) => at(p[j][0], y, p[j][1], nn, side[j][0] * sx, side[j][1] * sx, top, kind, p.len[j], c, when(p.len[j]));
    for (let b = 1; b < n; b++) {
      const a = b - 1, ya = p.y[a], yb = p.y[b], za = ya - (p.over[a] ? 0.02 : 0), zb = yb - (p.over[b] ? 0.02 : 0); if (hid((p.len[a] + p.len[b]) / 2)) continue;
      if (canal) { // water between two low walls
        const l = [side[b][0], 0, side[b][1]], r = [-l[0], 0, -l[2]]; for (const [u, d, v, e, kind, nn] of [[-0.64, 0.05, 0.64, 0.05, 0.1, UP], [-1, 0, -0.64, 0, 0.45, UP], [0.64, 0, 1, 0, 0.45, UP], [-0.64, 0, -0.64, 0.07, 0.45, l], [0.64, 0.07, 0.64, 0, 0.45, r]] as [number, number, number, number, number, number[]][]) { for (const [j, y] of [[a, za], [b, zb]]) { put(j, y - d, u, kind, u, y, nn); put(j, y - e, v, kind, v, y, nn); } close(); }
      } else { put(a, za, -1, 0, -1, za, UP); put(a, za, 1, 0, 1, za, UP); put(b, zb, -1, 0, -1, zb, UP); put(b, zb, 1, 0, 1, zb, UP); close(); }
      if (p.over[a] && p.over[b]) { put(a, ya, -1, 0.3, -1, ya, UP); put(a, ya, 1, 0.3, 1, ya, UP); put(b, yb, -1, 0.3, -1, yb, UP); put(b, yb, 1, 0.3, 1, yb, UP); close(); }
      for (const s of [-1, 1]) { const nn = [side[b][0] * s, 0, side[b][1] * s]; put(a, za, s, 1, 0, za, nn); put(a, za, s, 1, 1, za, nn); put(b, zb, s, 1, 0, zb, nn); put(b, zb, s, 1, 1, zb, nn); close(); }
    }
    interface Post { s: number; x: number; z: number; y: number; sx: number; sz: number }
    const spot = (s: number): Post => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (p.len[m] < s) a = m; else b = m; } const f = clamp((s - p.len[a]) / (p.len[b] - p.len[a] || 1), 0, 1), sx = lerp(side[a][0], side[b][0], f), sz = lerp(side[a][1], side[b][1], f), l = Math.hypot(sx, sz) || 1; return { s, x: lerp(p[a][0], p[b][0], f), z: lerp(p[a][1], p[b][1], f), y: lerp(p.y[a], p.y[b], f), sx: sx / l, sz: sz / l }; };
    const floor = (q: Post) => Math.min(ground(q.x, q.z), ground(q.x + q.sx * 0.27, q.z + q.sz * 0.27), ground(q.x - q.sx * 0.27, q.z - q.sz * 0.27));
    for (const e of p.caps ?? []) { // the end of a line is closed off
      const i = e ? n - 1 : 0, q = spot(e ? p.total : 0), g = e ? 1 : -1, nn = [q.sz * g, 0, -q.sx * g], f = floor(q) - 0.04, y = p.y[i]; put(i, y, -1, 1, 0, y, nn); put(i, y, 1, 1, 0, y, nn); put(i, y, -1, 1, 1, y, nn); put(i, y, 1, 1, 1, y, nn); close();
      if (q.y - f > 0.2) { put(i, y, -1, 2, 1, y, nn); put(i, y, 1, 2, 1, y, nn); put(i, f, -1, 2, 1, y, nn); put(i, f, 1, 2, 1, y, nn); close(); }
    }
    const wall = (q: Post, y: number, sx: number, c: number, nn: number[]) => at(q.x, y, q.z, nn, q.sx * sx, q.sz * sx, q.y, 2, q.s, c, when(q.s));
    for (let k = 0; k * BAY < p.total - 0.05; k++) {
      const s0 = k * BAY, s1 = Math.min(p.total, s0 + BAY), gaps = [...p.spans, ...(p.under ?? [])].filter((w) => w.b > s0 + 0.01 && w.a < s1 - 0.01), Q = Array.from({ length: 7 }, (_, i) => spot(lerp(s0, s1, i / 6))); if (Math.max(...Q.map((q) => q.y - floor(q))) < 0.09) continue;
      // each side of a wall finds its own ground, so it never comes out below a sheet's edge; a pier stands on the lowest ground anywhere under it, and what reaches into the land is hidden
      const arch = arches.has(k), low = (q: Post, s: number) => ground(q.x + q.sx * 0.29 * s, q.z + q.sz * 0.29 * s), g0 = low(Q[0], 1), even = Q.every((q) => Math.abs(low(q, 1) - g0) < 0.01 && Math.abs(low(q, -1) - g0) < 0.01), V = arch || (even && !gaps.length && !canal) ? Q : Array.from({ length: 13 }, (_, i) => spot(lerp(s0, s1, i / 12))), M = V.length - 1, pier = (s: number) => Math.min(...[-0.11, 0, 0.11].map((d) => { const q = spot(clamp(s + d, 0, p.total)); return Math.min(low(q, -0.75), low(q, 0), low(q, 0.75)); })); // a corner may hang over an edge
      const feet = [-1, 1].map((s) => (arch ? [pier(s0), pier(s1)] : V.slice(1).map((b, i) => Math.min(low(V[i], s), low(b, s)))).map((v) => v - 0.04)), foot = (i: number, s: number) => { const f = feet[(s + 1) / 2]; return !arch ? f[i - 1] : i === 1 ? f[0] : i === M ? f[1] : Math.min(f[0], f[1]); };
      for (let i = 1; i <= M; i++) for (const s of [-1, 1]) { const a = V[i - 1], b = V[i], f = !arch ? 1 : two.has(k) ? 0.25 : 0, m = (a.s + b.s) / 2; if (gaps.some((w) => m > w.a && m < w.b)) continue; const y = foot(i, s), na = [a.sx * s, 0, a.sz * s], nb = [b.sx * s, 0, b.sz * s]; wall(a, a.y, s, f, na); wall(a, y, s, f, na); wall(b, b.y, s, f, nb); wall(b, y, s, f, nb); close(); }
      if (!arch) continue;
      for (const [crown, floors] of two.has(k) ? [[0.19, FLOOR], [NEXT + 0.05, 0]] : [[0.19, 0]]) {
      const C = Array.from({ length: 11 }, (_, i) => { const a = Math.PI * (i / 10), x = -Math.cos(a) * ARC; return { q: spot(s0 + BAY / 2 + x), h: crown + ARC - Math.sin(a) * ARC, x }; }), vault = (c: (typeof C)[0]) => [c.q.sz * c.x * 1.6, -0.6, -c.q.sx * c.x * 1.6];
      for (let i = 1; i < 11; i++) { const a = C[i - 1], b = C[i], na = vault(a), nb = vault(b); wall(a.q, a.q.y, -1, 2 + a.h, na); wall(a.q, a.q.y, 1, 2 + a.h, na); wall(b.q, b.q.y, -1, 2 + b.h, nb); wall(b.q, b.q.y, 1, 2 + b.h, nb); close(); }
      for (const e of [0, 10]) { const { q, h } = C[e], g = e ? -1 : 1, nn = [-q.sz * g, 0, q.sx * g], i = e ? M : 1; wall(q, q.y, -1, 2 + h, nn); wall(q, q.y, 1, 2 + h, nn); if (floors) { wall(q, q.y, -1, 2 + floors, nn); wall(q, q.y, 1, 2 + floors, nn); } else { wall(q, foot(i, -1), -1, 1, nn); wall(q, foot(i, 1), 1, 1, nn); } close(); }
      if (floors) { for (const { q } of [C[0], C[10]]) { wall(q, q.y, -1, 2 + floors, UP); wall(q, q.y, 1, 2 + floors, UP); } close(); }
      }
    }
  }
  for (const p of rails) { const spans = p.under?.length ? [...p.spans, ...p.under.map((w) => ({ ...w, iron: false }))].sort((a, b) => a.a - b.a) : p.spans; spans.forEach((w, k) => { // over a river: the banks end in a wall, and a bowed iron girder stands on each side
    const n = p.length, side = sides(p), spot = (s: number) => { const q = spotOn(p, s); return { ...q, sx: -q.ty, sz: q.tx }; }, t = (s: number) => p.t0 + 0.42 * (s / p.total);
    for (const [s, g, end] of [[w.a, 1, spans[k - 1]?.b !== w.a], [w.b, -1, spans[k + 1]?.a !== w.b]] as [number, number, boolean][]) { const q = spot(s), f = ground(q.x, q.y); if (!end || q.h - f < 0.09) continue; const nn = [q.tx * g, 0, q.ty * g]; for (const y of [q.h, f - 0.25]) for (const e of [-1, 1]) at(q.x, y, q.y, nn, q.sx * e, q.sz * e, q.h, 2, s, 1, t(s)); close(); }
    if (!w.iron) return; const half = (w.b - w.a) / 2, mid = w.a + half, m = Math.max(6, Math.ceil(half * 12)), rise = (s: number) => 0.09 + Math.min(0.36, half * 0.3) * (1 - ((s - mid) / half) ** 2);
    for (const e of [-1, 1]) for (let i = 1; i <= m; i++) { for (const s of [lerp(w.a, w.b, (i - 1) / m), lerp(w.a, w.b, i / m)]) { const q = spot(s), h = rise(s); for (const y of [-0.06, h]) at(q.x, q.h + y, q.y, [q.sx * e, 0, q.sz * e], q.sx * e * 1.13, q.sz * e * 1.13, h, -1, s - mid, y, t(s)); } close(); }
  }); }
  roads.forEach((p, m) => {
    const n = p.length, when = (s: number) => (p.roll ? s / p.total : p.late || -(m % 5) * 0.3), side = sides(p), edge = [-1, 1].map((s) => p.map(([x, y], i) => Math.max(0, ground(x + side[i][0] * 0.19 * s, y + side[i][1] * 0.19 * s))));
    const put = (j: number, y: number, sx: number, kind: number, c: number, nn: number[], w?: Road['bridges'][0]) => at(p[j][0], y, p[j][1], nn, side[j][0] * sx, side[j][1] * sx, w ? w.h : p.gone[j], kind, w ? p.len[j] - w.s : p.len[j], c, when(p.len[j]));
    for (let b = 1; b < n; b++) {
      const a = b - 1, ya = p.y[a], yb = p.y[b]; put(a, ya, -1, 3, -1, UP); put(a, ya, 1, 3, 1, UP); put(b, yb, -1, 3, -1, UP); put(b, yb, 1, 3, 1, UP); close();
      const w = p.bridges.find((q) => Math.abs(p.len[a] - q.s) < q.half && Math.abs(p.len[b] - q.s) < q.half);
      for (const s of [-1, 1]) { const nn = [side[b][0] * s, 0, side[b][1] * s], e = edge[s < 0 ? 0 : 1], f = Math.min(e[a], e[b]) - 0.04; if (w) { const c = w.half - 0.24; put(a, ya + 0.09, s, 5, c, nn, w); put(a, w.h - 0.3, s, 5, c, nn, w); put(b, yb + 0.09, s, 5, c, nn, w); put(b, w.h - 0.3, s, 5, c, nn, w); } else { put(a, ya, s, 4, 0, nn); put(a, Math.min(f, ya - 0.02), s, 4, 1, nn); put(b, yb, s, 4, 0, nn); put(b, Math.min(f, yb - 0.02), s, 4, 1, nn); } close(); }
    }
  });
  return { position: new Float32Array(P), normal: norms(N), aS: new Float32Array(S), aK: new Float32Array(K), parts: [...I].map(([k, l]) => { const [x, y] = k.split(' ').map(Number); return { x, y, index: new Uint32Array(l) }; }) };
}

const DARK = new Set(['rock', 'heap', 'pier', 'mill', 'sheep', 'stop', 'quay', 'stall', 'well', 'crossing', 'skiff']); // nobody lives here
/** Every light as a point: the lamps, and by every door of 1800 a lantern. */
function points(lamps: Lamp[], houses: House[]): Shapes['lamps'] {
  const P: number[] = [], L: number[] = [], O: number[] = [], put = (x: number, y: number, z: number, up: number, c: string, k: number, at: number, s: number) => { P.push(x, y, z); L.push(...linear(c).map((v) => v * k), up); O.push(at, s); };
  for (const l of lamps) put(wx(l.x), l.gy, wz(l.y), l.up, l.c, l.k, l.at, l.s);
  for (const h of houses) if (h.at === 0 && !DARK.has(h.m)) { const e = h.m === 'veranda' ? 0.46 : 0.38; put(wx(h.x) + Math.sin(h.th) * e, h.gy, wz(h.y) + Math.cos(h.th) * e, 0.2, '#ff9a3c', 1.3, h.gone <= 1 ? -h.gone : 0, 0.85); }
  return { position: new Float32Array(P), aL: new Float32Array(L), aO: new Float32Array(O) };
}

/** Which way the open sea lies from a lighthouse: it is dark towards the land. */
const seaward = (h: House): number => { let x = 0, y = 0; for (let k = 0; k < 24; k++) for (const d of [3, 6, 10]) { const a = (k / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sea = fieldAt(h.x + c * d, h.y + s * d) < 0 ? 1 : -1; x += c * sea; y += s * sea; } return Math.atan2(y, x); };
/** A loose cover over the land, a little higher than anything under it: where a pixel starts to look. */
function cover(): Shapes['cover'] {
  const S = 8, nx = Math.ceil(FW / S), ny = Math.ceil(FH / S), cell = new Float32Array(nx * ny).fill(-1), P: number[] = [], I: number[] = [], w = nx + 1, far = 9000; for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const c = Math.floor(y / S) * nx + Math.floor(x / S), f = F[y * FW + x]; if (f > cell[c]) cell[c] = f; }
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { let m = -1; for (let b = -2; b <= 1; b++) for (let a = -2; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < nx && y < ny) m = Math.max(m, cell[y * nx + x]); } const ex = i === 0 ? -far : i === nx ? far : 0, ey = j === 0 ? -far : j === ny ? far : 0; P.push(i * S - FW / 2 + ex, m > 0 ? Yc(Math.floor(m + 0.02) + 1) + 0.05 : 0, j * S - FH / 2 + ey); if (i < nx && j < ny) { const k = j * w + i; I.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); } }
  return { position: new Float32Array(P), index: new Uint32Array(I) };
}

function tops(): Shapes['tops'] {
  let peak = 0; for (const v of F) if (v > peak) peak = v; const S = 4, w = FW / S, h = FH / S, a = new Float32Array(w * h);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const v = F[y * FW + x]; if (v > 0) for (let j = Math.max(0, Math.floor((y - 3) / S)); j <= Math.min(h - 1, Math.floor((y + 3) / S)); j++) for (let i = Math.max(0, Math.floor((x - 3) / S)); i <= Math.min(w - 1, Math.floor((x + 3) / S)); i++) if (v > a[j * w + i]) a[j * w + i] = v; } // the smooth surface reaches a little way over from the squares around
  const out = [{ data: Uint8Array.from(a, (v) => Math.ceil((v / peak) * 255)), width: w, height: h }];
  for (let k = 0; k < 3; k++) { const b = out[k], W2 = Math.ceil(b.width / 2), H2 = Math.ceil(b.height / 2), d = new Uint8Array(W2 * H2); for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) { const i = (y >> 1) * W2 + (x >> 1); d[i] = Math.max(d[i], b.data[y * b.width + x]); } out.push({ data: d, width: W2, height: H2 }); }
  return out;
}

export function shapes(p: Plan, l: Life): Shapes {
  const by = new Map<string, House[]>(); for (const h of p.houses) { const g = by.get(h.m); if (g) g.push(h); else by.set(h.m, [h]); } const blank = (n: number): Partial<House>[] => Array.from({ length: n }, () => ({})), light = by.get('light') ?? [];
  return {
    trees: trees(), puff: puff(), clouds: clouds(), models: Object.fromEntries(Object.entries(MODELS).map(([k, f]) => [k, f().geo()])), woods: patches(p.woods), houses: Object.fromEntries([...by].map(([k, L]) => [k, copies(L)])), fields: meadow(p.fields), lines: linework(p.rails, p.roads), lamps: points(p.lamps, p.houses), cover: cover(), tops: tops(),
    posts: copies(p.lamps.filter((q) => q.post).map((q) => ({ x: q.x, y: q.y, gy: q.gy, at: q.at, o: 0.75 }))), beams: { a: new Float32Array(light.flatMap((h) => [wx(h.x), h.gy, wz(h.y), h.s])), b: new Float32Array(light.flatMap((h) => [seaward(h), h.at])) },
    movers: {
      engine: copies(blank(l.trains.length)), wagon: copies(l.trains.flatMap((t) => Array.from({ length: CARS }, () => ({ w: t.goods ? '#c9a070' : t.col, r: t.goods ? '#6d4a55' : '#f7ecd8' })))), sloop: copies(blank(l.boats.length + l.moored.length + l.ships.length)), steamer: copies(blank(l.boats.length + l.ships.length)), wake: copies(blank(l.boats.length)),
      folk: copies(l.crowd.map((q) => ({ w: q.w, r: q.r }))), cart: copies(l.teams.map((q) => ({ w: q.w, r: q.r }))), balloon: copies(l.balloons.map((q) => ({ w: q.w }))), bird: copies(blank(l.towns.length * 5)),
    },
  };
}
