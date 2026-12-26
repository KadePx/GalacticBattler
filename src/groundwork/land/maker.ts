// A believable made-up land from a number: plates push up mountains, rivers carve them down, wind and
// rain set the climate, and minerals go where that geology would really put them.
// World space is 1024 x 768 "km"; every field is resolution independent. Nothing here knows about the
// browser or about files, and the same number gives the same land (checked by npm run gw:land).

export type F32 = Float32Array;
export type U8 = Uint8Array;
/** What the plates pushed up, on one grid. */
interface Geo { W: number; H: number; base: F32; belt: F32; old: F32; arc: F32; hills: F32; K: F32 }
interface Plate { x: number; y: number; vx: number; vy: number; c: number }
/** Mountains and valleys. h is metres above the sea, sea marks the water around the land. */
export interface Rock { seed: number; W: number; H: number; h: F32; sea: U8; G: Geo; nA: Noise; nB: Noise; nC: Noise; nD: Noise }
/** T is the mean of the year in degrees, rain in millimetres, flow the water that passes a cell, rec the cell it runs to, ord all land cells from the sea upward. */
export interface Weather extends Rock { T: F32; rain: F32; flow: F32; lake: U8; rec: Int32Array; ord: Int32Array }
export interface Living extends Weather { B: U8 }
export type Mineral = 'coal' | 'iron' | 'copper' | 'limestone' | 'oil' | 'nitrates' | 'bauxite' | 'uranium' | 'geothermal' | 'fish';
/** One field someone can dig, drill or fish. r is how rich it is, 0.2 to 1.6. */
export interface Deposit { k: Mineral; x: number; y: number; r: number }
export interface Place { x: number; y: number }
export interface Land extends Living { res: Deposit[]; dSea: F32; towns: (Place & { s: number })[] }
/** What finding a way needs to know about the ground. */
export type Ground = Pick<Living, 'W' | 'H' | 'h' | 'sea' | 'lake' | 'flow' | 'B'>;

export const KM_W = 1024, KM_H = 768;
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const sstep = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Noise {
  private p: U8; private gx: F32; private gy: F32;
  constructor(seed: number) {
    const r = rng(seed), p = new Uint8Array(256).map((_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    this.p = new Uint8Array(512); for (let i = 0; i < 512; i++) this.p[i] = p[i & 255];
    this.gx = new Float32Array(256); this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; this.gx[i] = Math.cos(a) * 1.5; this.gy[i] = Math.sin(a) * 1.5; }
  }
  n(x: number, y: number): number {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, p = this.p, xi = X & 255, yi = Y & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = p[p[xi] + yi], b = p[p[xi + 1] + yi], c = p[p[xi] + yi + 1], d = p[p[xi + 1] + yi + 1], gx = this.gx, gy = this.gy;
    const n0 = gx[a] * fx + gy[a] * fy, n1 = gx[b] * (fx - 1) + gy[b] * fy, n2 = gx[c] * fx + gy[c] * (fy - 1), n3 = gx[d] * (fx - 1) + gy[d] * (fy - 1);
    return mix(mix(n0, n1, u), mix(n2, n3, u), v);
  }
  fbm(x: number, y: number, o: number, g = 0.5): number { let s = 0, a = 1, f = 1, m = 0; for (let i = 0; i < o; i++) { s += a * this.n(x * f + i * 17.3, y * f - i * 9.1); m += a; a *= g; f *= 2.03; } return s / m; }
  ridge(x: number, y: number, o: number): number { let s = 0, a = 1, f = 1, m = 0; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(this.n(x * f + i * 11.7, y * f + i * 5.3)) * 2); m += a; a *= 0.5; f *= 2.05; } return s / m; }
}

