// Turns a surveyed land into what the paper needs: one smooth height field measured in paper levels,
// tidy climates, and rivers as smooth lines. Runs ahead of time, never in the page.
import { chamfer, tent, wide } from '../grid';
import type { Survey } from '../land/survey';
import { GRAIN } from '../file';
import { drawn, softLakes, waterField, WS } from '../maps';
import { at, chaikin, clamp, F, FH, fieldAt, FW, H, lerp, MG, rng, setField, ss, W } from '../paper';
import type { Bed, Pt } from '../types';

type F32 = Float32Array; type U8 = Uint8Array;
export let land: Survey;
export const setLand = (s: Survey): void => { land = s; };
/** Everything is planned on numbers rounded the way the land file keeps them, so what is planned fits what is drawn. */
export const grain = (v: number, steps = GRAIN): number => Math.round(v * steps) / steps;

// ---------- the height field ----------
const STEP = [0, 38, 105, 190, 290, 400, 520, 650, 790, 945, 1115, 1300, 1500, 1720, 1960, 2220, 2500, 2800], SEA = [0, 3.5, 9, 18, 32, 52, 80, 120, 400];
const cont = (T: number[], v: number) => { let i = 0; while (i < T.length - 2 && v >= T[i + 1]) i++; return i + clamp((v - T[i]) / (T[i + 1] - T[i]), 0, 0.999); };
const lev = (m: number) => (m < 38 ? 0.5 + m / 76 : cont(STEP, m));
/** Signed distance to the shore; inland is positive. */
let coast: F32;
export const shore = (x: number, y: number): number => at(coast, FW, FH, x + MG, y + MG);
/** A place that needs level ground, and how far it reaches. firm: on a narrow shore the land is built out for it, so that a railway never ends in the air. */
export interface Flat { x: number; y: number; r: number; firm?: boolean }
/** Works out the field. */
export function makeField(flat: Flat[] = []): void {
  const { hM, dep } = land;
  const n = FW * FH, dry = new Uint8Array(n), sea = new Uint8Array(n).fill(1), lv = new Float32Array(n), m = new Float32Array(n), dd = new Float32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const h = hM[y * W + x], i = (y + MG) * FW + x + MG; if (h >= 0) { dry[i] = 1; sea[i] = 0; m[i] = 1; lv[i] = lev(h); } }
  for (const q of flat) if (q.firm) for (let y = Math.ceil(q.y - 4); y <= q.y + 4; y++) for (let x = Math.ceil(q.x - 4); x <= q.x + 4; x++) { const i = (y + MG) * FW + x + MG; if (!dry[i] && Math.hypot(x - q.x, y - q.y) < 4) { dry[i] = 1; sea[i] = 0; m[i] = 1; lv[i] = 0.5; } }
  const din = chamfer(sea, FW, FH), dout = chamfer(dry, FW, FH), raw = new Float32Array(n); for (let i = 0; i < n; i++) raw[i] = clamp(dry[i] ? din[i] - 0.5 : 0.5 - dout[i], -24, 24); coast = tent(raw, FW, FH, 3);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const gx = x - MG, gy = y - MG, qx = clamp(gx, 0, W - 1), qy = clamp(gy, 0, H - 1), i = y * FW + x; dd[i] = dep[qy * W + qx] / 2 + Math.hypot(gx - qx, gy - qy); }
  const far = tent(dd, FW, FH, 4);
  // keep ridges and valleys where the ground is steep, calm the plains so they cut into clean curves
  const near = (k: (a: F32, w: number, h: number) => F32) => { const a = k(lv.map((v, i) => v * m[i]), FW, FH), b = k(m, FW, FH); for (let i = 0; i < n; i++) a[i] = b[i] > 0.02 ? a[i] / b[i] : 0.5; return a; };
  const a1 = near((a, w, h) => tent(a, w, h, 2)), a2 = near((a, w, h) => wide(a, w, h, 6)), rel = new Float32Array(n);
  for (let y = 1; y < FH - 1; y++) for (let x = 1; x < FW - 1; x++) { const i = y * FW + x; if (dry[i]) rel[i] = Math.hypot(a2[i + 1] - a2[i - 1], a2[i + FW] - a2[i - FW]) / 2; }
  const rl = wide(rel, FW, FH, 3); setField(new Float32Array(n));
  const body = new Float32Array(n); for (let i = 0; i < n; i++) body[i] = lerp(a2[i], a1[i], ss(0.03, 0.11, rl[i]));
  // towns and mines stand on level sheets
  for (const q of flat) { const cx = q.x + MG, cy = q.y + MG, f0 = at(body, FW, FH, cx, cy), L = Math.max(0, Math.floor(f0 + 0.3) - 1) + 0.74, flatF = Math.abs(L + 1 - f0) < Math.abs(L - f0) ? L + 1 : L, R = q.r * 2.1; for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(FH - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(FW - 1, cx + R); x++) { const i = y * FW + x; if (dry[i]) body[i] = lerp(flatF, body[i], ss(q.r, R, Math.hypot(x - cx, y - cy))); } }
  // the deeper the sea, the longer and calmer its curves
  const r0 = rng(77), G = new Float32Array(1024).map(r0), nz = (x: number, y: number) => { const X = Math.floor(x), Y = Math.floor(y), a = ss(0, 1, x - X), b = ss(0, 1, y - Y), q = (i: number, j: number) => G[((j & 31) << 5) | (i & 31)]; return lerp(lerp(q(X, Y), q(X + 1, Y), a), lerp(q(X, Y + 1), q(X + 1, Y + 1), a), b); };
  const hw = FW / 2, hh = FH / 2, s0 = new Float32Array(hw * hh); for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const i = y * FW + x, c = coast[i]; if (c > 0) F[i] = Math.min(body[i], 0.28 * c + 0.55 * Math.max(0, c - 1.8)); else { const d = lerp(-c, Math.max(far[i], 3), ss(2, 12, -c)); F[i] = -cont(SEA, Math.max(0, d + (nz(x * 0.021, y * 0.021) - 0.5) * Math.min(26, d * 0.7) * ss(6, 30, d))); s0[(y >> 1) * hw + (x >> 1)] += F[i] / 4; } }
  const w1 = wide(s0, hw, hh, 2), w2 = wide(s0, hw, hh, 6), w3 = wide(s0, hw, hh, 13);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const i = y * FW + x, v = F[i]; if (v > -0.8) continue; const q = (a: F32) => at(a, hw, hh, x / 2 - 0.25, y / 2 - 0.25); F[i] = lerp(lerp(lerp(v, q(w1), ss(0.8, 2, -v)), q(w2), ss(2, 3.6, -v)), q(w3), ss(3.6, 5.4, -v)); }
  for (let i = 0; i < n; i++) F[i] = grain(F[i]);
  // no scraps in the open sea: a patch of sheet hardly bigger than a ship, or a hole that small, goes the way of what lies round it
  const seen = new Uint8Array(n); for (let i = 0; i < n; i++) {
    if (seen[i] || F[i] >= 0) continue; const l = Math.floor(F[i]), q = [i]; let up = 0, down = 0, shore = 0; seen[i] = 1;
    for (let k = 0; k < q.length; k++) { const c = q[k], x = c % FW; for (const j of [x ? c - 1 : -1, x < FW - 1 ? c + 1 : -1, c - FW, c + FW]) { if (j < 0 || j >= n) continue; const m = Math.floor(F[j]); if (F[j] >= 0) shore++; else if (m > l) up++; else if (m < l) down++; else if (!seen[j]) { seen[j] = 1; q.push(j); } } }
    if (q.length < 90 && !shore && !(up && down)) for (const c of q) F[c] = grain(up ? l + 1.03 : l - 0.03);
  }
}

