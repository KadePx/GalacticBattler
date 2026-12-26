// Small tools for whole maps held as grids: blurs and distances.
import { clamp } from './paper';

type F32 = Float32Array; type U8 = Uint8Array;

/** Soft blur: a 1-2-1 kernel, repeated. */
export function tent(a: F32, w: number, h: number, times: number): F32 {
  let s = a, t = new Float32Array(a.length); const d = new Float32Array(a.length);
  for (let k = 0; k < times; k++) {
    for (let y = 0; y < h; y++) { const o = y * w; d[o] = (s[o] * 3 + s[o + 1]) / 4; for (let x = 1; x < w - 1; x++) d[o + x] = (s[o + x - 1] + 2 * s[o + x] + s[o + x + 1]) / 4; d[o + w - 1] = (s[o + w - 1] * 3 + s[o + w - 2]) / 4; }
    for (let x = 0; x < w; x++) { t[x] = (d[x] * 3 + d[x + w]) / 4; const e = (h - 1) * w + x; t[e] = (d[e] * 3 + d[e - w]) / 4; }
    for (let y = 1; y < h - 1; y++) { const o = y * w; for (let x = 0; x < w; x++) t[o + x] = (d[o + x - w] + 2 * d[o + x] + d[o + x + w]) / 4; }
    if (k === 0) s = new Float32Array(a.length); [s, t] = [t, s];
  }
  return s;
}
/** Wide blur: running averages, three times. */
export function wide(a: F32, w: number, h: number, r: number): F32 {
  const s = Float32Array.from(a), d = new Float32Array(a.length), n = 2 * r + 1;
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < h; y++) { const o = y * w; let q = 0; for (let x = -r; x <= r; x++) q += s[o + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { d[o + x] = q / n; q += s[o + Math.min(w - 1, x + r + 1)] - s[o + Math.max(0, x - r)]; } }
    const q = new Float64Array(w); for (let y = -r; y <= r; y++) { const o = clamp(y, 0, h - 1) * w; for (let x = 0; x < w; x++) q[x] += d[o + x]; }
    for (let y = 0; y < h; y++) { const o = y * w, up = Math.min(h - 1, y + r + 1) * w, dn = Math.max(0, y - r) * w; for (let x = 0; x < w; x++) { s[o + x] = q[x] / n; q[x] += d[up + x] - d[dn + x]; } }
  }
  return s;
}
/** Distance to the nearest marked cell, good to a few percent and cheap. */
export function chamfer(on: U8, w: number, h: number): F32 {
  const d = new Float32Array(w * h).fill(1e4), D = Math.SQRT2; for (let i = 0; i < d.length; i++) if (on[i]) d[i] = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - w] + 1); if (x) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); } d[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x) v = Math.min(v, d[i + w - 1] + D); } d[i] = v; }
  return d;
}