/** Resize a field (bilinear). */
export function resize(src: F32, w: number, h: number, W: number, H: number): F32 {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = clamp(((y + 0.5) * h) / H - 0.5, 0, h - 1), y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), ty = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = clamp(((x + 0.5) * w) / W - 0.5, 0, w - 1), x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), tx = sx - x0;
      out[y * W + x] = mix(mix(src[y0 * w + x0], src[y0 * w + x1], tx), mix(src[y1 * w + x0], src[y1 * w + x1], tx), ty);
    }
  }
  return out;
}
/** Box blur, repeated (close to a gaussian). */
export function blur(src: F32, W: number, H: number, r: number, times = 2): F32 {
  const a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let t = 0; t < times; t++) {
    for (let y = 0; y < H; y++) { let s = 0; const o = y * W; for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, W - 1)]; for (let x = 0; x < W; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(W - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[clamp(y, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { a[y * W + x] = s / (2 * r + 1); s += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x]; } }
  }
  return a;
}
/** Distance (km) from every cell to the nearest cell where on[i] is true. Two-pass chamfer. */
export function distTo(on: U8, W: number, H: number): F32 {
  const cs = KM_W / W, d = new Float32Array(W * H).fill(1e6), D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) if (on[i]) d[i] = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = d[i]; if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - W] + 1); if (x) v = Math.min(v, d[i - W - 1] + D); if (x < W - 1) v = Math.min(v, d[i - W + 1] + D); } d[i] = v; }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = d[i]; if (x < W - 1) v = Math.min(v, d[i + 1] + 1); if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + D); if (x) v = Math.min(v, d[i + W - 1] + D); } d[i] = v; }
  for (let i = 0; i < d.length; i++) d[i] *= cs;
  return d;
}