// ---------- climates as sheets ----------
// 0 sea, 1 ice, 2 tundra, 3 boreal, 4 cold steppe, 5 temperate, 6 rainy forest, 7 grass, 8 steppe, 9 cold desert, 10 shrub, 11 subtropical, 12 savanna, 13 desert, 14 monsoon, 15 rainforest, 16 wetland, 17 rock, 18 lake
/** The tidied climate of every cell, and the channel each climate is drawn in (see climateMaps). */
export let clim: U8, channel: Int8Array;
export function makeClimates(): void {
  const { bio, hM } = land, n = W * H, on = new Uint8Array(n), cnt = new Uint8Array(19); const b = Uint8Array.from(bio);
  // borders wander a little, so no climate ends in a straight line; snow and rock stay where the height puts them
  { const r = rng(58), G = new Float32Array(1024).map(r), nz = (x: number, y: number) => { const X = Math.floor(x), Y = Math.floor(y), a = ss(0, 1, x - X), c = ss(0, 1, y - Y), q = (i: number, j: number) => G[((j & 31) << 5) | (i & 31)]; return lerp(lerp(q(X, Y), q(X + 1, Y), a), lerp(q(X, Y + 1), q(X + 1, Y + 1), a), c) - 0.5; }, fix = (k: number) => k < 3 || k > 16;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (hM[i] < 0 || fix(bio[i])) continue; const u = x + nz(x * 0.05, y * 0.05) * 32 + nz(x * 0.13 + 9, y * 0.13) * 11, v = y + nz(x * 0.05 + 17, y * 0.05 + 5) * 32 + nz(x * 0.13, y * 0.13 + 13) * 11, j = clamp(Math.round(v), 0, H - 1) * W + clamp(Math.round(u), 0, W - 1); if (hM[j] >= 0 && !fix(bio[j])) b[i] = bio[j]; } }
  for (let i = 0; i < n; i++) { on[i] = hM[i] >= 0 && b[i] !== 18 ? 1 : 0; if (b[i] === 18) b[i] = 0; }
  const grow = (times: number) => { for (let t = 0; t < times; t++) { const o = on.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (o[i]) continue; const j = o[i - 1] ? i - 1 : o[i + 1] ? i + 1 : o[i - W] ? i - W : o[i + W] ? i + W : -1; if (j >= 0) { b[i] = b[j]; on[i] = 1; } } } };
  grow(8); // lakes and the shore take the climate beside them
  for (let t = 0; t < 3; t++) { const s = b.slice(); for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; if (!on[i]) continue; const c = s[i]; if (s[i - 1] === c && s[i + 1] === c && s[i - W] === c && s[i + W] === c && s[i - 2] === c && s[i + 2] === c && s[i - 2 * W] === c && s[i + 2 * W] === c) continue; cnt.fill(0); let best = c; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (u * u + v * v < 7) cnt[s[i + v * W + u]]++; cnt[0] = 0; for (let k = 1; k < 19; k++) if (cnt[k] > cnt[best]) best = k; b[i] = best; } }
  clim = b;
  // neighbours never share a channel, so the edge between any two climates is where two channels cross
  const touch = Array.from({ length: 19 }, () => new Float64Array(19)); for (let y = 4; y < H - 4; y += 1) for (let x = 4; x < W - 4; x++) { const i = y * W + x, a = b[i]; if (!a) continue; for (const j of [i + 1, i + W, i + 4, i + 4 * W]) { const c = b[j]; if (c && c !== a) { touch[a][c]++; touch[c][a]++; } } }
  const order = [...Array(18)].map((_, k) => k + 1).filter((k) => touch[k].some((v) => v)).sort((p, q) => touch[q].filter((v) => v).length - touch[p].filter((v) => v).length), ch = new Int8Array(19).fill(-1), load: number[][] = Array.from({ length: 8 }, () => []);
  channel = ch; for (const k of order) { let best = 0, cost = Infinity; for (let c = 0; c < 8; c++) { const w = load[c].reduce((s, o) => s + touch[k][o], 0); if (w < cost) { cost = w; best = c; } } ch[k] = best; load[best].push(k); }
}

