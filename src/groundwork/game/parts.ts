// The box of paper and the parts that all models of the playable version are folded from.
import { GLASS, Kit, LAMP, PLAIN, ROOF, SOFT, SPIN, WALL } from '../gfx/kit';

export type P2 = readonly number[]; export type P3 = readonly number[];

/** How high the axle of every wheel lies. */
export const AXLE = 0.34;

// ---------- the box of paper ----------
export const WT = '#ffffff', W1 = { kind: WALL, tint: 1 }, BRICK = '#c65f48', RED = '#d9503f', NIGHT = '#3c3350', IRON = '#4a3f5e', CREAM = '#fff4e0', TEAL = '#2f938b', WOOD = '#c98a55', BEAM = '#a5683f', BARK = '#8a5644', PLANK = '#f2cf94', SAND = '#e8c98f', ROCK = '#d9cfc0', PALE = '#eadfcc', GOLD = '#e9b949', GRASS = '#6da858', MOSS = '#4f9152', FIRE = '#ff9d3a', WATER = '#3fb0c0', FOAM = '#eafcf6', SACK = '#f3e2c0', SOOT = '#2c2540', STEEL = '#b9c4d6', CUT = '#f0c890';

// ---------- parts ----------
export const TAU = Math.PI * 2;
/** Puts one kit into another: turned by th the way houses are turned, m times as large, then moved. */
export const join = (k: Kit, s: Kit, x: number, y: number, z: number, th = 0, m = 1): Kit => { const c = Math.cos(th), q = Math.sin(th); for (let i = 0; i < s.p.length; i += 3) { const a = s.p[i] * m, b = s.p[i + 2] * m, u = s.n[i], v = s.n[i + 2]; k.p.push(a * c + b * q + x, s.p[i + 1] * m + y, b * c - a * q + z); k.n.push(u * c + v * q, s.n[i + 1], v * c - u * q); } for (const v of s.c) k.c.push(v); for (const v of s.d) k.d.push(v * m); return k; };
/** A part that is made straight and put in place turned. */
export const part = (k: Kit, x: number, y: number, z: number, th: number, make: (s: Kit) => unknown, m = 1): Kit => { const s = new Kit(); make(s); return join(k, s, x, y, z, th, m); };
export const cross = (p: P3, q: P3) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = (v: P3) => { const m = Math.hypot(...v) || 1; return v.map((c) => c / m); };
/** A round log from a to b with its two cut ends. bark: one colour, or one for each side. */
export const log = (k: Kit, a: P3, b: P3, r: number, n = 7, bark: string | string[] = BARK, cut = CUT, kind = SOFT): Kit => {
  const d = unit(b.map((v, i) => v - a[i])), u = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(d, u), at = (o: P3, i: number) => { const t = (i / n) * TAU; return o.map((w, j) => w + (u[j] * Math.cos(t) + v[j] * Math.sin(t)) * r); };
  for (let i = 0; i < n; i++) k.face([at(a, i), at(a, i + 1), at(b, i + 1), at(b, i)], typeof bark === 'string' ? bark : bark[i % bark.length], kind); const ring = (o: P3) => Array.from({ length: n }, (_, i) => at(o, i)); return k.face(ring(b), cut, SOFT).face(ring(a).reverse(), cut, SOFT);
};
/** A flat ring round (x, y) that looks to +z, or to -z. from, to: only a part of the circle, in turns. */
export const hoop = (k: Kit, x: number, y: number, z: number, r0: number, r1: number, n: number, col: string, kind = PLAIN, back = false, from = 0, to = 1): Kit => { const P = (i: number, r: number) => { const t = (from + ((to - from) * i) / n) * TAU; return [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; }; for (let i = 0; i < n; i++) { const v = [P(i, r0), P(i, r1), P(i + 1, r1), P(i + 1, r0)]; k.face(back ? v.reverse() : v, col, kind); } return k; };
/** An outline [x, y] that looks to +z, or to -z. Its first two corners are its foot. */
export const sheet = (k: Kit, P: P2[], z: number, col: string, kind = PLAIN, back = false, tint = 0): Kit => { const v = P.map(([x, y]) => [x, y, z]); return k.face(back ? [v[1], v[0], ...v.slice(2).reverse()] : v, col, kind, tint, P.length > 4 ? (kind === ROOF ? [0] : []) : null); };
/** A flat bar from a to b, both [x, y], that looks to +z, or to -z. */
export const strip = (k: Kit, a: P2, b: P2, t: number, z: number, col: string, kind = SOFT, back = false): Kit => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = (-(b[1] - a[1]) / l) * (t / 2), v = ((b[0] - a[0]) / l) * (t / 2); return sheet(k, [[a[0] - u, a[1] - v], [b[0] - u, b[1] - v], [b[0] + u, b[1] + v], [a[0] + u, a[1] + v]], z, col, kind, back); };
/** A block that grows narrower: w0 x d0 at its foot, w1 x d1 at its top. */
export const taper = (k: Kit, x: number, y: number, z: number, w0: number, d0: number, w1: number, d1: number, h: number, col: string, kind = PLAIN, tint = 0): Kit => { const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; k.face([[x + (a[0] * w0) / 2, y, z + (a[1] * d0) / 2], [x + (b[0] * w0) / 2, y, z + (b[1] * d0) / 2], [x + (b[0] * w1) / 2, y + h, z + (b[1] * d1) / 2], [x + (a[0] * w1) / 2, y + h, z + (a[1] * d1) / 2]], col, kind, tint); } return k; };
/** The walls under a roof. Along the eaves they lean in by a hair, or else white dots shine through the roof there. ew, ed: how much, across x and z. */
export const walls = (k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, ew = 0, ed = 0.012, kind = WALL, col = WT, tint = 1): Kit => taper(k, x, y, z, w, d, w - ew, d - ed, h, col, kind, tint);
/** A round roof from z0 back to z1, as wide as 2 rx and ry high. */
export const vault = (k: Kit, x: number, y: number, z0: number, z1: number, rx: number, ry: number, n: number, col: string, kind = PLAIN, tint = 0): Kit => { const P = (i: number, z: number) => { const t = (i / n) * Math.PI; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry, z]; }; for (let i = 0; i < n; i++) k.face([P(i + 1, z0), P(i, z0), P(i, z1), P(i + 1, z1)], col, kind, tint); return k; };
/** An outline with dents, folded round a middle point: stars, gears, hides. */
export const star = (k: Kit, c: P2, P: P2[], z: number, col: string, kind = SOFT, back = false): Kit => { const v = [...P, P[0]]; return k.face([c, ...(back ? v.reverse() : v)].map(([x, y]) => [x, y, z]), col, kind, 0, []); };
/** An outline [x, y] with a dent; its first corner has to see all the others. */
export const dent = (k: Kit, P: P2[], z: number, col: string, back = false): Kit => k.face((back ? [P[0], ...P.slice(1).reverse()] : P).map(([x, y]) => [x, y, z]), col, SOFT, 0, []);
/** A piece of thick card standing up: an outline [x, y], from z to z + d. */
export const card = (k: Kit, P: P2[], z: number, d: number, col: string, side = col, kind = PLAIN, tint = 0): Kit => { sheet(k, P, z + d, col, kind, false, tint); sheet(k, P, z, col, kind, true, tint); P.forEach((a, i) => { const b = P[(i + 1) % P.length]; k.face([[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + d], [a[0], a[1], z + d]], side, kind, tint); }); return k; };
/** The outline of an arched opening, starting bottom left. */
export const arch = (x: number, y: number, w: number, h: number, n = 6): P2[] => [[x - w / 2, y], [x + w / 2, y], ...Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI; return [x + (Math.cos(t) * w) / 2, y + h - w / 2 + (Math.sin(t) * w) / 2]; })];
/** An arched window in a pale frame, on a wall that looks to th. y is its sill. */
export const pane = (k: Kit, x: number, y: number, z: number, w: number, h: number, th = 0, n = 5, col = '#9adbe0'): Kit => part(k, x, 0, z, th, (s) => { sheet(s, arch(0, y - 0.022, w + 0.05, h + 0.047, n), 0.006, CREAM, SOFT); sheet(s, arch(0, y, w, h, n), 0.012, col, GLASS); });
/** A flat piece on the ground. */
export const flat = (k: Kit, x: number, z: number, w: number, d: number, y: number, col: string, kind = SOFT): Kit => k.face([[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]], col, kind);
/** An uneven round outline, never the same twice. */
export const blob = (x: number, z: number, r: number, n: number, v: number, deep = 1): P2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = r * (1 + 0.09 * Math.sin(a * 2 + v) + 0.06 * Math.sin(a * 3 + v * 2.3)); return [x + Math.sin(a) * q, z + Math.cos(a) * q * deep]; });
/** A round body from rings of [radius, height], with one side square to the front. Every fold shows as one fine line. */
export const drum = (k: Kit, x: number, y: number, z: number, R: P2[], n: number, col: string | string[], kind = PLAIN, tint = 0, only: number[] = [1]): Kit => { for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < n; i++) { const a = ((i - 0.5) / n) * TAU, b = ((i + 0.5) / n) * TAU, P = (m: number, t: number) => [x + Math.sin(t) * R[m][0], y + R[m][1], z + Math.cos(t) * R[m][0]], v = [P(j, a), P(j, b), P(j + 1, b), P(j + 1, a)]; k.face(R[j + 1][0] < 1e-4 ? v.slice(0, 3) : v, typeof col === 'string' ? col : col[j % col.length], kind, tint, only); } return k; };
/** An uneven bowl or bank from rings of [radius, height], outermost first. Where a sheet ends its cut edge shows. */
export const bowl = (k: Kit, x: number, z: number, R: P2[], n: number, cols: string[], v = 0, deep = 1, kind = PLAIN): Kit => { const P = (j: number, i: number) => { const a = (i / n) * TAU, q = R[j][0] * (1 + 0.07 * Math.sin(a * 2 + v) + 0.05 * Math.sin(a * 3 + v * 2.3)); return [x + Math.sin(a) * q, R[j][1], z + Math.cos(a) * q * deep]; }; for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < n; i++) { const d = R[j + 1][1] - R[j][1], w = [P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i)]; k.face(R[j + 1][0] < 1e-4 ? w.slice(0, 3) : w, cols[j % cols.length], kind, 0, d > 0.01 ? [2] : d < -0.01 ? [0] : []); } return k; };
/** A gable roof with its ridge from front to back. */
export const across = (k: Kit, x: number, y: number, z: number, w: number, d: number, rh: number, over = 0.05, tint = 2, col = WT, gable = WT, gableTint = 1): Kit => part(k, x, y, z, Math.PI / 2, (s) => s.roof(0, 0, 0, d, w, rh, col, { over, tint, gable, gableTint }));

