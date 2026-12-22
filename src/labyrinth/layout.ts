// The labyrinth's stonework: nine wall rings, eight paved corridors between them, a centre court, a
// sunken terrace and an avenue of standing stones. Everything is a "block": one arc-shaped (or
// straight) piece of stone described by a few numbers, so every render pass can draw them all the
// same way. Metres, y up, water at y = 0. East is +x (angle 0), south +z, west is where the sun sets.

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Shortest signed angle from b to a. */
export const angDiff = (a: number, b: number) => mod(a - b + Math.PI, TAU) - Math.PI;

/** Small fast seeded random numbers (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    f,
    range: (lo: number, hi: number) => lo + (hi - lo) * f(),
    int: (lo: number, hi: number) => lo + Math.floor(f() * (hi - lo + 1)),
    pick: <T>(l: readonly T[]): T => l[Math.floor(f() * l.length)],
    shuffle<T>(l: T[]): T[] {
      for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
      return l;
    },
  };
}
export type Rng = ReturnType<typeof rng>;

export const RINGS = 9;
export const COURSES = RINGS - 1; // corridors
export const R0 = 4.6;
export const PITCH = 2.85; // ring to ring
export const WALL_T = 0.9; // wall thickness
export const CORR_W = PITCH - WALL_T;
export const GAP = 0.016; // joint between two stones
export const FLOOR_Y = -0.22;
export const ringR = (i: number) => R0 + PITCH * i;
export const ringN = (i: number) => 12 + 8 * i; // blocks of about 2.3 m in every ring
export const corrR = (c: number) => ringR(c) + PITCH / 2;
export const CORR_N = [44, 64, 88, 108, 128, 148, 172, 192]; // paving slabs, about 0.85 m wide
export const wallTop = (i: number) => 2.3 - 0.055 * i; // inner rings stand a little taller
export const barTop = (c: number) => wallTop(c + 1) - 0.09;
export const MAZE_R = ringR(RINGS - 1) + WALL_T / 2;
export const TERRACE_R = MAZE_R + 1.75;
/** How far a block may rise above its normal height (1 = normal). Its root is long enough for this. */
export const MAX_RAISE = 1.5;

export const enum Kind { Wall = 0, Slab = 1, Paving = 2, Dais = 3, Stone = 4 }
/** Turning groups: 0..8 wall rings, 9..16 corridor floors. */
export const GROUPS = RINGS + COURSES;
export const STATIC = 255;

export interface Blocks {
  n: number;
  dyn: number; // blocks [0, dyn) move; the rest never do
  kind: Uint8Array;
  group: Uint8Array;
  idx: Uint16Array; // position within its ring
  theta: Float32Array; // rest angle (straight stones: yaw)
  R: Float32Array; // centre radius
  half: Float32Array; // half length along the arc
  thick: Float32Array; // half thickness
  H: Float32Array; // full height of the stone, root included
  low: Float32Array; // top height when down
  high: Float32Array; // top height when up
  seed: Float32Array;
  bevel: Float32Array;
  ringStart: number[]; // first block of each wall ring
  corrStart: number[];
}