class Heap { // smallest key first, over cell indices
  k: F32; v: Int32Array; n: number;
  constructor(n: number) { this.k = new Float32Array(n + 1); this.v = new Int32Array(n + 1); this.n = 0; }
  push(key: number, val: number): void { const k = this.k, v = this.v; let i = ++this.n; while (i > 1) { const p = i >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop(): number { const k = this.k, v = this.v, top = v[1], key = k[this.n], val = v[this.n--], n = this.n; let i = 1; for (;;) { let c = i << 1; if (c > n) break; if (c < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = val; return top; }
}
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1], DL = DX.map((x, i) => Math.hypot(x, DY[i]));

interface Scratch { heap: Heap; fill: F32; rec: Int32Array; len: F32; ord: Int32Array; seen: U8 }
/** Water finds its way out: for every land cell the neighbour it drains to, and an order from the sea upward. Returns how many land cells there are. */
export function drainage(h: F32, sea: U8, W: number, H: number, st: Scratch): number {
  const n = W * H, heap = st.heap, fill = st.fill, rec = st.rec, len = st.len, ord = st.ord, seen = st.seen; heap.n = 0; seen.fill(0); let m = 0;
  for (let i = 0; i < n; i++) if (sea[i]) { seen[i] = 1; fill[i] = -1; rec[i] = i; const x = i % W, y = (i / W) | 0; let edge = false; for (let k = 0; k < 8; k += 2) { const X = x + DX[k], Y = y + DY[k]; if (X >= 0 && Y >= 0 && X < W && Y < H && !sea[Y * W + X]) edge = true; } if (edge) heap.push(-1, i); }
  while (heap.n) {
    const i = heap.pop(), x = i % W, y = (i / W) | 0;
    if (!sea[i]) {
      ord[m++] = i; let best = -1, bs = 0; // steepest way down over the filled surface, else back the way the flood came
      for (let k = 0; k < 8; k++) { const X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (seen[j] !== 2 && !sea[j]) continue; const f = sea[j] ? 0 : fill[j]; if (f < fill[i]) { const s = (fill[i] - Math.max(0, sea[j] ? 0 : h[j])) / DL[k]; if (s > bs) { bs = s; best = k; } } }
      if (best >= 0) { rec[i] = (y + DY[best]) * W + x + DX[best]; len[i] = DL[best]; }
    }
    seen[i] = 2;
    for (let k = 0; k < 8; k++) { const X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (seen[j]) continue; seen[j] = 1; fill[j] = Math.max(h[j], fill[i] + 1e-3); rec[j] = i; len[j] = DL[k]; heap.push(fill[j], j); }
  }
  return m;
}
const scratch = (n: number): Scratch => ({ heap: new Heap(n), fill: new Float32Array(n), rec: new Int32Array(n), len: new Float32Array(n), ord: new Int32Array(n), seen: new Uint8Array(n) });

/** Rivers cut the rising land (stream power law, solved from the sea upward so big steps stay stable). */
function erode(h: F32, U: F32, K: F32, sea: U8, W: number, H: number, iters: number, diff: number): void {
  const n = W * H, cs = KM_W / W, st = scratch(n), A = new Float32Array(n), M = 0.45;
  for (let it = 0; it < iters; it++) {
    const m = drainage(h, sea, W, H, st), { rec, ord, len } = st;
    A.fill(cs * cs); for (let q = m - 1; q >= 0; q--) { const i = ord[q]; if (rec[i] !== i) A[rec[i]] += A[i]; }
    for (let q = 0; q < m; q++) { const i = ord[q], r = rec[i], hr = sea[r] ? 0 : h[r], F = (K[i] * Math.pow(A[i], M)) / (len[i] * cs); h[i] = Math.max(0.5, (h[i] + U[i] + F * hr) / (1 + F)); }
    if (diff) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!sea[i]) h[i] += (diff / (cs * cs)) * ((sea[i - 1] ? 0 : h[i - 1]) + (sea[i + 1] ? 0 : h[i + 1]) + (sea[i - W] ? 0 : h[i - W]) + (sea[i + W] ? 0 : h[i + W]) - 4 * h[i]); }
  }
}

/** The grids a land is worked out on, coarse to fine, and how many steps of wear each gets. */
export const FULL: [number, number][] = [[256, 110], [512, 36], [1024, 10]];
export function makeLand(seed: number, levels = FULL): Rock {
  const R = rng(seed), nA = new Noise(seed * 7 + 1), nB = new Noise(seed * 7 + 2), nC = new Noise(seed * 7 + 3), nD = new Noise(seed * 7 + 4);
  // ---- plates ----
  const P: Plate[] = [], np = 11;
  for (let t = 0; P.length < np && t < 4000; t++) { const x = R() * 1.2 - 0.1, y = R() * 1.2 - 0.1; if (P.every((p) => Math.hypot((p.x - x * KM_W), (p.y - y * KM_H)) > 210 - t * 0.02)) { const a = R() * Math.PI * 2, s = 0.35 + R() * 0.65; const cen = 1 - Math.hypot((x - 0.5) * 1.7, (y - 0.5) * 1.6); P.push({ x: x * KM_W, y: y * KM_H, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: cen + (R() - 0.5) * 0.55 > 0.22 ? 1 : 0 }); } }
  // one old, worn-down range crosses the land where plates met long ago
  const oa = R() * Math.PI, ox = KM_W * (0.35 + R() * 0.3), oy = KM_H * (0.35 + R() * 0.3), onx = Math.cos(oa), ony = Math.sin(oa);

  const geo = (W: number): Geo => { // tectonic fields at one resolution
    const H = (W * 3) / 4, n = W * H, cs = KM_W / W, base = new Float32Array(n), belt = new Float32Array(n), old = new Float32Array(n), arc = new Float32Array(n), hills = new Float32Array(n), K = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, kx = (x + 0.5) * cs, ky = (y + 0.5) * cs;
      const wx = kx + nA.fbm(kx / 260, ky / 260, 4) * 95, wy = ky + nB.fbm(kx / 260, ky / 260, 4) * 95;
      let a = -1, b = -1, da = 1e9, db = 1e9, sw = 0, sc = 0;
      for (let p = 0; p < P.length; p++) { const d = Math.hypot(P[p].x - wx, P[p].y - wy); if (d < da) { db = da; b = a; da = d; a = p; } else if (d < db) { db = d; b = p; } const w = Math.exp(-(d * d) / (2 * 105 * 105)); sw += w; sc += w * P[p].c; }
      const pa = P[a], pb = P[b], L = Math.hypot(pb.x - pa.x, pb.y - pa.y), nx = (pb.x - pa.x) / L, ny = (pb.y - pa.y) / L, bd = (db * db - da * da) / (2 * L);
      const conv = (pa.vx - pb.vx) * nx + (pa.vy - pb.vy) * ny; // >0: closing
      const both = pa.c && pb.c, wid = both ? 62 : 40, off = pa.c && !pb.c ? 34 : 0, g = Math.exp(-(((bd - off) / wid) ** 2));
      const rough = 0.55 + 0.45 * nC.ridge(kx / 95, ky / 95, 3);
      belt[i] = conv > 0 && (pa.c || pb.c) ? conv * g * (pa.c ? 1 : 0.35) * rough : 0;
      arc[i] = conv > 0 && !(pa.c && pb.c) ? conv * Math.exp(-(((bd - (pa.c ? 40 : 14)) / 22) ** 2)) : 0;
      const ex = Math.min(wx, KM_W - wx) / KM_W, ey = Math.min(wy, KM_H - wy) / KM_H, edge = sstep(-0.02, 0.2, ex) * sstep(-0.02, 0.2, ey), rim = sstep(0, 0.05, Math.min(kx, KM_W - kx) / KM_W) * sstep(0, 0.055, Math.min(ky, KM_H - ky) / KM_H), rift = conv < 0 ? -conv * Math.exp(-((bd / 42) ** 2)) : 0;
      base[i] = (sc / sw - 0.42) * 0.62 + nD.fbm(kx / 290, ky / 290, 7, 0.56) * 1.35 - rift * 0.5 + belt[i] * 0.42 + arc[i] * (0.18 + 0.5 * Math.max(0, nB.n(kx / 38, ky / 38))) - (1 - edge) * 0.85 - (1 - rim) * 2.2;
      const od = (kx - ox) * onx + (ky - oy) * ony + nC.fbm(kx / 170, ky / 170, 3) * 95; old[i] = Math.exp(-((od / 44) ** 2)) * (0.45 + 0.55 * nA.ridge(kx / 70 + 9, ky / 70, 3));
      hills[i] = Math.max(0, nB.fbm(kx / 120 + 40, ky / 120, 4) - 0.06);
      K[i] = Math.exp(nC.fbm(kx / 75 + 80, ky / 75, 3) * 1.1);
    }
    return { W, H, base, belt, old, arc, hills, K };
  };

