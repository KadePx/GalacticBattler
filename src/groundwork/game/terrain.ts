// The ground as somebody building on it finds it: how high, how wet, and how hard a kilometre of road is there.
import { clamp, fieldAt, H, rng, sheetOf, ss, topY, W } from '../paper';

/** Distances to the nearest river or lake bank, two samples per cell: 128 at the bank, less in the water, 255 three cells away. */
export const WS = 2;
let water: Uint8Array;
export const setWater = (w: Uint8Array): void => { water = w; };
/** Makes that map from the finer one the picture is drawn with. */
export function coarse(fine: Uint8Array): Uint8Array<ArrayBuffer> { const w = W * WS, h = H * WS, f = 4 / WS, o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * f + 1) * w * f + x * f + 1; o[y * w + x] = (fine[a - 1] + fine[a] + fine[a - 1 - w * f] + fine[a - w * f] + 2) >> 2; } return o; }
/** How far a point is from river or lake, up to 3; below zero in it. */
export function wet(x: number, y: number): number {
  const w = W * WS, h = H * WS; x = clamp((x + 0.5) * WS - 0.5, 0, w - 1.001); y = clamp((y + 0.5) * WS - 0.5, 0, h - 1.001); const X = x | 0, Y = y | 0, a = x - X, b = y - Y, i = Y * w + X;
  return (((water[i] * (1 - a) + water[i + 1] * a) * (1 - b) + (water[i + w] * (1 - a) + water[i + w + 1] * a) * b - 128) / 127) * 3;
}
export const sheet = (x: number, y: number): number => sheetOf(fieldAt(x, y));
const grain = (() => { const r = rng(91), g = new Float32Array(4096).map(r); return (x: number, y: number): number => { const X = Math.floor(x), Y = Math.floor(y), a = ss(0, 1, x - X), b = ss(0, 1, y - Y), q = (i: number, j: number) => g[((j & 63) << 6) | (i & 63)]; return (q(X, Y) * (1 - a) + q(X + 1, Y) * a) * (1 - b) + (q(X, Y + 1) * (1 - a) + q(X + 1, Y + 1) * a) * b; }; })();
/** What a kilometre of road costs here, about 1.15 on open ground: soft and rough patches, and the beach. */
export const price = (x: number, y: number, f = fieldAt(x, y)): number => (f < 0.17 ? 3 : 0.7 + 0.9 * grain(x * 0.11 + 3, y * 0.11));
/** What it costs to climb one step of paper up or down. */
export const CLIMB = 2.6, FLAT = 1.15;
/** How a line lies on the land: its length, how hard it is to build and to drive (1 on open ground), and how much of it is mountain. */
export function toll(p: ArrayLike<number>[], s0 = 0, s1 = 1e9): { km: number; hard: number; hills: number } {
  let s = 0, km = 0, cost = 0, up = 0, last = NaN; const steep: [number, number][] = [];
  for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l)); for (let k = 0; k < n; k++) { const m = s + (l * (k + 0.5)) / n; if (m < s0 || m > s1) continue; const x = a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, y = a[1] + ((b[1] - a[1]) * (k + 0.5)) / n, f = fieldAt(x, y), h = topY(sheetOf(f)), d = l / n; const rise = Number.isNaN(last) ? 0 : Math.abs(h - last); km += d; cost += d * price(x, y, Math.max(f, 0.18)) + CLIMB * rise; steep.push([d, rise]); last = h; } s += l; }
  for (let i = 0, a = 0, w = 0, r = 0; i < steep.length; i++) { w += steep[i][0]; r += steep[i][1]; while (w > 10) { w -= steep[a][0]; r -= steep[a][1]; a++; } if (w > 4 && r / w > 0.12) up += steep[i][0]; } // mountain: where ten kilometres climb more than a level and a bit
  return { km, hard: km ? Math.max(1, cost / km / FLAT) : 1, hills: km ? up / km : 0 };
}