export function buildBlocks(lite: boolean): Blocks {
  type B = { kind: Kind; group: number; idx: number; theta: number; R: number; half: number; thick: number; H: number; low: number; high: number; bevel: number };
  const list: B[] = [];
  const ringStart: number[] = [];
  const corrStart: number[] = [];
  for (let i = 0; i < RINGS; i++) {
    ringStart.push(list.length);
    const n = ringN(i), top = wallTop(i);
    const half = (Math.PI * ringR(i)) / n - GAP / 2;
    for (let k = 0; k < n; k++) {
      list.push({ kind: Kind.Wall, group: i, idx: k, theta: (k * TAU) / n, R: ringR(i), half, thick: WALL_T / 2 - GAP / 2, H: (top - FLOOR_Y) * MAX_RAISE + 0.45, low: FLOOR_Y, high: top, bevel: 0.028 });
    }
  }
  for (let c = 0; c < COURSES; c++) {
    corrStart.push(list.length);
    const n = CORR_N[c], top = barTop(c);
    const half = (Math.PI * corrR(c)) / n - GAP / 2;
    for (let k = 0; k < n; k++) {
      list.push({ kind: Kind.Slab, group: RINGS + c, idx: k, theta: (k * TAU) / n, R: corrR(c), half, thick: CORR_W / 2 - GAP / 2, H: (top - FLOOR_Y) * 1.15 + 0.4, low: FLOOR_Y, high: top, bevel: 0.02 });
    }
  }
  const dyn = list.length;
  const ring = (kind: Kind, r0: number, r1: number, n: number, y: number, H: number, bevel: number, twist = 0) => {
    const R = (r0 + r1) / 2;
    for (let k = 0; k < n; k++) {
      list.push({ kind, group: STATIC, idx: k, theta: ((k + twist) * TAU) / n, R, half: (Math.PI * R) / n - GAP / 2, thick: (r1 - r0) / 2 - GAP / 2, H, low: y, high: y, bevel });
    }
  };
  // Centre court: two rings of paving round a stepped dais.
  const inner = R0 - WALL_T / 2;
  ring(Kind.Paving, 3.16, inner, 24, FLOOR_Y, 0.8, 0.02, 0.5);
  ring(Kind.Paving, 2.24, 3.16, 16, FLOOR_Y, 0.8, 0.02);
  ring(Kind.Dais, 1.42, 2.24, 12, 0.05, 1.2, 0.03, 0.5);
  ring(Kind.Dais, 0.5, 1.42, 8, 0.24, 1.4, 0.035);
  // Terrace, then steps down into the lake.
  const s = lite ? 0.6 : 1;
  const even = (n: number) => Math.round((n * s) / 4) * 4;
  ring(Kind.Paving, MAZE_R, TERRACE_R, even(104), FLOOR_Y, 0.8, 0.025);
  ring(Kind.Paving, TERRACE_R, TERRACE_R + 0.75, even(76), FLOOR_Y - 0.34, 0.9, 0.03, 0.5);
  ring(Kind.Paving, TERRACE_R + 0.75, TERRACE_R + 1.55, even(80), FLOOR_Y - 0.72, 0.9, 0.03);
  ring(Kind.Paving, TERRACE_R + 1.55, TERRACE_R + 2.45, even(80), FLOOR_Y - 1.2, 1.6, 0.03, 0.5);
  // The avenue: pairs of standing stones out in the lake, along the sun's line, east and west.
  const pairs = [35.5, 43, 52, 63, 77];
  const h = [4.3, 4.7, 5.1, 5.6, 6.2];
  for (const side of [1, -1]) {
    pairs.forEach((x, p) => {
      for (const z of [-1, 1]) {
        const seed = p * 7 + (side + 1) * 3 + z;
        const j = Math.sin(seed * 12.9898) * 43758.5453, r = j - Math.floor(j);
        const px = side * x, pz = z * (3.1 + p * 0.16);
        list.push({
          kind: Kind.Stone, group: STATIC, idx: p, theta: Math.atan2(pz, px), R: Math.hypot(px, pz),
          half: 0.62 + 0.12 * r, thick: 0.95 + 0.2 * (1 - r), H: h[p] * (0.94 + 0.12 * r) + 3.2, low: h[p] * (0.94 + 0.12 * r), high: h[p], bevel: 0.13,
        });
      }
    });
  }
  const n = list.length;
  const b: Blocks = {
    n, dyn, ringStart, corrStart,
    kind: new Uint8Array(n), group: new Uint8Array(n), idx: new Uint16Array(n), theta: new Float32Array(n), R: new Float32Array(n),
    half: new Float32Array(n), thick: new Float32Array(n), H: new Float32Array(n), low: new Float32Array(n), high: new Float32Array(n),
    seed: new Float32Array(n), bevel: new Float32Array(n),
  };
  const rand = rng(77);
  list.forEach((q, i) => {
    b.kind[i] = q.kind; b.group[i] = q.group; b.idx[i] = q.idx; b.theta[i] = q.theta; b.R[i] = q.R; b.half[i] = q.half;
    b.thick[i] = q.thick; b.H[i] = q.H; b.low[i] = q.low; b.high[i] = q.high; b.bevel[i] = q.bevel; b.seed[i] = rand.f();
  });
  return b;
}