  let h: F32 | null = null, W = 0, H = 0, G!: Geo, sea!: U8, level = 0;
  for (let l = 0; l < levels.length; l++) {
    const [w, iters] = levels[l]; G = geo(w); const n = w * G.H, pw = W, ph = H; W = w; H = G.H;
    if (l === 0) { const s = Float32Array.from(G.base).sort(); level = s[Math.floor(n * (1 - 0.43))]; }
    sea = new Uint8Array(n); const U = new Float32Array(n), cs = KM_W / W, Kk = new Float32Array(n);
    for (let i = 0; i < n; i++) sea[i] = G.base[i] <= level ? 1 : 0;
    // only water that reaches the edge of the map is sea; low pockets inland are land that will drain
    { const q = [0], v = new Uint8Array(n); v[0] = 1; while (q.length) { const i = q.pop()!, x = i % W, y = (i / W) | 0; for (let k = 0; k < 8; k += 2) { const X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (!v[j] && sea[j]) { v[j] = 1; q.push(j); } } } for (let i = 0; i < n; i++) if (sea[i] && !v[i]) sea[i] = 0; }
    const small = l === 0 ? 1 : cs / (KM_W / levels[0][0]); // finer grids take shorter time steps
    for (let i = 0; i < n; i++) { const inland = clamp((G.base[i] - level) * 3.2, 0, 1); U[i] = small * (1.0 + inland * 2.2 + G.hills[i] * 34 * inland + G.belt[i] * 78 * (0.35 + 0.65 * inland) + G.old[i] * 17 * inland + G.arc[i] * 26); Kk[i] = small * 0.235 * G.K[i]; }
    if (!h) { h = new Float32Array(n); for (let i = 0; i < n; i++) h[i] = sea[i] ? 0 : 6 + (G.base[i] - level) * 260 + Math.max(0, nA.n(i % W / 9, ((i / W) | 0) / 9)) * 25; }
    else { h = resize(h, pw, ph, W, H); for (let i = 0; i < n; i++) if (!sea[i]) { const kx = (i % W) * cs, ky = ((i / W) | 0) * cs; h[i] = Math.max(0.5, h[i] * (1 + 0.16 * nD.fbm(kx / 7, ky / 7, 3)) + 3 * nB.n(kx / 5, ky / 5)); } }
    erode(h, U, Kk, sea, W, H, iters, 0.35);
  }
  return { seed, W, H, h: h!, sea, G, nA, nB, nC, nD };
}

