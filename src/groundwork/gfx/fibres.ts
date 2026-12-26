// The paper itself: fibres pressed into a sheet, as one square tile that repeats without a seam.
import { clamp, lerp, rng, ss } from '../paper';

export const PAPER = 1024;
/** Red and green lean the light, blue is how pale the paper is there. */
export function fibres(): Uint8Array<ArrayBuffer> {
  const S = PAPER, M = S - 1, r = rng(11), h = new Float32Array(S * S).fill(0.502), ink = new Float32Array(S * S), hit: number[] = [];
  for (let i = 0; i < 9000; i++) { // each one a short curve, drawn once and then pressed in, so it never doubles up on itself
    const x = r() * S, y = r() * S, a = r() * 6.283, l = 8 + r() * 34, b = (r() - 0.5) * 1.4, up = r() < 0.55, k = up ? 0.05 + r() * 0.16 : 0.05 + r() * 0.14, w = (0.7 + r() * 1.5) / 2, dx = Math.cos(a) * l, dy = Math.sin(a) * l, mx = Math.cos(a + b) * l * 0.55, my = Math.sin(a + b) * l * 0.55, n = Math.ceil(l / 5), R = w + 0.5;
    for (let j = 0, px = x, py = y; j < n; j++) {
      const t = (j + 1) / n, u = 2 * (1 - t) * t, qx = x + mx * u + dx * t * t, qy = y + my * u + dy * t * t, vx = qx - px, vy = qy - py, q = vx * vx + vy * vy || 1e-9;
      for (let Y = Math.ceil(Math.min(py, qy) - R - 0.5), Yb = Math.max(py, qy) + R - 0.5; Y <= Yb; Y++) for (let X = Math.ceil(Math.min(px, qx) - R - 0.5), Xb = Math.max(px, qx) + R - 0.5; X <= Xb; X++) { const ex = X + 0.5 - px, ey = Y + 0.5 - py, s = clamp((ex * vx + ey * vy) / q, 0, 1), d = Math.sqrt((ex - vx * s) ** 2 + (ey - vy * s) ** 2), c = Math.min(1, R - d); if (c <= 0) continue; const o = (Y & M) * S + (X & M); if (!ink[o]) hit.push(o); if (c > ink[o]) ink[o] = c; }
      px = qx; py = qy;
    }
    for (const o of hit) { h[o] += ((up ? 1 : 0) - h[o]) * k * ink[o]; ink[o] = 0; } hit.length = 0;
  }
  const o = new Uint8Array(S * S * 4), n1 = new Float32Array(64 * 64).map(r), n2 = new Float32Array(16 * 16).map(r);
  const cloud = (a: Float32Array, n: number, x: number, y: number) => { const X = Math.floor(x), Y = Math.floor(y), fx = ss(0, 1, x - X), fy = ss(0, 1, y - Y), g = (i: number, j: number) => a[((j + n) % n) * n + ((i + n) % n)]; return lerp(lerp(g(X, Y), g(X + 1, Y), fx), lerp(g(X, Y + 1), g(X + 1, Y + 1), fx), fy); };
  for (let i = 0; i < S * S; i++) h[i] += (r() - 0.5) * 0.09;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, j = i * 4, dx = h[y * S + ((x - 1) & M)] - h[y * S + ((x + 1) & M)], dy = h[((y - 1) & M) * S + x] - h[((y + 1) & M) * S + x]; o[j] = clamp(128 + dx * 210, 0, 255); o[j + 1] = clamp(128 + dy * 210, 0, 255); o[j + 2] = clamp(255 * (0.5 + (h[i] - 0.5) * 0.75 + (cloud(n1, 64, x / 16, y / 16) - 0.5) * 0.3 + (cloud(n2, 16, x / 64, y / 64) - 0.5) * 0.35), 0, 255); o[j + 3] = 255; }
  return o;
}
