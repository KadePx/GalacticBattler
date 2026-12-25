// Every sound on the page is made here from nothing: stone on stone, water, weather, animals, music.
// Plain arithmetic on arrays, so it runs in a worker while the picture is moving.
const TAU = Math.PI * 2, F = Float32Array;
export type Buf = Float32Array;
export interface Clip { name: string; sr: number; ch: Buf[] }

export class Rnd {
  private s: number;
  constructor(seed: number) { this.s = (Math.imul(seed + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0; }
  f() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  /** Bell curve, spread 1. */
  g() { return Math.sqrt(-2 * Math.log(1 - this.f())) * Math.cos(TAU * this.f()); }
  /** Waiting time with the given mean. */
  x(mean: number) { return -Math.log(1 - this.f()) * mean; }
}

// ------------------------------------------------------------------ building blocks
/** A dying tone; `bend` starts it that much sharp and lets it fall. With `wrap` it runs round the end of a loop. */
export function tone(y: Buf, sr: number, at: number, f: number, amp: number, t60: number, ph = 0, bend = 0, bendT = 0.03, wrap = false) {
  if (f > sr * 0.46) return;
  const N = y.length, i0 = Math.round(at * sr), n = Math.min(wrap ? N : N - i0, Math.ceil(t60 * 1.1 * sr)), k = Math.exp(-6.908 / (t60 * sr)), w = (TAU * f) / sr;
  if (bend) { let p = ph, a = amp, b = bend; const kb = Math.exp(-1 / (bendT * sr)); for (let i = 0; i < n; i++) { const j = i0 + i; y[wrap ? ((j % N) + N) % N : j] += a * Math.sin(p); p += w * (1 + b); b *= kb; a *= k; } return; }
  const c = 2 * k * Math.cos(w), d = k * k; let s1 = (amp * Math.sin(ph - w)) / k, s2 = (amp * Math.sin(ph - 2 * w)) / d;
  for (let i = 0; i < n; i++) { const s = c * s1 - d * s2; s2 = s1; s1 = s; const j = i0 + i; if (j >= 0) y[wrap ? j % N : j] += s; }
}
/** A puff of noise behind a closing filter. */
export function burst(y: Buf, sr: number, at: number, dur: number, f0: number, f1: number, amp: number, R: Rnd, soft = 0.0015) {
  const i0 = Math.round(at * sr), n = Math.min(y.length - i0, Math.ceil(dur * 5 * sr)); let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, e = Math.exp(-t / dur), f = f1 + (f0 - f1) * e, k = 1 - Math.exp((-TAU * f) / sr); a += (R.f() * 2 - 1 - a) * k; b += (a - b) * k; y[i0 + i] += b * amp * e * Math.min(1, t / soft) * Math.sqrt(3000 / (f + 200)); }
}
type Kind = 'lp' | 'hp' | 'bp';
/** Second-order filter, in place. For loops it runs once to settle first, so the seam cannot be heard. */
export function filt(y: Buf, sr: number, kind: Kind, f: number, q = 0.707, loop = false) {
  const w = (TAU * Math.min(f, sr * 0.45)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, a1 = (-2 * c) / a0, a2 = (1 - al) / a0; let b0: number, b1: number, b2: number;
  if (kind === 'lp') { b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; } else if (kind === 'hp') { b0 = b2 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; } else { b0 = al / a0; b1 = 0; b2 = -al / a0; }
  let z1 = 0, z2 = 0; const n = y.length;
  if (loop) for (let i = Math.max(0, n - Math.round(sr * 0.6)); i < n; i++) { const x = y[i], o = b0 * x + z1; z1 = b1 * x - a1 * o + z2; z2 = b2 * x - a2 * o; }
  for (let i = 0; i < n; i++) { const x = y[i], o = b0 * x + z1; z1 = b1 * x - a1 * o + z2; z2 = b2 * x - a2 * o; y[i] = o; }
  return y;
}
export function scale(y: Buf, k: number) { for (let i = 0; i < y.length; i++) y[i] *= k; return y; }
export const peak = (...c: Buf[]) => { let m = 1e-9; for (const y of c) for (let i = 0; i < y.length; i++) { const a = Math.abs(y[i]); if (a > m) m = a; } return m; };
export const rms = (y: Buf) => { let s = 0; for (let i = 0; i < y.length; i++) s += y[i] * y[i]; return Math.sqrt(s / y.length); };
/** Trim rumble, fade the tail, set the level. */
export function done(y: Buf, sr: number, level = 0.9, hp = 26) { filt(y, sr, 'hp', hp); const n = Math.min(y.length >> 1, Math.round(sr * 0.06)); for (let i = 0; i < n; i++) y[y.length - 1 - i] *= i / n; return scale(y, level / peak(y)); }
/** A smooth random line through n points that joins up with itself. */
export function wander(R: Rnd, n: number, len: number, lo: number, hi: number) { const p = Array.from({ length: n }, () => R.r(lo, hi)), o = new F(len); for (let i = 0; i < len; i++) { const x = (i / len) * n, k = Math.floor(x), f = x - k, u = f * f * (3 - 2 * f); o[i] = p[k % n] * (1 - u) + p[(k + 1) % n] * u; } return o; }
export function noise(R: Rnd, n: number) { const y = new F(n); for (let i = 0; i < n; i++) y[i] = R.f() * 2 - 1; return y; }
/** Noise that falls off by about 3 dB an octave and loops. */
export function pink(R: Rnd, n: number, sr: number) { const y = new F(n), w = noise(R, n); for (const [f, a] of [[40, 5.2], [160, 2.6], [640, 1.3], [2560, 0.65], [9000, 0.33]]) { const b = filt(filt(w.slice(), sr, 'lp', f * 2, 0.5, true), sr, 'hp', f * 0.5, 0.5, true); for (let i = 0; i < n; i++) y[i] += b[i] * a; } return y; }

// ------------------------------------------------------------------ stone
/** Tons of limestone coming to rest. Size about 1; larger is lower. */
function thud(R: Rnd, sr: number, size: number) {
  const y = new F(Math.round(sr * 1.5)), f0 = R.r(51, 60) / size;
  for (const [at, a] of [[0.002, 1], [R.r(0.014, 0.030), R.r(0.35, 0.6)], [R.r(0.045, 0.085), R.r(0.12, 0.28)]]) {
    tone(y, sr, at, f0, 1.0 * a, 0.50 * size, 0, 0.45, 0.022); tone(y, sr, at, f0 * R.r(1.52, 1.78), 0.46 * a, 0.32 * size, R.r(0, 1), 0.25, 0.02);
    for (let k = 0; k < 12; k++) { const f = ((92 + 760 * (k / 11) ** 1.7) * R.r(0.91, 1.1)) / Math.sqrt(size); tone(y, sr, at + R.r(0, 0.003), f, a * 0.36 * (100 / f) ** 0.55 * R.r(0.45, 1), 0.25 * (100 / f) ** 0.5 * size, R.r(0, TAU)); }
    burst(y, sr, at, 0.045, 1700, 240, 0.85 * a, R);
  }
  for (let i = 0; i < 34; i++) { const t = 0.02 + R.x(0.10), f = R.r(900, 4200); if (t < 1.2) tone(y, sr, t, f, 0.030 * R.f() ** 2 * Math.exp(-t * 4), R.r(0.006, 0.022), R.r(0, TAU)); }
  return done(y, sr);
}
/** A joint passing over a joint. */
function tick(R: Rnd, sr: number) {
  const y = new F(Math.round(sr * 0.42)), s = R.r(0.85, 1.2);
  for (const [at, a] of [[0.001, 1], [R.r(0.004, 0.012), R.r(0.3, 0.7)]]) {
    tone(y, sr, at, 128 * s, 0.75 * a, 0.13, 0, 0.3, 0.01);
    for (let k = 0; k < 9; k++) { const f = 250 * s * (1 + k * 0.62) * R.r(0.92, 1.08); tone(y, sr, at, f, a * 0.42 * (250 / f) ** 0.7 * R.r(0.4, 1), 0.085 * (250 / f) ** 0.45, R.r(0, TAU)); }
    burst(y, sr, at, 0.010, 4200, 900, 0.5 * a, R, 0.0005);
  }
  return done(y, sr, 0.9, 60);
}
/** A ring breaking free: catches quickening into a slide. */
function shift(R: Rnd, sr: number) {
  const y = new F(Math.round(sr * 1.3)); let t = 0.004, gap = R.r(0.10, 0.15), a = 1;
  while (t < 0.75) { const s = R.r(0.9, 1.3); tone(y, sr, t, 74 * s, 0.7 * a, 0.22, 0, 0.35, 0.015); for (let k = 0; k < 7; k++) { const f = 170 * s * (1 + k * 0.7) * R.r(0.9, 1.1); tone(y, sr, t, f, 0.32 * a * (170 / f) ** 0.6 * R.r(0.4, 1), 0.10 * (170 / f) ** 0.4, R.r(0, TAU)); } burst(y, sr, t, 0.02, 2600, 500, 0.4 * a, R); t += gap; gap *= R.r(0.62, 0.86); gap = Math.max(gap, 0.018); a *= 0.80; }
  return done(y, sr);
}
/** A ring locking into line: a latch, then the whole weight of it. */
function lock(R: Rnd, sr: number) {
  const y = new F(Math.round(sr * 2.4));
  for (let k = 0; k < 8; k++) { const f = 330 * (1 + k * 0.57) * R.r(0.95, 1.05); tone(y, sr, 0.002, f, 0.20 * (330 / f) ** 0.5, 0.11 * (330 / f) ** 0.4, R.r(0, TAU)); } burst(y, sr, 0.002, 0.012, 3800, 800, 0.28, R, 0.0006);
  const b = 0.058; tone(y, sr, b, 41, 1.0, 1.05, 0, 0.55, 0.03); tone(y, sr, b, 67, 0.62, 0.7, 0.4, 0.3, 0.02);
  for (let k = 0; k < 14; k++) { const f = (84 + 620 * (k / 13) ** 1.6) * R.r(0.93, 1.07); tone(y, sr, b + R.r(0, 0.004), f, 0.32 * (100 / f) ** 0.45 * R.r(0.5, 1), 0.42 * (100 / f) ** 0.4, R.r(0, TAU)); }
  burst(y, sr, b, 0.07, 1500, 180, 0.8, R); for (const [f, a, t] of [[196, 0.06, 1.3], [311, 0.05, 1.0], [523, 0.03, 0.7], [847, 0.018, 0.4]]) tone(y, sr, b, f * R.r(0.99, 1.01), a, t, R.r(0, TAU));
  return done(y, sr);
}
/** Stone sliding on stone, round and round. 0 the weight of it, 1 the face of it, 2 the grit. */
function grind(R: Rnd, sr: number, secs: number, kind: number) {
  const n = Math.round(secs * sr), x = new F(n), y = new F(n), slip = wander(R, Math.round(secs * [5, 7, 9][kind]), n, 0.25, 1), slow = wander(R, Math.round(secs * 1.2), n, 0.55, 1);
  const count = [700, 1500, 520][kind] * secs; for (let i = 0; i < count; i++) { const j = Math.floor(R.f() * n), g = R.g(); x[j] += g * Math.abs(g) * slip[j] * slip[j] * slow[j]; }
  const m = [11, 15, 13][kind], lo = [46, 170, 1150][kind], hi = [390, 1350, 4600][kind];
  for (let k = 0; k < m; k++) {
    const f = lo * (hi / lo) ** ((k + R.r(-0.3, 0.3)) / (m - 1)), t60 = [0.10, 0.030, 0.007][kind] * R.r(0.7, 1.4) * (lo / f) ** 0.35, r = Math.exp(-6.908 / (t60 * sr)), w = (TAU * f) / sr, a1 = 2 * r * Math.cos(w), a2 = -r * r, g = Math.sin(w) * (lo / f) ** [0.75, 0.55, 0.35][kind] * R.r(0.6, 1); let y1 = 0, y2 = 0;
    for (let i = n - Math.min(n, Math.round(sr * 0.5)); i < n; i++) { const o = x[i] + a1 * y1 + a2 * y2; y2 = y1; y1 = o; }
    for (let i = 0; i < n; i++) { const o = x[i] + a1 * y1 + a2 * y2; y2 = y1; y1 = o; y[i] += o * g; }
  }
  if (kind === 0) { const b = filt(filt(noise(R, n), sr, 'lp', 85, 0.7, true), sr, 'hp', 32, 0.7, true), k = (0.8 * rms(y)) / rms(b); for (let i = 0; i < n; i++) y[i] += b[i] * k * slow[i]; }
  const k = 0.16 / rms(y); for (let i = 0; i < n; i++) y[i] = 0.42 * Math.tanh((y[i] * k) / 0.42); // no single grain sticks out
  return y;
}
export const wide = (a: Buf, b: Buf): Buf[] => { const l = new F(a.length), r = new F(a.length); for (let i = 0; i < a.length; i++) { l[i] = a[i] * 0.9 + b[i] * 0.35; r[i] = b[i] * 0.9 + a[i] * 0.35; } return [l, r]; };

// ------------------------------------------------------------------ water: thousands of bubbles, each ringing at a pitch set by its size
/** r in millimetres. */
function bubble(y: Buf, sr: number, at: number, r: number, amp: number, R: Rnd, wrap = false) { const f = 3260 / r, m = r / 1000, d = 0.13 / m + 0.0072 * m ** -1.5, t60 = 6.908 / d; tone(y, sr, at, f, amp, Math.min(0.6, t60 * 1.6), 0, -0.10 * R.f() - 0.02, t60 * 0.8, wrap); }
const size = (R: Rnd, lo: number, hi: number, p: number) => (lo ** (1 - p) + R.f() * (hi ** (1 - p) - lo ** (1 - p))) ** (1 / (1 - p));
function splash(R: Rnd, sr: number, k: number) {
  const y = new F(Math.round(sr * (1.5 + 0.5 * k))); burst(y, sr, 0.004, 0.05 * k, 2400, 300, 0.10 * k, R, 0.012);
  const h = filt(noise(R, y.length), sr, 'bp', 3300, 0.6); for (let i = 0; i < h.length; i++) { const t = i / sr; y[i] += h[i] * 0.10 * Math.min(1, t / 0.05) * Math.exp(-t / (0.22 * k)); }
  const n = 420 * k; for (let i = 0; i < n; i++) { const t = 0.02 + R.x(0.26 * k), r = size(R, 0.55, 9 * k, 2.1); if (t < 1.4) bubble(y, sr, t, r, 0.055 * Math.sqrt(r) * R.f() * Math.exp(-t * 0.8), R); }
  return done(y, sr, 0.9, 90);
}
/** Water running off a rising wall. */
function pour(R: Rnd, sr: number, secs: number) {
  const n = Math.round(sr * secs), y = new F(n), e = wander(R, Math.round(secs * 3), n, 0.6, 1), h = filt(filt(noise(R, n), sr, 'hp', 1500, 0.6, true), sr, 'lp', 6500, 0.6, true); for (let i = 0; i < n; i++) y[i] = h[i] * 0.09 * e[i];
  for (let i = 0; i < 330 * secs; i++) { const r = size(R, 0.5, 6.5, 2.0); bubble(y, sr, R.f() * secs, r, 0.10 * Math.sqrt(r) * R.f(), R, true); }
  filt(y, sr, 'hp', 160, 0.7, true); return scale(y, 0.13 / rms(y));
}
/** The lake touching stone. */
function lap(R: Rnd, sr: number, secs: number) {
  const n = Math.round(sr * secs), y = new F(n), b = filt(filt(noise(R, n), sr, 'lp', 420, 0.6, true), sr, 'hp', 130, 0.6, true), c = filt(noise(R, n), sr, 'bp', 1300, 0.5, true), m = Math.round(secs / 0.92);
  for (let k = 0; k < m; k++) { const at = ((k + R.r(-0.3, 0.3)) / m) * secs, up = R.r(0.4, 0.9), dn = R.r(0.9, 1.7), a = R.r(0.15, 1), i0 = Math.round((at - up) * sr), len = Math.round((up + dn) * sr);
    for (let i = 0; i < len; i++) { const t = i / sr, e = t < up ? Math.sin((t / up) * Math.PI * 0.5) ** 2 : Math.exp((-(t - up) / dn) * 3.2) * (1 - (i / len) ** 4), j = (((i0 + i) % n) + n) % n; y[j] += (b[j] * 0.62 + c[j] * 0.07 * e) * e * a; }
    for (let i = 0; i < 15; i++) bubble(y, sr, (at + R.r(-0.05, 0.75) + secs) % secs, size(R, 2.6, 13, 1.6), 0.062 * a * R.f(), R, true); }
  return scale(y, 0.12 / rms(y));
}

// ------------------------------------------------------------------ living things, far off
type Note = [dur: number, f0: number, f1: number, bow: number, amp: number, gap: number];
function whistle(y: Buf, sr: number, at: number, notes: Note[], h2 = 0.10, vib = 0) {
  let t = at; for (const [d, f0, f1, bow, a, gap] of notes) { const n = Math.round(d * sr), i0 = Math.round(t * sr); let p = 0; for (let i = 0; i < n && i0 + i < y.length; i++) { const u = i / n, f = f0 + (f1 - f0) * u + bow * Math.sin(Math.PI * u) + vib * Math.sin(TAU * 27 * (i / sr)); p += (TAU * f) / sr; const e = Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.8; y[i0 + i] += a * e * (Math.sin(p) + h2 * Math.sin(2 * p + 0.6)); } t += d + gap; }
}
function bird(R: Rnd, sr: number, kind: number) {
  const y = new F(Math.round(sr * 2.4)), k = R.r(0.92, 1.1);
  if (kind === 0) { const N: Note[] = []; for (let i = 0; i < 6; i++) { const f = [2350, 2950, 2100, 3300, 2600, 1950][Math.floor(R.f() * 6)] * k; N.push([R.r(0.09, 0.26), f, f * R.r(0.82, 1.2), R.r(-420, 520), R.r(0.6, 1), R.r(0.03, 0.12)]); } whistle(y, sr, 0.02, N, 0.12); for (let i = 0; i < 12; i++) whistle(y, sr, 1.62 + i * 0.034, [[0.026, 4300 * k, 3600 * k, 0, 0.36 * Math.sin((i / 11) * Math.PI), 0]]); } // a thrush
  else if (kind === 1) { const n = 5 + Math.floor(R.f() * 3); for (let i = 0; i < n; i++) whistle(y, sr, 0.02 + i * 0.30, [[0.105, 4050 * k, 3950 * k, 60, 0.8, 0.028], [0.12, 3080 * k, 3020 * k, 40, 1, 0]], 0.05); } // a tit, sawing away
  else { let f = 5200 * k; const N: Note[] = []; for (let i = 0; i < 22; i++) { N.push([0.044, f, f * 0.80, 180, 0.35 + 0.65 * Math.sin((i / 21) * Math.PI), 0.016]); f *= 0.968; } whistle(y, sr, 0.02, N, 0.04); } // a willow warbler, falling
  return done(y, sr, 0.8, 500);
}
/** The call of a loon across the water at night. */
function loon(R: Rnd, sr: number, long: boolean) {
  const y = new F(Math.round(sr * 3.4)), k = R.r(0.96, 1.04), pts: [number, number][] = long ? [[0, 560], [0.42, 640], [0.62, 1010], [1.75, 1035], [1.95, 760], [2.7, 700]] : [[0, 600], [0.5, 690], [0.7, 940], [1.7, 905], [2.1, 850]], end = pts[pts.length - 1][0]; let p = 0;
  for (let i = 0; i < end * sr; i++) { const t = i / sr; let j = 0; while (t > pts[j + 1][0]) j++; const u = (t - pts[j][0]) / (pts[j + 1][0] - pts[j][0]), f = k * (pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u * u * (3 - 2 * u)) * (1 + 0.0035 * Math.sin(TAU * 5.4 * t)); p += (TAU * f) / sr; const e = Math.min(1, t / 0.16) * Math.min(1, (end - t) / 0.5); y[i] = e * e * (Math.sin(p) + 0.20 * Math.sin(2 * p) + 0.07 * Math.sin(3 * p)); }
  return done(y, sr, 0.8, 300);
}
function crickets(R: Rnd, sr: number, secs: number) {
  const n = Math.round(sr * secs), y = new F(n);
  for (let c = 0; c < 4; c++) { const f = R.r(3900, 4900), m = Math.round(secs * R.r(1.5, 2.7)), a = R.r(0.25, 1), ph = R.f(); for (let k = 0; k < m; k++) { const t0 = ((k + ph + R.r(-0.05, 0.05)) / m) * secs; for (let q = 0; q < 3 + (c & 1); q++) { const i0 = Math.round((t0 + q * 0.040) * sr), L = Math.round(0.026 * sr); for (let i = 0; i < L; i++) y[(((i0 + i) % n) + n) % n] += a * Math.sin(Math.PI * (i / L)) ** 1.5 * Math.sin((TAU * f * i) / sr); } } }
  return scale(y, 0.06 / rms(y));
}

// ------------------------------------------------------------------ notes
/** A bar of stone struck with felt. */
export function bar(R: Rnd, sr: number, f: number) {
  const y = new F(Math.round(sr * 3.2)), L = (293.66 / f) ** 0.45;
  for (const [m, a, t] of [[1, 1, 2.3], [2.756, 0.26, 0.95], [5.404, 0.085, 0.38], [8.933, 0.03, 0.16]]) { tone(y, sr, 0.001, f * m, a * 0.62, t * L, 0.3); tone(y, sr, 0.001, f * m * (1.0011 + 0.0006 * R.f()), a * 0.38, t * L * 0.9, 1.1); }
  tone(y, sr, 0.001, Math.min(150, f * 0.5), 0.22, 0.07); burst(y, sr, 0.001, 0.007, 2400, 500, 0.22, R, 0.001); const n = Math.round(sr * 0.0022); for (let i = 0; i < n; i++) y[i] *= i / n; return done(y, sr, 0.8, 60);
}
/** A glass bowl set singing. */
export function glass(sr: number, f: number) {
  const y = new F(Math.round(sr * 4.6)); for (const [m, a, t] of [[1, 1, 4.2], [2.32, 0.30, 2.6], [4.25, 0.12, 1.4], [6.63, 0.05, 0.7]]) { tone(y, sr, 0, f * m * 0.9994, a * 0.5, t); tone(y, sr, 0, f * m * 1.0007, a * 0.5, t * 0.93, 0.9); }
  const n = Math.round(sr * 0.014); for (let i = 0; i < n; i++) y[i] *= Math.sin((i / n) * Math.PI * 0.5) ** 2; return done(y, sr, 0.7, 80);
}
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let s = 2; s <= n; s <<= 1) { const h = s >> 1, a = TAU / s, wr = Math.cos(a), wi = Math.sin(a); for (let k = 0; k < h; k++) { const cr = Math.cos(a * k), ci = Math.sin(a * k); for (let i = k; i < n; i += s) { const j = i + h, xr = re[j] * cr - im[j] * ci, xi = re[j] * ci + im[j] * cr; re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi; } } void wr; void wi; }
}
/** A chord-playing choir in one loop: every partial is a soft hump of frequencies with random phases, so it shimmers and has no seam. */
export function pad(R: Rnd, sr: number, bits: number, f0: number, cents: number, amp: (h: number, f: number) => number): Buf[] {
  const n = 1 << bits, re = new Float64Array(n), im = new Float64Array(n), df = sr / n;
  for (let h = 1; h * f0 < sr * 0.42 && h < 48; h++) { const f = f0 * h, a = amp(h, f); if (a < 1e-4) continue; const w = (2 ** (cents / 1200) - 1) * f0 * h ** 0.85, k0 = Math.max(1, Math.floor((f - 3 * w) / df)), k1 = Math.ceil((f + 3 * w) / df); for (let k = k0; k <= k1; k++) { const x = (k * df - f) / w, m = (a * Math.exp(-x * x)) / Math.sqrt(w); for (const j of [k, n - k]) { const p = R.f() * TAU; re[j] += m * Math.cos(p); im[j] += m * Math.sin(p); } }
    const kc = Math.round(f / df), core = (1.7 * a) / Math.sqrt(df); for (const j of [kc, n - kc]) { const p = R.f() * TAU; re[j] += core * Math.cos(p); im[j] += core * Math.sin(p); } } // a steady voice in the middle of each hump
  fft(re, im); const l = F.from(re), r = F.from(im), k = 0.16 / Math.max(rms(l), rms(r)); return [scale(l, k), scale(r, k)];
}
const formant = (f: number, ...p: [number, number, number][]) => p.reduce((s, [c, w, a]) => s + a * Math.exp(-(((f - c) / w) ** 2)), 0);

