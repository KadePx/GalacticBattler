// Soddy's "bowl of integers": put balls in a bowl so that every gap gets the biggest ball that fits, and the size of
// every one of them is one over a whole number.
//
// A ball is five whole numbers (x, y, z, t, s). Its bend (one over its radius) is t + s and its centre is (x, √3·y, z) / bend.
// Two balls touch exactly when their product is −1. The bowl itself is (0, 0, 0, 0, −1).
//
// Moving through hyperbolic space changes (x, y, z, t) by one 4×4 matrix and leaves s alone. Seen from anywhere, every
// ball is still a ball, still inside the bowl, and still touches the same neighbours. That is the whole trick of this page.

export const Q3 = Math.sqrt(3);
/** 4×4 matrix for (x, y, z, t), column by column. */
export type M4 = Float64Array;
export type Ball = [number, number, number, number, number];

export const one = (): M4 => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
export function mul(a: M4, b: M4, o = new Float64Array(16)): M4 {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[r + 4 * k] * b[k + 4 * c]; o[r + 4 * c] = s; }
  return o;
}
/** The way back: for these matrices it is the transpose with a few signs turned. */
export function inv(a: M4, o = new Float64Array(16)): M4 {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[r + 4 * c] = a[c + 4 * r] * ((r === 3) !== (c === 3) ? -1 : 1);
  return o;
}
/** Go a distance d towards (x, y, z), a direction of length 1: what lies there swells and comes to the middle. */
export function go(x: number, y: number, z: number, d: number): M4 {
  const u = [x, y, z], C = Math.cosh(d), S = Math.sinh(d), m = one();
  for (let c = 0; c < 3; c++) { for (let r = 0; r < 3; r++) m[r + 4 * c] += (C - 1) * u[r] * u[c]; m[3 + 4 * c] = -S * u[c]; m[c + 12] = -S * u[c]; }
  m[15] = C; return m;
}
/** Turn by an angle about an axis of length 1. */
export function turn(x: number, y: number, z: number, a: number): M4 {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c, m = one();
  m[0] = c + x * x * k; m[1] = y * x * k + z * s; m[2] = z * x * k - y * s; m[4] = x * y * k - z * s; m[5] = c + y * y * k; m[6] = z * y * k + x * s; m[8] = x * z * k + y * s; m[9] = y * z * k - x * s; m[10] = c + z * z * k;
  return m;
}
/** Keep a long product from drifting away from a true motion. */
export function tidy(m: M4): M4 {
  const dot = (a: number, b: number) => m[a * 4] * m[b * 4] + m[a * 4 + 1] * m[b * 4 + 1] + m[a * 4 + 2] * m[b * 4 + 2] - m[a * 4 + 3] * m[b * 4 + 3];
  for (const c of [3, 0, 1, 2]) {
    for (const p of [3, 0, 1, 2]) { if (p === c) break; const k = dot(c, p) * (p === 3 ? -1 : 1); for (let r = 0; r < 4; r++) m[c * 4 + r] -= k * m[p * 4 + r]; }
    const n = 1 / Math.sqrt(Math.abs(dot(c, c))); for (let r = 0; r < 4; r++) m[c * 4 + r] *= n;
  }
  return m;
}

// The mirrors of the packing, on the whole numbers. Every ball is the image of one ball in these. The list says which kinds
// of ball trade places. The first five leave the bowl where it is.
interface Mirror { f: (b: Ball) => Ball; kinds: number[]; n?: number[] }
const FLIP_X: Mirror = { f: (b) => [-b[0], b[1], b[2], b[3], b[4]], kinds: [0, 2, 1, 3, 4], n: [1, 0, 0, 0] };
const TURN: Mirror = { f: (b) => [b[0], (b[2] - b[1]) / 2, (b[2] + 3 * b[1]) / 2, b[3], b[4]], kinds: [0, 1, 2, 4, 3], n: [0, -Q3 / 2, 0.5, 0] };
const FLIP_Y: Mirror = { f: (b) => [b[0], -b[1], b[2], b[3], b[4]], kinds: [0, 1, 2, 3, 4], n: [0, 1, 0, 0] };
const FLIP_Z: Mirror = { f: (b) => [b[0], b[1], -b[2], b[3], b[4]], kinds: [0, 1, 2, 4, 3], n: [0, 0, 1, 0] };
const SWAP: Mirror = { f: (b) => { const d = (b[3] - b[0]) / 2 - b[2]; return [b[0] + d, b[1], b[2] + 2 * d, b[3] + d, b[4]]; }, kinds: [0, 1, 3, 2, 4], n: [-0.5, 0, -1, -0.5] };
const OUTER: Mirror = { f: (b) => { const d = (b[3] - b[0]) / 2 - b[4]; return [b[0] + d, b[1], b[2], b[3] + d, b[4] + 2 * d]; }, kinds: [1, 0, 2, 3, 4] };
const SOLID = [FLIP_X, TURN, FLIP_Y, SWAP], FLAT = [FLIP_X, FLIP_Z, SWAP];

/** A place in the packing. Far from the start the numbers get too big to be exact, but every place looks just like one near
    the start: `L` leads here from that one (small numbers), `g` turns the whole numbers there into those at the start. */