/** Temperature, wind-carried rain, river flow, lakes and biomes. */
export function climate(L: Rock): Weather {
  const { W, H, h, sea, nA, nC } = L, n = W * H, w = 256, H2 = 192, c = resize(blur(h, W, H, Math.max(1, W >> 7), 2), W, H, w, H2), s = resize(Float32Array.from(sea), W, H, w, H2);
  const lat = (y: number) => 69 - ((y + 0.5) / H2) * 67, qW = new Float32Array(w * H2), qE = new Float32Array(w * H2), T0 = (la: number) => 27.5 - 0.0072 * la * la;
  for (const dir of [1, -1]) { // moist air crosses the land and rains out where it is pushed uphill
    let q = new Float32Array(H2); const out = dir > 0 ? qW : qE; for (let y = 0; y < H2; y++) q[y] = 0.8;
    for (let k = 0; k < w; k++) {
      const x = dir > 0 ? k : w - 1 - k, xp = clamp(x - dir, 0, w - 1), nq = new Float32Array(H2);
      for (let y = 0; y < H2; y++) {
        const i = y * w + x, sf = s[i], T = T0(lat(y)), cap = clamp(0.42 + T * 0.022, 0.3, 1.05), rise = Math.max(0, c[i] - c[y * w + xp]);
        let v = q[y] * 0.6 + (q[Math.max(0, y - 1)] + q[Math.min(H2 - 1, y + 1)]) * 0.2; v += (cap - v) * 0.075 * sf;
        const rain = Math.min(v * 0.75, v * (0.0112 + rise * 0.00105 + 0.005 * sstep(400, 1800, c[i]))); out[i] = rain * (1 - sf * 0.4); nq[y] = v - rain * (1 - 0.56 * (1 - sf));
      }
      q = nq;
    }
  }
  const P = new Float32Array(w * H2), T = new Float32Array(n), rain = new Float32Array(n);
  for (let y = 0; y < H2; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, la = lat(y) + nA.fbm(x / 60, y / 60, 2) * 5, west = sstep(27, 38, la) * (1 - 0.35 * sstep(58, 66, la)), dry = 1 - 0.6 * Math.exp(-(((la - 25) / 6) ** 2)), wet = 1 + 1.15 * Math.exp(-(((la - 6) / 8) ** 2));
    P[i] = (qW[i] * west + qE[i] * (1 - west)) * 118000 * dry * wet * (0.86 + 0.5 * nC.fbm(x / 30 + 5, y / 30, 3)) * (0.5 + 0.5 * clamp(T0(la) / 14 + 0.35, 0.25, 1)) + 25;
  }
  const Pr = resize(blur(P, w, H2, 1, 2), w, H2, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, la = 69 - ((y + 0.5) / H) * 67 + nA.fbm(x / W * 5, y / W * 5, 2) * 4; T[i] = T0(la) - Math.max(0, h[i]) * 0.0061; rain[i] = Pr[i]; }
  // glaciers once scooped the cold flat country into lakes
  const st = scratch(n), lake = new Uint8Array(n), flow = new Float32Array(n), cs = KM_W / W;
  for (let i = 0; i < n; i++) if (!sea[i]) { const kx = (i % W) * cs, ky = ((i / W) | 0) * cs, cold = 1 - sstep(1.5, 6.5, T[i]), flat = 1 - sstep(350, 900, h[i]); if (cold > 0 && flat > 0) h[i] = Math.max(1, h[i] - Math.max(0, L.nD.fbm(kx / 15, ky / 15, 3) - 0.13) * 300 * cold * flat); }
  let m = drainage(h, sea, W, H, st);
  { // keep lakes above a few cells, fill the rest
    const id = new Uint8Array(n); for (let q = 0; q < m; q++) { const i = st.ord[q]; if (id[i] || st.fill[i] - h[i] < 1.2) continue; const cells = [i]; id[i] = 1; for (let a = 0; a < cells.length; a++) { const c0 = cells[a], x = c0 % W, y = (c0 / W) | 0; for (let k = 0; k < 8; k += 2) { const X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (!sea[j] && !id[j] && st.fill[j] - h[j] >= 1.2) { id[j] = 1; cells.push(j); } } } const keep = cells.length * cs * cs > 14; for (const j of cells) { if (keep) lake[j] = 1; h[j] = st.fill[j]; } }
  }
  m = drainage(h, sea, W, H, st);
  for (let i = 0; i < n; i++) flow[i] = sea[i] ? 0 : Math.max(4, rain[i] - clamp(T[i] * 27 + 170, 60, 900) * 0.62) * cs * cs * 0.001; // thousand m3 a year, roughly
  for (let q = m - 1; q >= 0; q--) { const i = st.ord[q]; if (st.rec[i] !== i) flow[st.rec[i]] += flow[i]; }
  return Object.assign(L, { T, rain, flow, lake, rec: st.rec.slice(), ord: st.ord.slice(0, m) });
}