// ------------------------------------------------------------------ space and big moments
/** The valley: stone close by, a long soft tail, and the mountains answering late. */
function valley(R: Rnd, sr: number, secs: number): Buf[] {
  return [0, 1].map(() => {
    const n = Math.round(sr * secs), y = new F(n), bands: [number, number, number, number][] = [[60, 260, 3.4, 0.17], [260, 900, 3.3, 0.40], [900, 3000, 2.2, 0.62], [3000, 9000, 1.1, 0.42]];
    for (const [lo, hi, t60, a] of bands) { const b = filt(filt(noise(R, n), sr, 'hp', lo, 0.6), sr, 'lp', hi, 0.6), g = a / rms(b); for (let i = 0; i < n; i++) { const t = i / sr, late = Math.exp(-(((t - 1.05) / 0.16) ** 2)) * 0.10 + Math.exp(-(((t - 1.82) / 0.26) ** 2)) * 0.05; y[i] += b[i] * g * (Math.exp((-6.908 * t) / t60) * Math.min(1, t / 0.035) + (hi < 1000 ? late : 0)); } }
    for (let i = 0; i < 16; i++) { const t = 0.006 + 0.09 * R.f() ** 1.3, j = Math.round(t * sr); y[j] += R.r(2, 6) * (R.f() < 0.5 ? -1 : 1) * Math.exp(-t * 14); }
    for (let i = 0; i < sr * 0.3; i++) y[n - 1 - i] *= i / (sr * 0.3); let e = 0; for (let i = 0; i < n; i++) e += y[i] * y[i]; return scale(y, 1 / Math.sqrt(e));
  });
}
function whoosh(R: Rnd, sr: number): Buf[] {
  return [0, 1].map((c) => { const n = Math.round(sr * 4.2), y = new F(n); let lo = 0, bp = 0; for (let i = 0; i < n; i++) { const t = i / sr, e = t < 0.85 ? (t / 0.85) ** 2.4 : Math.exp(-(t - 0.85) / 0.85), f = t < 0.85 ? 170 + 1700 * (t / 0.85) ** 2 : 260 + 1610 * Math.exp(-(t - 0.85) / 0.42), g = 2 * Math.sin((Math.PI * f) / sr), hp = R.f() * 2 - 1 - lo - 0.75 * bp; bp += g * hp; lo += g * bp; y[i] = (bp * 0.8 + lo * 0.45) * e * (1 + 0.12 * Math.sin(TAU * (5 + c) * t)); } return done(y, sr, 0.8, 50); });
}
export function boom(sr: number) { const y = new F(Math.round(sr * 3.2)); let p = 0, p2 = 0; for (let i = 0; i < y.length; i++) { const t = i / sr, f = 31 + 38 * Math.exp(-t / 0.16); p += (TAU * f) / sr; p2 += (TAU * f * 2.01) / sr; y[i] = Math.min(1, t / 0.012) * (Math.exp(-t / 0.75) * Math.sin(p) + 0.32 * Math.exp(-t / 0.34) * Math.sin(p2)); } return done(y, sr, 0.9, 24); }
function plip(R: Rnd, sr: number) { const y = new F(Math.round(sr * 0.7)); bubble(y, sr, 0.004, R.r(2.6, 3.6), 0.9, R); tone(y, sr, 0.055, R.r(720, 860), 0.8, 0.16, 0, -0.38, 0.045); bubble(y, sr, 0.12, R.r(1.6, 2.2), 0.3, R); burst(y, sr, 0.002, 0.006, 5000, 1200, 0.10, R); return done(y, sr, 0.8, 150); }

