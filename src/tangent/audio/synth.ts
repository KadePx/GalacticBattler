// Every sound on the page is worked out here from nothing: balls on balls, a bowl that rings, beads by the thousand, notes, a room.
import { type Buf, type Clip, Rnd, bar, boom, burst, done, filt, glass, noise, pad, pink, rms, scale, tone, wander, wide } from '../../labyrinth/audio/synth';

const TAU = Math.PI * 2, F = Float32Array;
const make = (sr: number, secs: number) => new F(Math.round(sr * secs));

// ------------------------------------------------------------------ one ball meets another
/** Two hard things touch for a fraction of a millisecond: a push and a pull. */
function knock(y: Buf, sr: number, at: number, ms: number, amp: number) { const n = Math.max(3, Math.round((ms / 500) * sr)), i0 = Math.round(at * sr); for (let i = 0; i < n && i0 + i < y.length; i++) { const u = i / n; y[i0 + i] += amp * Math.sin(TAU * u) * Math.sin(Math.PI * u) * 1.3; } }
/** Everything that is set ringing by it: frequency, how loud, how long (seconds to a thousandth). */
function modes(y: Buf, sr: number, at: number, R: Rnd, l: number[][], loose = 0.05) { for (const [f, a, t] of l) tone(y, sr, at, f * R.r(1 - loose, 1 + loose), a * R.r(0.7, 1), t * R.r(0.85, 1.15), R.r(0, TAU)); }
/** Glazed clay, marble, stone. */
function clack(R: Rnd, sr: number) { const y = make(sr, 0.4); knock(y, sr, 0.001, 0.30, 0.9); modes(y, sr, 0.0012, R, [[960, 0.42, 0.046], [1530, 0.40, 0.036], [2270, 0.30, 0.028], [3240, 0.20, 0.020], [4600, 0.10, 0.014]]); tone(y, sr, 0.001, 215 * R.r(0.93, 1.07), 0.42, 0.060, 0, 0.2, 0.01); burst(y, sr, 0.001, 0.003, 5200, 1500, 0.10, R, 0.0003); return done(y, sr, 0.9, 70); }
/** Turned wood. */
function tock(R: Rnd, sr: number) { const y = make(sr, 0.5); knock(y, sr, 0.001, 0.55, 0.55); modes(y, sr, 0.0012, R, [[545, 0.60, 0.090], [905, 0.46, 0.066], [1460, 0.30, 0.044], [2230, 0.16, 0.030], [3080, 0.08, 0.020]]); tone(y, sr, 0.001, 236 * R.r(0.94, 1.06), 0.36, 0.075); return done(y, sr, 0.9, 70); }
/** Brass and silver. */
function ding(R: Rnd, sr: number) { const y = make(sr, 1.5); knock(y, sr, 0.001, 0.26, 0.62); for (const d of [0.9988, 1.0013]) modes(y, sr, 0.0012, R, [[1720 * d, 0.13, 1.1], [2790 * d, 0.13, 0.80], [4230 * d, 0.09, 0.52], [5930 * d, 0.045, 0.30], [7900 * d, 0.02, 0.18]], 0.0004); tone(y, sr, 0.001, 226, 0.34, 0.055, 0, 0.2, 0.01); return done(y, sr, 0.85, 80); }
/** Glass. */
function tink(R: Rnd, sr: number) { const y = make(sr, 0.7); knock(y, sr, 0.001, 0.20, 0.72); modes(y, sr, 0.0012, R, [[2320, 0.24, 0.24], [3790, 0.22, 0.17], [5620, 0.13, 0.11], [7900, 0.06, 0.07]], 0.03); tone(y, sr, 0.001, 250, 0.22, 0.045); return done(y, sr, 0.85, 90); }
/** Felt, wax, chalky paint. */
function thup(R: Rnd, sr: number) { const y = make(sr, 0.45); tone(y, sr, 0.002, 158 * R.r(0.94, 1.06), 0.95, 0.090, 0, 0.4, 0.014); tone(y, sr, 0.002, 287 * R.r(0.94, 1.06), 0.32, 0.055, 0.6, 0.2, 0.01); burst(y, sr, 0.001, 0.010, 1500, 260, 0.42, R, 0.001); return done(filt(y, sr, 'lp', 2300, 0.6), sr, 0.9, 60); }
/** The bowl itself, struck while there is still room in it. Not quite round, so every note of it is two that beat. */
function bowl(R: Rnd, sr: number) { const y = make(sr, 2.2); knock(y, sr, 0.001, 0.5, 0.25); for (const [d, a] of [[1, 1], [1.013, 0.8]]) modes(y, sr, 0.0015, R, [[228 * d, 0.46 * a, 1.7], [521 * d, 0.30 * a, 1.15], [892 * d, 0.20 * a, 0.70], [1341 * d, 0.12 * a, 0.44], [1880 * d, 0.06 * a, 0.28]], 0.001); return done(y, sr, 0.8, 60); }