/** What the numbers in B stand for. */
export const BIO = ['sea', 'ice', 'tundra', 'boreal forest', 'cold steppe', 'temperate forest', 'rainy forest', 'grassland', 'steppe', 'cold desert', 'dry shrubland', 'subtropical forest', 'savanna', 'desert', 'monsoon forest', 'rainforest', 'wetland', 'bare rock', 'lake'];
export function biomes(L: Weather): Living {
  const { W, H, h, sea, T, rain, flow, lake, nB } = L, n = W * H, B = new Uint8Array(n), cs = KM_W / W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (sea[i]) continue; if (lake[i]) { B[i] = 18; continue; }
    const j = nB.fbm(x * cs / 16, y * cs / 16, 3), t = T[i] + j * 2.2, p = rain[i] * (1 + j * 0.35);
    const sl = Math.hypot(h[Math.min(n - 1, i + 1)] - h[Math.max(0, i - 1)], h[Math.min(n - 1, i + W)] - h[Math.max(0, i - W)]) / (2 * cs);
    let b;
    if (t < -8.5) b = 1; else if (h[i] > 1500 && t < 1.5) b = t < -4.5 ? 1 : 17; else if (t < -2.2) b = 2;
    else if (t < 4.6) b = p > 270 ? 3 : 4;
    else if (t < 14.5) b = p < 175 ? 9 : p < 360 ? 8 : p < 610 ? 7 : p < 1500 ? 5 : 6;
    else if (t < 21.5) b = p < 200 ? 13 : p < 430 ? 10 : p < 640 ? 7 : 11;
    else b = p < 230 ? 13 : p < 480 ? 10 : p < 1050 ? 12 : p < 1750 ? 14 : 15;
    if (sl < 1.6 && h[i] < 60 && p > 520 && flow[i] < 60 && nB.n(x * cs / 11 + 3, y * cs / 11) > 0.12) b = 16;
    B[i] = b;
  }
  return Object.assign(L, { B });
}