/** Everything, most needed first. */
export function* everything(sr: number, light = false): Generator<Clip> {
  const lo = Math.min(sr, 32000), one = (name: string, y: Buf, r = sr): Clip => ({ name, sr: r, ch: [y] }), two = (name: string, ch: Buf[], r = sr): Clip => ({ name, sr: r, ch }), bits = light ? 16 : 17;
  const R = (n: number) => new Rnd(n * 7919);
  yield two('valley', valley(R(1), sr, light ? 2.6 : 3.8));
  yield two('padLow', pad(R(2), lo, bits, 73.416, 38, (h, f) => h ** -1.35 * (h & 1 ? 1 : 0.7) * Math.exp(-f / 900)), lo);
  yield two('padMid', pad(R(3), lo, bits, 220, 34, (h, f) => h ** -1.7 * Math.exp(-f / 1500)), lo);
  yield two('padHigh', pad(R(4), lo, bits, 440, 26, (h, f) => h ** -2.3 * Math.exp(-f / 3200)), lo);
  yield two('pink', [pink(R(5), Math.round(lo * 5.5), lo), pink(R(6), Math.round(lo * 5.5), lo)].map((y) => scale(y, 0.12 / rms(y))), lo);
  for (let i = 0; i < 3; i++) { yield two(`grind${i}`, wide(grind(R(10 + i), sr, 4.3 + i * 0.7, i), grind(R(20 + i), sr, 4.3 + i * 0.7, i))); yield one('thud', thud(R(30 + i), sr, 0.8 + i * 0.25)); yield one('tick', tick(R(40 + i), sr)); yield one('shift', shift(R(50 + i), sr)); }
  yield two('pour', wide(pour(R(60), sr, 4.7), pour(R(61), sr, 4.7))); yield two('lap', wide(lap(R(62), lo, 11), lap(R(63), lo, 11)), lo);
  yield one('bar', bar(R(70), sr, 146.83)); yield one('bar', bar(R(71), sr, 293.66)); yield one('bar', bar(R(72), sr, 587.33)); yield one('glass', glass(sr, 587.33)); yield one('plip', plip(R(73), sr)); yield one('plip', plip(R(74), sr));
  yield two('choir', pad(R(80), lo, bits, 220, 22, (h, f) => h ** -0.7 * formant(f, [330, 160, 1], [820, 170, 0.36], [2350, 420, 0.05])), lo);
  for (let i = 0; i < 3; i++) { yield one('splash', splash(R(90 + i), sr, 0.75 + i * 0.3)); yield one('lock', lock(R(100 + i), sr)); yield one('bird', bird(R(110 + i), lo, i), lo); }
  yield two('crickets', [crickets(R(120), lo, 5.1), crickets(R(121), lo, 5.1)], lo); yield one('boom', boom(lo), lo); yield two('whoosh', whoosh(R(122), lo), lo);
  for (let i = 3; i < 6; i++) { yield one('thud', thud(R(30 + i), sr, 0.7 + (i - 3) * 0.3)); yield one('tick', tick(R(40 + i), sr)); yield one('bird', bird(R(110 + i), lo, i - 3), lo); }
  yield one('loon', loon(R(130), lo, true), lo); yield one('loon', loon(R(131), lo, false), lo);
}