// ---------- rivers ----------
const relax = <P extends number[]>(p: P[], k: number): P[] => { p = p.map((q) => [...q] as P); for (let t = 0; t < k; t++) for (let i = 1; i < p.length - 1; i++) for (let a = 0; a < 2; a++) p[i][a] = p[i][a] * 0.4 + (p[i - 1][a] + p[i + 1][a]) * 0.3; return p; };
/** Relaxes a line r times, then rounds its corners c times. */
export const smoothLine = (p: Pt[], r: number, c = 1): Pt[] => { let o = relax(p, r); for (let i = 0; i < c; i++) o = chaikin(o); return o; };
type Run = [x: number, y: number, flow: number][] & { first?: number };
/** Leads a river on over the last of the beach, the way the ground falls, until it is out in the sea. */
function toSea(s: Run): void {
  const n = s.length, a = s[Math.max(0, n - 4)]; let [x, y] = s[n - 1]; const f = s[n - 1][2]; let u = x - a[0], v = y - a[1], l = Math.hypot(u, v) || 1; u /= l; v /= l;
  for (let i = 0; i < 14 && fieldAt(x, y) > -0.45; i++) { const gx = fieldAt(x - 1, y) - fieldAt(x + 1, y), gy = fieldAt(x, y - 1) - fieldAt(x, y + 1), g = Math.hypot(gx, gy) || 1; u = u * 0.55 + (gx / g) * 0.45; v = v * 0.55 + (gy / g) * 0.45; l = Math.hypot(u, v) || 1; u /= l; v /= l; x += u * 0.7; y += v * 0.7; s.push([x, y, f]); }
  if (fieldAt(x, y) > -0.05) s.length = n; // no way down to the sea from here
}
/** Rivers as they are kept, and as they are drawn. */
export let beds: Bed[], rivers: Bed[], lake: U8; let wetD: F32;
export function makeWater(): void {
  const { hM, bio } = land, steep = (r: Run, i: number) => { const j = Math.min(r.length - 1, i + 5), a = r[i], b = r[j]; return j > i && (fieldAt(a[0], a[1]) - fieldAt(b[0], b[1])) / (j - i) > 0.105; }, // rivers begin at the foot of the mountains
    spot = new Map<number, Pt>(), big = land.rivers.map((r) => { let s = r.findIndex((q) => q[2] >= 190); if (s < 0) return []; for (let i = r.length - 6; i > s; i--) if (shore(r[i][0], r[i][1]) > 12 && steep(r, i)) { s = i + 3; break; } return r.slice(s); }).filter((r) => r.length > 8 && r[r.length - 1][2] >= 300).sort((a, b) => b[b.length - 1][2] - a[a.length - 1][2]);
  const wetEnd = (x: number, y: number) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const i = clamp(y + b, 0, H - 1) * W + clamp(x + a, 0, W - 1); if (hM[i] < 0 || bio[i] === 18) return true; } return false; };
  const home = new Map<number, [Run, number]>(), runs: Run[] = [];
  // a stream that only runs beside a bigger one, or is no more than a stub, is left out: side by side they look like fingers
  const spare = (r: Run) => { let n = r.findIndex((q) => spot.has(q[1] * W + q[0])); if (n >= 0 && n < 9) return true; n = n < 0 ? r.length : n - 5; let by = 0; for (let i = 0; i < n; i++) { let close = false; for (let b = -5; b <= 5 && !close; b++) for (let a = -5; a <= 5; a++) if (a * a + b * b < 26 && spot.has((r[i][1] + b) * W + r[i][0] + a)) { close = true; break; } if (close) by++; } return by > n * 0.35; };
  for (const r of big) { const e = r[r.length - 1], k = e[1] * W + e[0]; if ((!spot.has(k) && !wetEnd(e[0], e[1])) || spare(r)) continue; const p = r.map((q) => [...q]) as Run; if (spot.has(k)) [p[p.length - 1][0], p[p.length - 1][1]] = spot.get(k)!; const s: Run = relax(p, 6); s.first = 1e9; const n = s.length; const j = home.get(k); if (j) j[0].first = Math.min(j[0].first!, j[1]); s.forEach((q, i) => { const c = r[i][1] * W + r[i][0]; if (!spot.has(c)) { spot.set(c, [q[0], q[1]]); home.set(c, [s, i]); } }); if (!j && shore(s[n - 1][0], s[n - 1][1]) < 5) toSea(s); runs.push(s); }
  beds = runs.map((s) => s.map((q, i): Bed[number] => [grain(q[0], 64), grain(q[1], 64), grain(clamp(0.2 + Math.sqrt(q[2]) * 0.0085, 0.34, 1.25) * (i >= s.first! - 1 ? 1 : (i < 1 ? 1.4 : i < 2 ? 1 : lerp(0.62, 1, ss(2, 11, i)))), 128)])); rivers = drawn(beds);
  lake = bio.map((b) => (b === 18 ? 1 : 0)); wetD = waterField(rivers, softLakes(lake));
}
/** Distance to the nearest water, below zero in it. */
export const wet = (x: number, y: number): number => { const w = W * WS, h = H * WS, X = clamp(Math.round((x + 0.5) * WS - 0.5), 0, w - 1), Y = clamp(Math.round((y + 0.5) * WS - 0.5), 0, h - 1); return wetD[Y * w + X]; };