/** Minerals follow the geology; each entry is one field someone can dig, drill or fish. */
export function resources(L: Living, seed: number): Living & Pick<Land, 'res' | 'dSea'> {
  const { W, H, h, sea, T, rain, G, B, lake } = L, n = W * H, R = rng(seed * 31 + 5), cs = KM_W / W;
  const belt = blur(G.belt, W, H, Math.round(6 / cs), 2), old = blur(G.old, W, H, Math.round(5 / cs), 2), arc = blur(G.arc, W, H, Math.round(5 / cs), 1);
  const high = new Uint8Array(n); for (let i = 0; i < n; i++) high[i] = belt[i] > 0.33 && !sea[i] ? 1 : 0;
  const dHigh = distTo(high, W, H), land = new Uint8Array(n); for (let i = 0; i < n; i++) land[i] = sea[i] ? 0 : 1; const dSea = distTo(sea, W, H), dLand = distTo(land, W, H);
  const N = (s: number) => { const z = new Noise(seed * 131 + s); return (i: number, k: number) => z.fbm((i % W) * cs / k, ((i / W) | 0) * cs / k, 3); };
  const a = N(1), b = N(2), c = N(3), d = N(4), f = N(5), low = (i: number) => 1 - sstep(250, 700, h[i]);
  const kinds: [k: Mineral, count: number, gap: number, score: (i: number) => number][] = [
    ['coal', 9, 34, (i) => low(i) * Math.exp(-(((dHigh[i] - 70) / 48) ** 2)) * (0.7 + a(i, 130) * 2.2) * (T[i] < 21 ? 1 : 0.35)],
    ['iron', 8, 44, (i) => (old[i] * 1.5 + 0.12) * (0.7 + b(i, 100) * 1.6)],
    ['copper', 5, 60, (i) => sstep(0.18, 0.5, belt[i]) * (0.5 + arc[i]) * (0.7 + c(i, 110) * 2)],
    ['limestone', 9, 60, (i) => low(i) * (1 - sstep(60, 200, dSea[i])) * (0.6 + d(i, 90) * 1.4)],
    ['oil', 5, 38, (i) => (sea[i] ? 0.8 * (1 - sstep(8, 24, dLand[i])) : low(i)) * (B[i] === 13 || T[i] < 1 ? 1 : 0.12) * Math.max(0, 0.42 + f(i, 150) * 2.6)],
    ['nitrates', 3, 70, (i) => (B[i] === 13 || B[i] === 9 ? 1 : 0) * (1 - sstep(60, 220, rain[i])) * (0.7 + a(i, 60))],
    ['bauxite', 3, 70, (i) => (T[i] > 21 && rain[i] > 900 && !sea[i] ? 1 : 0) * (1 - sstep(300, 800, h[i])) * (0.7 + c(i, 70))],
    ['uranium', 2, 120, (i) => old[i] * (T[i] < 9 ? 1 : 0.3) * (0.7 + d(i, 60))],
    ['geothermal', 4, 70, (i) => sstep(0.25, 0.7, arc[i]) * (0.6 + b(i, 50))],
    ['fish', 9, 95, (i) => (sea[i] ? 1 : 0) * Math.exp(-(((dLand[i] - 12) / 8) ** 2)) * (T[i] < 13 ? 1 : 0.45) * (0.8 + f(i, 80))],
  ];
  const out: Deposit[] = [];
  for (const [k, count, gap, score] of kinds) {
    const cand: [number, number][] = []; for (let t = 0; t < 26000; t++) { const i = Math.floor(R() * n); if ((sea[i] && k !== 'fish' && k !== 'oil') || lake[i]) continue; const s = score(i); if (s > 0.16) cand.push([s * (0.85 + 0.3 * R()), i]); }
    cand.sort((p, q) => q[0] - p[0]); const got: Deposit[] = [];
    for (const [s, i] of cand) { if (got.length >= count) break; const x = i % W, y = (i / W) | 0; if (got.every((g) => Math.hypot(g.x - x, g.y - y) * cs > gap) && out.every((g) => Math.hypot(g.x - x, g.y - y) * cs > 16)) got.push({ k, x, y, r: +clamp(s, 0.2, 1.6).toFixed(2) }); }
    out.push(...got);
  }
  return Object.assign(L, { res: out, dSea });
}