export interface Spot { L: M4; g: Float64Array; kinds: number[] }
export const START = (): Spot => ({ L: one(), g: one(), kinds: [0, 1, 2, 3, 4] });
/** Swap a spot for the simplest one that looks the same. */
function fold(s: Spot, mirrors: Mirror[]): Spot {
  const L = s.L.slice(), g = s.g.slice(); let kinds = s.kinds;
  for (let k = 0; k < 400; k++) {
    let hit = false;
    for (const m of mirrors) {
      const n = m.n!, d = -n[0] * L[3] - n[1] * L[7] - n[2] * L[11] - n[3] * L[15]; if (d > -1e-9) continue;
      for (let r = 0; r < 4; r++) { const q = 2 * (L[r] * n[0] + L[r + 4] * n[1] + L[r + 8] * n[2] + L[r + 12] * n[3]); L[r] -= q * n[0]; L[r + 4] -= q * n[1]; L[r + 8] -= q * n[2]; L[r + 12] += q * n[3]; }
      const h = g.slice(); for (let c = 0; c < 4; c++) { const e: Ball = [0, 0, 0, 0, 0]; e[c] = 1; const i = m.f(e); for (let r = 0; r < 4; r++) g[r + 4 * c] = h[r] * i[0] + h[r + 4] * i[1] + h[r + 8] * i[2] + h[r + 12] * i[3]; }
      kinds = m.kinds.map((x) => kinds[x]); hit = true; break;
    }
    if (!hit) break;
  }
  return { L, g, kinds };
}
/** Go on from a spot. `flat`: the way stays in the level of the rim. */
export const onward = (s: Spot, m: M4, flat = false): Spot => fold({ L: tidy(mul(m, s.L)), g: s.g, kinds: s.kinds }, flat ? FLAT : SOLID);

/** A ball: its whole numbers, its kind, its bend from here, and (x, y, z, t) as seen from here. */
export interface Seen { b: Ball; kind: number; bend: number; w: [number, number, number, number] }
/** Every ball with a bend up to `most`. `flat`: only those lying in the level of the rim. Touching balls are always of
    different kinds, and there are just five kinds. */
export function see(from: Spot, most: number, flat = false): Seen[] {
  const { L, g, kinds } = fold(from, flat ? FLAT : SOLID), mirrors = [...(flat ? FLAT : SOLID), OUTER], seen = new Set<string>(), q: { b: Ball; k: number; e: number }[] = [], out: Seen[] = [];
  const bend = (b: Ball) => L[3] * b[0] + L[7] * b[1] * Q3 + L[11] * b[2] + L[15] * b[3] + b[4];
  const put = (b: Ball, k: number, e: number) => { const key = b.join(); if (seen.has(key)) return; seen.add(key); q.push({ b, k, e }); };
  const first: Ball[] = [[0, 0, 0, 0, -1], [1, 0, 0, 1, 1], [-1, 0, 0, 1, 1], [0, 0, 2, 2, 1]]; if (!flat) first.push([0, 1, 1, 2, 1]);
  first.forEach((b, k) => put(b, k, bend(b)));
  for (let i = 0; i < q.length; i++) {
    const { b, k, e } = q[i]; for (const m of mirrors) { const n = m.f(b), d = bend(n); if (d <= most) put(n, m.kinds[k], d); }
    if (e <= 0) continue; const [x, y, z, t] = b, Y = y * Q3;
    out.push({ kind: kinds[k], bend: e, b: [g[0] * x + g[4] * y + g[8] * z + g[12] * t, g[1] * x + g[5] * y + g[9] * z + g[13] * t, g[2] * x + g[6] * y + g[10] * z + g[14] * t, g[3] * x + g[7] * y + g[11] * z + g[15] * t, b[4]], w: [L[0] * x + L[4] * Y + L[8] * z + L[12] * t, L[1] * x + L[5] * Y + L[9] * z + L[13] * t, L[2] * x + L[6] * Y + L[10] * z + L[14] * t, L[3] * x + L[7] * Y + L[11] * z + L[15] * t] });
  }
  return out;
}
/** x, y, z and radius of a ball that has (x, y, z, t) = w. */
export const round = (w: ArrayLike<number>, s: number): [number, number, number, number] => { const r = 1 / (w[3] + s); return [w[0] * r, w[1] * r, w[2] * r, r]; };
/** Which balls touch which: calls back once for every touching pair of the given balls (x, y, z, radius each). */
export function touching(p: Float64Array | Float32Array, n: number, pair: (i: number, j: number) => void, slack = 1e-6) {
  const G = 20, cells: number[][] = Array.from({ length: G * G * G }, () => []), at = (v: number) => Math.max(0, Math.min(G - 1, Math.floor((v + 1) * 0.5 * G)));
  for (let i = 0; i < n; i++) {
    const [x, y, z, r] = [p[i * 4], p[i * 4 + 1], p[i * 4 + 2], p[i * 4 + 3] + slack], x1 = at(x + r), y1 = at(y + r), z1 = at(z + r);
    for (let a = at(x - r); a <= x1; a++) for (let b = at(y - r); b <= y1; b++) for (let c = at(z - r); c <= z1; c++) {
      const h = 1 / G, dx = Math.abs(x - (2 * a + 1) * h + 1) - h, dy = Math.abs(y - (2 * b + 1) * h + 1) - h, dz = Math.abs(z - (2 * c + 1) * h + 1) - h; // only cells the ball really reaches
      if (Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2 + Math.max(dz, 0) ** 2 <= r * r) cells[a + G * (b + G * c)].push(i);
    }
  }
  const done = new Set<number>();
  for (const c of cells) for (let a = 0; a < c.length; a++) for (let b = 0; b < a; b++) {
    const i = c[a], j = c[b], dx = p[i * 4] - p[j * 4], dy = p[i * 4 + 1] - p[j * 4 + 1], dz = p[i * 4 + 2] - p[j * 4 + 2], r = p[i * 4 + 3] + p[j * 4 + 3];
    if (dx * dx + dy * dy + dz * dz > (r + slack) * (r + slack)) continue;
    const k = Math.min(i, j) * n + Math.max(i, j); if (!done.has(k)) { done.add(k); pair(i, j); }
  }
}