/** A waterwheel round the axle: two rims, boards that stand out over them, and three crossed arms on each side. z is its middle. */
export const wheel = (k: Kit, z: number, r = 0.3, w = 0.15): Kit => {
  const n = 12, rim = '#8a4a35', at = (t: number, q: number, d: number) => [Math.cos(t) * q, AXLE + Math.sin(t) * q, z + d];
  for (const s of [1, -1]) { hoop(k, 0, AXLE, z + (s * w) / 2, r * 0.76, r * 0.95, n, rim, SPIN, s < 0); for (let i = 0; i < 3; i++) { const t = (i / 3) * Math.PI + 0.26, c = Math.cos(t + Math.PI / 2) * 0.016, e = Math.sin(t + Math.PI / 2) * 0.016, a = at(t + Math.PI, r * 0.8, (s * w) / 2), b = at(t, r * 0.8, (s * w) / 2), v = [[a[0] - c, a[1] - e, a[2]], [b[0] - c, b[1] - e, b[2]], [b[0] + c, b[1] + e, b[2]], [a[0] + c, a[1] + e, a[2]]]; k.face(s > 0 ? v : v.reverse(), WOOD, SPIN); } }
  for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * TAU; k.face([at(t, r * 0.7, w / 2), at(t, r * 1.06, w / 2), at(t, r * 1.06, -w / 2), at(t, r * 0.7, -w / 2)], i % 2 ? '#f5c67d' : '#e8ad65', SPIN); }
  return k.box(0, AXLE - 0.03, z, 0.06, 0.06, w + 0.07, IRON);
};
/** The mill race the wheel stands in: a strip of water between stone edges. It comes out of one culvert and goes into another. */
export const race = (k: Kit, x0: number, x1: number, z: number, w = 0.24): Kit => {
  const m = (x0 + x1) / 2, l = x1 - x0; flat(k, m, z, l, w, 0.05, WATER); for (const s of [1, -1]) k.box(m, 0, z + s * (w / 2 + 0.025), l, 0.085, 0.05, PALE);
  for (const [a, b, d] of [[-0.02, 0.2, 0.06], [-0.3, -0.06, -0.05], [0.24, 0.5, -0.03], [-0.52, -0.36, 0.05]]) if (a > x0 + 0.05 && b < x1 - 0.05) k.face([[a, 0.054, z + d], [b, 0.054, z + d + 0.012], [b + 0.03, 0.054, z + d - 0.014], [a + 0.02, 0.054, z + d - 0.022]], FOAM, SOFT);
  for (const [x, s] of [[x0, 1], [x1, -1]]) { k.box(x - s * 0.05, 0, z, 0.12, 0.16, w + 0.16, ROCK); k.face([[x + s * 0.012, 0.03, z + s * 0.09], [x + s * 0.012, 0.03, z - s * 0.09], [x + s * 0.012, 0.13, z - s * 0.06], [x + s * 0.012, 0.13, z + s * 0.06]], SOOT, SOFT); } return k;
};
/** A cask with a dark hoop round its middle. */
export const cask = (k: Kit, x: number, y: number, z: number, s = 1, col = BEAM, lid = WOOD, band = IRON): Kit => { const n = 7; k.lathe(x, y, z, [[0.046 * s, 0], [0.058 * s, 0.045 * s], [0.058 * s, 0.075 * s], [0.046 * s, 0.12 * s]], n, [col, band, col], { kind: SOFT }); return k.face(Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return [x + Math.sin(a) * 0.046 * s, y + 0.12 * s, z + Math.cos(a) * 0.046 * s]; }), lid, SOFT); };
/** A full sack, tied at its neck. */
export const sack = (k: Kit, x: number, y: number, z: number, s = 1, col = SACK): Kit => k.lathe(x, y, z, [[0.05 * s, 0], [0.072 * s, 0.05 * s], [0.024 * s, 0.13 * s], [0.042 * s, 0.16 * s]], 6, [col, col, '#dcb98a'], { kind: SOFT });
/** Boards piled with air between them. n: how many layers. */
export const boards = (k: Kit, x: number, z: number, w: number, d: number, n: number, cols = [PLANK, '#ffe6b4']): Kit => { for (let i = 0; i < n; i++) k.box(x + (i % 2 ? 0.012 : -0.01), i * 0.052, z, w, 0.04, d, cols[i % cols.length]); return k; };
/** A pyramid of logs that show their cut ends to the front. n: how many lie on the ground. */
export const pile = (k: Kit, x: number, z: number, r: number, l: number, n: number, rows = n): Kit => { for (let j = 0; j < rows; j++) for (let i = 0; i < n - j; i++) { const e = 0.03 * Math.sin(i * 5 + j * 3), X = x + (i - (n - j - 1) / 2) * r * 2.02, y = r + j * r * 1.75; log(k, [X, y, z - l / 2 + e], [X, y, z + l / 2 + e], r, 7, [BARK, '#96604c', '#774a3e'][(i + j * 2) % 3]); } return k; };
/** Bricks stacked in layers, each a little to the side of the one below. */
export const bricks = (k: Kit, x: number, z: number, w: number, d: number, n: number, step = 0): Kit => { for (let i = 0; i < n; i++) { const e = i % 2 ? 0.014 : 0, c = step && i >= n - step ? 0.5 : 1; k.box(x - (w * (1 - c)) / 2, i * 0.062, z, w * c - e, 0.062, d - e, ['#dd5b45', '#c9523f', '#e8735a'][i % 3]); } return k; };
/** A heap of loose stuff: flat sheets one on the other, each smaller than the last, and a point on top. */
export const heap = (k: Kit, x: number, z: number, r: number, h: number, n: number, cols: string[], v = 0, deep = 1): Kit => { const m = cols.length; cols.forEach((c, i) => k.slab(blob(x - i * 0.012, z + i * 0.01, r * (1 - (i / m) * 0.78), n, v + i * 0.9, deep), (h * i) / m - 0.005, h / m + 0.01, c, 0, 0.88)); const t = blob(x - m * 0.012, z + m * 0.01, r * (1 - ((m - 1) / m) * 0.78) * 0.8, n, v + (m - 1) * 0.9, deep), a = [x - m * 0.012, h * 1.24, z + m * 0.01]; t.forEach((p, i) => { const q = t[(i + 1) % n]; k.face([[p[0], h + 0.004, p[1]], [q[0], h + 0.004, q[1]], a], cols[m - 1], SOFT); }); return k; };
/** A fence along a line of [x, z]: posts and two rails. */
export const fence = (k: Kit, P: P2[], h = 0.17, gap = 0.42, col = CREAM): Kit => { P.slice(1).forEach((b, j) => { const a = P[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / gap)); for (const y of [h * 0.45, h * 0.88]) k.bar([a[0], y, a[1]], [b[0], y, b[1]], 0.024, col); for (let i = j ? 1 : 0; i <= n; i++) k.box(a[0] + ((b[0] - a[0]) * i) / n, 0, a[1] + ((b[1] - a[1]) * i) / n, 0.04, h * 1.12, 0.04, col); }); return k; };
/** A cow that looks to +x. */
export const beef = (k: Kit, x: number, z: number, th: number, col = WT, tint = 1, spot = CREAM, m = 1): Kit => part(k, x, 0, z, th, (s) => {
  s.box(-0.005, 0.066, 0, 0.165, 0.076, 0.082, col, { kind: SOFT, tint }); for (const [a, b] of [[0.058, 0.026], [0.058, -0.026], [-0.068, 0.026], [-0.068, -0.026]]) s.box(a, 0, b, 0.02, 0.07, 0.02, col, { kind: SOFT, tint, top: false });
  s.box(0.108, 0.108, 0, 0.062, 0.05, 0.05, col, { kind: SOFT, tint }); s.box(0.145, 0.108, 0, 0.02, 0.032, 0.042, '#f3c3ae', { kind: SOFT }); s.bar([0.1, 0.158, -0.05], [0.1, 0.158, 0.05], 0.013, CREAM, { kind: SOFT }); s.bar([-0.088, 0.135, 0], [-0.1, 0.05, 0], 0.012, col, { kind: SOFT, tint });
  flat(s, -0.02, 0.008, 0.07, 0.05, 0.1425, spot); for (const e of [1, -1]) sheet(s, [[-0.055, 0.085], [0.01, 0.078], [0.022, 0.12], [-0.03, 0.142]], e * 0.0415, spot, SOFT, e < 0);
}, m);
/** A fish that hangs by its tail, seen from both sides. */
export const fish = (k: Kit, x: number, y: number, z: number, col: string, s = 1): Kit => { for (const b of [false, true]) { const e = b ? -0.003 : 0.003; sheet(k, [[x, y - 0.15 * s], [x + 0.03 * s, y - 0.09 * s], [x, y - 0.02 * s], [x - 0.03 * s, y - 0.09 * s]], z + e, col, SOFT, b); sheet(k, [[x, y - 0.045 * s], [x + 0.026 * s, y], [x - 0.026 * s, y]], z + e, col, SOFT, b); } return k; };
/** A golden fish for the top of a roof; it looks to -x. */
export const vane = (k: Kit, x: number, y: number, z: number, m: number): Kit => { k.box(x, y - 0.12, z, 0.022, 0.12, 0.022, NIGHT); for (const b of [false, true]) { const e = z + (b ? -0.008 : 0.008); for (const P of [[[-0.24, 0.08], [-0.15, 0.015], [-0.02, 0], [0.13, 0.065], [0.13, 0.115], [0.02, 0.18], [-0.14, 0.16]], [[0.19, 0.09], [0.25, 0.19], [0.12, 0.115], [0.12, 0.065], [0.25, -0.01]]]) dent(k, P.map(([a, c]) => [x + a * m, y + c * m]), e, GOLD, b); } return k; };
/** A cartwheel that leans against something, foot at (x, 0, z), facing th. */
export const cartwheel = (k: Kit, x: number, z: number, r: number, th = 0, col = BEAM): Kit => part(k, x, 0, z, th, (s) => { const n = 10; for (const b of [false, true]) { const e = b ? -0.012 : 0.012; hoop(s, 0, r, e, r * 0.74, r, n, col, PLAIN, b); for (let i = 0; i < 3; i++) { const t = (i / 3) * Math.PI + 0.3, c = Math.cos(t) * r * 0.8, q = Math.sin(t) * r * 0.8, a = -Math.sin(t) * 0.011, d = Math.cos(t) * 0.011; sheet(s, [[-c - a, r - q - d], [c - a, r + q - d], [c + a, r + q + d], [-c + a, r - q + d]], e, WOOD, SOFT, b); } } });
/** A barrow with one wheel, its load in col. */
export const barrow = (k: Kit, x: number, z: number, th: number, col: string): Kit => part(k, x, 0, z, th, (s) => { s.box(0, 0.06, 0, 0.17, 0.06, 0.12, WOOD, { topCol: col }); s.slab(blob(0, 0, 0.068, 6, 1, 0.75), 0.118, 0.04, col, 0, 0.6); for (const e of [0.05, -0.05]) s.bar([-0.2, 0.1, e], [0.13, 0.05, e * 0.4], 0.016, BEAM); log(s, [0.13, 0.045, 0.012], [0.13, 0.045, -0.012], 0.045, 8, IRON, IRON); });
/** A sheep that looks to +x. */
export const lamb = (k: Kit, x: number, z: number, th: number, m = 1.15): Kit => part(k, x, 0, z, th, (s) => { s.lathe(-0.01, 0.035, 0, [[0.045, 0], [0.068, 0.03], [0.05, 0.075], [0, 0.092]], 7, ['#fffaf0'], { kind: SOFT }); s.box(0.07, 0.07, 0, 0.042, 0.038, 0.034, NIGHT, { kind: SOFT }); for (const [a, b] of [[0.025, 0.025], [0.025, -0.025], [-0.045, 0.022], [-0.045, -0.022]]) s.box(a, 0, b, 0.013, 0.045, 0.013, NIGHT, { kind: SOFT, top: false }); }, m);
/** A crate with two dark battens. */
export const crate = (k: Kit, x: number, y: number, z: number, s: number, col = PLANK, h = s * 0.8): Kit => { k.box(x, y, z, s, h, s, col); for (const e of [-0.28, 0.28]) k.box(x + e * s, y - 0.001, z, s * 0.13, h + 0.006, s + 0.014, BEAM, { kind: SOFT }); return k; };
/** A toothed wheel that looks to +z, or to -z. */
export const gear = (k: Kit, x: number, y: number, z: number, r: number, n: number, col: string, back = false): Kit => star(k, [x, y], Array.from({ length: n * 4 }, (_, i) => { const t = ((i + [0.15, -0.15, 0.15, -0.15][i % 4]) / (n * 4)) * TAU, q = i % 4 < 2 ? r : r * 0.78; return [x + Math.cos(t) * q, y + Math.sin(t) * q]; }), z, col, SOFT, back);
/** A rowing boat that lies on the shore keel up, its bow to +x. */
export const keelUp = (k: Kit, x: number, z: number, th: number, l: number, w: number, h: number, col: string): Kit => part(k, x, 0, z, th, (s) => { const O = [[-0.42, 0.34], [-0.1, 0.5], [0.28, 0.36], [0.5, 0], [0.28, -0.36], [-0.1, -0.5], [-0.42, -0.34]], R: [number, number, number][] = [[1, 1, 0.015], [0.985, 0.95, 0.2], [0.9, 0.66, 0.78], [0.82, 0, 1]], P = (j: number, i: number) => [O[i % 7][0] * l * R[j][0], h * R[j][2], O[i % 7][1] * w * R[j][1]]; for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) s.face([P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i)], j ? col : CREAM, PLAIN, 0, [0, 2]); s.bar([-0.35 * l, h, 0], [0.42 * l, h, 0], 0.022, CREAM); });
/** A flag on a pole; its cloth flies to +x. */
export const flag = (k: Kit, x: number, y: number, z: number, h: number, w: number, col: string, pole = CREAM): Kit => { k.box(x, y, z, 0.026, h, 0.026, pole); for (const b of [false, true]) dent(k, [[x + 0.012, y + h - w * 0.62], [x + w, y + h - w * 0.56], [x + w * 0.78, y + h - w * 0.32], [x + w, y + h - w * 0.06], [x + 0.012, y + h - 0.01]], z + (b ? -0.004 : 0.004), col, b); return k; };
/** A lantern on a post. */
export const lantern = (k: Kit, x: number, z: number, h = 0.36): Kit => { k.box(x, 0, z, 0.024, h, 0.024, NIGHT, { top: false }); k.box(x, h, z, 0.052, 0.06, 0.052, '#fff3cf', { kind: LAMP, top: false }); return k.spire(x, h + 0.06, z, 0.05, 0.04, 4, NIGHT, { kind: SOFT }); };
/** A lamp that hangs under a beam at y. */
export const hung = (k: Kit, x: number, y: number, z: number): Kit => k.box(x, y - 0.03, z, 0.01, 0.03, 0.01, NIGHT, { top: false }).box(x, y - 0.085, z, 0.05, 0.055, 0.05, '#ffd58a', { kind: LAMP });
/** A chimney of bricks with a pale rim. */
export const stackOf = (k: Kit, x: number, y: number, z: number, w: number, h: number, d = w, col = BRICK): Kit => k.box(x, y, z, w, h, d, col, { top: false }).box(x, y + h, z, w + 0.04, 0.045, d + 0.04, CREAM, { topCol: SOOT });