// ------------------------------------------------------------------ very many of them
/** Beads raining on beads, round and round: so many a second, ringing between these pitches. */
function beads(R: Rnd, sr: number, secs: number, per: number, lo: number, hi: number, t60: number, sing: number) {
  const n = Math.round(sr * secs), y = new F(n), e = wander(R, Math.round(secs * 2.5), n, 0.72, 1);
  for (let i = 0; i < per * secs; i++) { const t = R.f() * secs, f = lo * (hi / lo) ** R.f(), a = (0.15 + R.f() ** 4) * (lo / f) ** 0.35 * e[Math.floor(t * sr)]; tone(y, sr, t, f, a, t60 * (lo / f) ** 0.6, R.r(0, TAU), 0, 0, true); tone(y, sr, t, f * R.r(1.4, 1.75), a * 0.5, t60 * 0.6 * (lo / f) ** 0.6, R.r(0, TAU), 0, 0, true); if (R.f() < sing) tone(y, sr, t, f * R.r(0.7, 1), a * 0.10, 0.16, R.r(0, TAU), 0, 0, true); }
  filt(y, sr, 'lp', 10500, 0.6, true); filt(y, sr, 'hp', lo * 0.45, 0.6, true); const k = 0.13 / rms(y); for (let i = 0; i < n; i++) y[i] = 0.5 * Math.tanh((y[i] * k) / 0.5); return y;
}
/** Heavy balls rolling round each other in a clay bowl. */
function roll(R: Rnd, sr: number, secs: number) {
  const n = Math.round(sr * secs), x = new F(n), y = new F(n), e = [1, 2, 3].map((k) => wander(R, Math.round(secs * (1.1 + k * 0.5)), n, 0.15, 1));
  for (let i = 0; i < 420 * secs; i++) { const j = Math.floor(R.f() * n), g = R.g() * e[i % 3][j] ** 2, w = Math.round(sr * 0.0011); for (let k = 0; k < w; k++) x[(j + k) % n] += g * Math.sin((Math.PI * k) / w); }
  for (const [f, t60, a] of [[118, 0.20, 1], [228, 0.16, 0.8], [361, 0.11, 0.55], [521, 0.10, 0.5], [892, 0.06, 0.34], [1341, 0.04, 0.22], [1980, 0.025, 0.14]]) { const r = Math.exp(-6.908 / (t60 * sr)), w = (TAU * f) / sr, a1 = 2 * r * Math.cos(w), a2 = -r * r, g = Math.sin(w) * a; let y1 = 0, y2 = 0; for (let i = n - Math.round(sr * 0.4); i < n; i++) { const o = x[i] + a1 * y1 + a2 * y2; y2 = y1; y1 = o; } for (let i = 0; i < n; i++) { const o = x[i] + a1 * y1 + a2 * y2; y2 = y1; y1 = o; y[i] += o * g; } }
  return scale(y, 0.15 / rms(y));
}
/** The lid drawing back over two and a half seconds: fired clay on fired clay. */
function slide(R: Rnd, sr: number) {
  const y = make(sr, 2.9), n = y.length, a = filt(noise(R, n), sr, 'bp', 1150, 0.8), b = filt(noise(R, n), sr, 'bp', 2700, 0.9), c = filt(noise(R, n), sr, 'lp', 260, 0.7), e = wander(R, 34, n, 0.45, 1);
  for (let i = 0; i < n; i++) { const u = Math.min(1, i / (2.5 * sr)), v = Math.min(1, 30 * u * u * (1 - u) * (1 - u) * 0.62); y[i] = (a[i] * 0.55 + b[i] * 0.26 * v + c[i] * 0.9) * v * e[i]; }
  for (let i = 0; i < 260; i++) { const u = R.f(), v = 16 * (u * (1 - u)) ** 2; tone(y, sr, u * 2.5, R.r(900, 4200), 0.05 * v * R.f() ** 2, R.r(0.006, 0.02), R.r(0, TAU)); }
  return done(y, sr, 0.8, 60);
}
/** Air moved aside by something large: comes and goes in three seconds. */
function swell(R: Rnd, sr: number) { const y = make(sr, 3.2), n = y.length; let lo = 0, bp = 0; for (let i = 0; i < n; i++) { const u = i / n, e = Math.sin(Math.PI * u) ** 2.2, f = 150 + 620 * e, g = 2 * Math.sin((Math.PI * f) / sr), hp = R.f() * 2 - 1 - lo - 0.85 * bp; bp += g * hp; lo += g * bp; y[i] = (bp * 0.7 + lo * 0.55) * e; } return done(filt(y, sr, 'lp', 1500, 0.6), sr, 0.8, 45); }