/** Where people would settle: flat, watered, fed, mild, and near something worth having. */
export function towns(L: Living & Pick<Land, 'res' | 'dSea'>, seed: number, count = 14): Land {
  const { W, H, h, sea, T, rain, flow, lake, res, dSea } = L, cs = KM_W / W, R = rng(seed * 77 + 9), cand: [number, number, number][] = [], wet = new Uint8Array(W * H);
  for (let i = 0; i < wet.length; i++) wet[i] = lake[i] || flow[i] > 45 ? 1 : 0; const dW = distTo(wet, W, H);
  for (let t = 0; t < 60000; t++) {
    const x = 6 + Math.floor(R() * (W - 12)), y = 6 + Math.floor(R() * (H - 12)), i = y * W + x; if (sea[i] || lake[i] || flow[i] > 45) continue;
    const r = Math.max(1, Math.round(3 / cs)), sl = (Math.abs(h[i + r] - h[i - r]) + Math.abs(h[i + r * W] - h[i - r * W])) / 6; if (sl > 28 || h[i] > 1300 || T[i] < -6.5) continue;
    let s = 1.1 - sl / 26 + 0.75 * Math.exp(-dW[i] / 4) + 0.5 * Math.exp(-dSea[i] / 5) + 0.45 * Math.exp(-(((T[i] - 12) / 11) ** 2)) + 0.35 * sstep(150, 700, rain[i]);
    for (const q of res) { const d = Math.hypot(q.x - x, q.y - y) * cs; if (d < 45) s += 0.22 * (1 - d / 45); } cand.push([s + R() * 0.45, x, y]);
  }
  cand.sort((a, b) => b[0] - a[0]); const out: Land['towns'] = []; let gap = 105;
  while (out.length < count && gap > 40) { for (const [s, x, y] of cand) { if (out.length >= count) break; const lat = y / H; if (out.every((o) => Math.hypot(o.x - x, (o.y - y) * 1.15) * cs > gap) && out.filter((o) => Math.floor((o.y / H) * 5) === Math.floor(lat * 5)).length < Math.ceil(count / 4)) out.push({ x, y, s: +s.toFixed(2) }); } gap -= 12; }
  return Object.assign(L, { towns: out });
}

/** A whole land. */
export const wholeLand = (seed: number, levels = FULL): Land => towns(resources(biomes(climate(makeLand(seed, levels))), seed), seed);

/** A road or railway between two places that takes the ground into account: valleys, passes, few bridges. */
interface Way { g: F32; from: Int32Array; stamp: Int32Array; done: Int32Array; k: number; heap: Heap }
const rooms = new WeakMap<Ground, Way>(); // room to work in, kept from one search to the next
export function route(L: Ground, a: Place, b: Place, used: U8 | null, steep = 0.09): { path: number[]; cost: number } | null {
  const { W, H, h, sea, lake, flow, B } = L, n = W * H, cs = KM_W / W; let S = rooms.get(L); if (!S) rooms.set(L, S = { g: new Float32Array(n), from: new Int32Array(n), stamp: new Int32Array(n), done: new Int32Array(n), k: 0, heap: new Heap(n * 4) }); const k = ++S.k, { g, from, stamp, done, heap } = S; heap.n = 0;
  const s = a.y * W + a.x, t = b.y * W + b.x, tx = b.x, ty = b.y; g[s] = 0; stamp[s] = k; from[s] = -1; heap.push(0, s);
  while (heap.n) {
    const i = heap.pop(); if (done[i] === k) continue; done[i] = k; if (i === t) break; const x = i % W, y = (i / W) | 0;
    for (let q = 0; q < 8; q++) {
      const X = x + DX[q], Y = y + DY[q]; if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) continue; const j = Y * W + X; if (sea[j] || lake[j] || done[j] === k) continue;
      const len = DL[q] * cs, gr = Math.abs(h[j] - h[i]) / len; let c = len * (1 + (gr * steep) ** 1.7) * (B[j] === 16 ? 1.9 : B[j] === 1 ? 2.5 : 1); if (flow[j] > 45 && flow[i] <= 45) c += 5 + Math.sqrt(flow[j]) * 0.25; if (used && used[j]) c *= 0.32;
      const G = g[i] + c; if (stamp[j] !== k || G < g[j]) { g[j] = G; stamp[j] = k; from[j] = i; heap.push(G + Math.hypot(tx - X, ty - Y) * cs * (used ? 0.32 : 0.95), j); }
    }
  }
  if (done[t] !== k) return null; const path: number[] = []; for (let i = t; i !== -1; i = from[i]) path.push(i); return { path: path.reverse(), cost: g[t] };
}