// ------------------------------------------------------------------ notes
/** A rosewood bar over a tube. */
function marimba(R: Rnd, sr: number, f: number) { const y = make(sr, 2.4), L = (220 / f) ** 0.55; for (const [m, a, t] of [[1, 1, 1.7], [3.98, 0.20, 0.42], [9.9, 0.055, 0.12]]) { tone(y, sr, 0.001, f * m, a * 0.6, t * L, 0.4); tone(y, sr, 0.001, f * m * 1.0009, a * 0.4, t * L * 0.9, 1.3); } burst(y, sr, 0.001, 0.005, 2300, 450, 0.16, R, 0.0008); tone(y, sr, 0.001, Math.min(170, f * 0.5), 0.14, 0.06); soften(y, sr, 0.0018); return done(y, sr, 0.8, 50); }
/** A little brass bell, or a vibraphone, depending on how high. */
function bell(R: Rnd, sr: number, f: number) { const y = make(sr, 4.4), L = (440 / f) ** 0.35; for (const [m, a, t] of [[1, 1, 4.0], [2.0, 0.10, 2.2], [2.76, 0.12, 1.5], [4.07, 0.16, 1.1], [5.42, 0.06, 0.6], [9.1, 0.03, 0.2]]) { tone(y, sr, 0.001, f * m * 0.9992, a * 0.5, t * L, R.r(0, 1)); tone(y, sr, 0.001, f * m * 1.0009, a * 0.5, t * L * 0.93, R.r(0, 1)); } soften(y, sr, 0.0022); return done(y, sr, 0.72, 60); }
/** A felt hammer on a short string. */
function felt(R: Rnd, sr: number, f: number) { const y = make(sr, 2.6), L = (220 / f) ** 0.5; for (let h = 1; h < 8; h++) { const g = f * h * (1 + 0.0004 * h * h), a = h ** -1.9 * Math.exp((-f * h) / 2600); tone(y, sr, 0.001, g * 0.9996, a * 0.5, (2.0 * L) / h ** 0.7, 0.2); tone(y, sr, 0.001, g * 1.0007, a * 0.5, (1.7 * L) / h ** 0.7, 0.7); } burst(y, sr, 0.001, 0.012, 700, 200, 0.10, R, 0.003); soften(y, sr, 0.007); return done(y, sr, 0.8, 50); }
const soften = (y: Buf, sr: number, secs: number) => { const n = Math.round(sr * secs); for (let i = 0; i < n; i++) y[i] *= Math.sin((i / n) * Math.PI * 0.5) ** 2; };
/** The whole bowl as a bell, struck by the one ball that is left. */
function gong(sr: number, f: number) { const y = make(sr, 9); for (const [m, a, t] of [[1, 1, 9], [2.0, 0.42, 7], [2.71, 0.40, 6], [4.02, 0.16, 4], [5.13, 0.15, 3], [8.2, 0.05, 1.5]]) { tone(y, sr, 0, f * m * 0.9985, a * 0.5, t, 0.2); tone(y, sr, 0, f * m * 1.0018, a * 0.5, t * 0.95, 0.9); } soften(y, sr, 0.010); return done(y, sr, 0.8, 30); }

// ------------------------------------------------------------------ the room
/** A round room of bare plaster under a dome: a cluster of close walls, then a warm even tail. */
function room(R: Rnd, sr: number, secs: number): Buf[] {
  return [0, 1].map(() => {
    const n = Math.round(sr * secs), y = new F(n);
    for (const [lo, hi, t60, a] of [[70, 260, 1.7, 0.16], [260, 900, 2.2, 0.42], [900, 3000, 1.75, 0.60], [3000, 8500, 0.95, 0.40]]) { const b = filt(filt(noise(R, n), sr, 'hp', lo, 0.6), sr, 'lp', hi, 0.6), g = a / rms(b); for (let i = 0; i < n; i++) { const t = i / sr; y[i] += b[i] * g * Math.exp((-6.908 * t) / t60) * Math.min(1, t / 0.022); } }
    for (let i = 0; i < 22; i++) { const t = 0.009 + 0.055 * R.f() ** 1.2, j = Math.round(t * sr); y[j] += R.r(2, 5) * (R.f() < 0.5 ? -1 : 1) * Math.exp(-t * 22); }
    for (let i = 0; i < sr * 0.25; i++) y[n - 1 - i] *= i / (sr * 0.25); let e = 0; for (let i = 0; i < n; i++) e += y[i] * y[i]; return scale(y, 1 / Math.sqrt(e));
  });
}

/** The pitch each note was made at; the player bends the nearest one to what it needs. */
export const BASES = [110, 293.66, 783.99, 1760];
/** Everything, most needed first. */
export function* everything(sr: number, light = false): Generator<Clip> {
  const lo = Math.min(sr, 32000), one = (name: string, y: Buf, r = sr): Clip => ({ name, sr: r, ch: [y] }), two = (name: string, ch: Buf[], r = sr): Clip => ({ name, sr: r, ch }), bits = light ? 16 : 17, R = (n: number) => new Rnd(n * 6151);
  yield two('room', room(R(1), sr, light ? 1.8 : 2.6));
  for (let i = 0; i < 2; i++) { yield one('clack', clack(R(10 + i), sr)); yield one('tock', tock(R(20 + i), sr)); yield one('ding', ding(R(30 + i), sr)); yield one('tink', tink(R(40 + i), sr)); yield one('thup', thup(R(50 + i), sr)); yield one('bowl', bowl(R(60 + i), sr)); }
  for (let i = 0; i < BASES.length; i++) { const f = BASES[i]; yield one('clay', bar(R(70 + i), sr, f)); yield one('wood', marimba(R(75 + i), sr, f)); yield one('bell', bell(R(80 + i), sr, f)); yield one('glass', glass(sr, f)); yield one('felt', felt(R(85 + i), sr, f)); }
  yield two('padLow', pad(R(2), lo, bits, 73.416, 34, (h, f) => h ** -1.35 * (h & 1 ? 1 : 0.7) * Math.exp(-f / 900)), lo); yield two('padMid', pad(R(3), lo, bits, 220, 30, (h, f) => h ** -1.8 * Math.exp(-f / 1400)), lo); yield two('padHigh', pad(R(4), lo, bits, 440, 24, (h, f) => h ** -2.4 * Math.exp(-f / 3000)), lo);
  yield two('slide', [slide(R(5), sr), slide(R(6), sr)]);
  yield two('beads0', wide(beads(R(100), sr, 5.3, 34, 780, 2700, 0.040, 0.10), beads(R(101), sr, 5.3, 34, 780, 2700, 0.040, 0.10))); yield two('beads1', wide(beads(R(102), sr, 4.7, 150, 1900, 5600, 0.018, 0.06), beads(R(103), sr, 4.7, 150, 1900, 5600, 0.018, 0.06))); yield two('beads2', wide(beads(R(104), sr, 4.1, light ? 700 : 1100, 3600, 9800, 0.006, 0.01), beads(R(105), sr, 4.1, light ? 700 : 1100, 3600, 9800, 0.006, 0.01)));
  yield two('roll', wide(roll(R(110), lo, 7.3), roll(R(111), lo, 7.3)), lo); yield two('air', [pink(R(7), Math.round(lo * 5.5), lo), pink(R(8), Math.round(lo * 5.5), lo)].map((y) => scale(y, 0.12 / rms(y))), lo);
  yield two('swell', [swell(R(112), lo), swell(R(113), lo)], lo); yield one('boom', boom(lo), lo); yield one('gong', gong(lo, 73.416), lo);
  for (let i = 2; i < 5; i++) { yield one('clack', clack(R(10 + i), sr)); yield one('tock', tock(R(20 + i), sr)); yield one('ding', ding(R(30 + i), sr)); yield one('tink', tink(R(40 + i), sr)); yield one('thup', thup(R(50 + i), sr)); yield one('bowl', bowl(R(60 + i), sr)); }
}
