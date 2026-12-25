// Where every ball is at a given moment.
import { ACT, type Place, type Plan, glide, motion } from './plan';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x: number) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
/** Gravity, and how high up balls come into being, in bowl radii. */
export const G = 15, HIGH = 5.2;

/** Where on its way the view is. */
export function whereabouts(t: number): Place {
  if (t < ACT.turnA) return { leg: 0, d: 9 * glide((t - ACT.flow) / (ACT.still - ACT.flow), 0.22, 0.25) };
  if (t < ACT.one) return { leg: 1, d: 5 * glide((t - ACT.turnA) / (ACT.turnB - ACT.turnA), 0.16, 0.16) };
  return { leg: 2, d: 6.5 * glide((t - ACT.one) / (ACT.single - ACT.one), 0.35, 0.3) };
}
/** How high the globe floats. */
export const HOVER = 1.32;
export const height = (t: number) => HOVER * (ease((t - ACT.lift) / (ACT.turnA - ACT.lift + 1.2)) - ease((t - ACT.one - 4.6) / (ACT.single - ACT.one - 3.6))) + 0.03 * Math.sin((t - ACT.lift) * 0.9) * ease((t - ACT.lift) / 4) * (1 - ease((t - ACT.one) / 4));
/** How far up the lid over the bowl still reaches. */
export const lid = (t: number) => (t < ACT.empty ? Math.cos(ease((t - ACT.open) / (ACT.empty - ACT.open)) * Math.PI / 2) * 1.0001 : 0);

/** A touch, and the wave it sends from ball to ball. */
interface Wave { t: number; far: Uint8Array; most: number }
const PACE = 0.05, DIP = 0.3;

export class Stage {
  /** x, y, z, radius of every ball; radius 0 = not there. */
  pos: Float32Array<ArrayBuffer>; was: Float32Array<ArrayBuffer>;
  /** The balls to draw, nearest first. */
  list: Uint16Array<ArrayBuffer>; count = 0;
  /** The biggest ones there are, for lighting the bowl. */
  readonly big = new Int32Array(24).fill(-1);
  t = 0; y = 0; top = 1; fill = 0; /** How much of the light in the bowl the globe above it takes away. */ shade = 0; /** How far the pattern slid since the last picture, in steps. */ moved = 0; most: number; private at: Place = { leg: 0, d: 0 };
  private key: Float32Array; private bin = new Uint32Array(2049); private slot: Uint16Array; private M: Float64Array[] = [];
  constructor(public plan: Plan, readonly fine: { flat: number; skin: number }) { const n = plan.n; this.pos = new Float32Array(n * 4); this.was = new Float32Array(n * 4); this.list = new Uint16Array(n); this.key = new Float32Array(n); this.slot = new Uint16Array(n); this.most = fine.flat; }
  /** The rest of the round has been worked out: carry on with that. */
  grow(plan: Plan) { const n = plan.n, up = (a: Float32Array) => { const b = new Float32Array(n * 4); b.set(a); return b; }; this.plan = plan; this.pos = up(this.pos); this.was = up(this.was); this.list = new Uint16Array(n); this.key = new Float32Array(n); this.slot = new Uint16Array(n); }

  private waves: Wave[] = []; private now = 0;
  /** Which ball is first along a line, and where it is hit; −1 = none. `lying`: look past the ones that are still falling. */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, lying = false) {
    const p = this.pos, L = this.plan.land; let best = 1e9, at = -1; for (let q = 0; q < p.length; q += 4) { const r = p[q + 3]; if (r <= 0 || (lying && L[q >> 2] > this.t && L[q >> 2] < 1e8)) continue; const x = p[q] - ox, y = p[q + 1] - oy, z = p[q + 2] - oz, b = x * dx + y * dy + z * dz, h = b * b - (x * x + y * y + z * z - r * r); if (h > 0 && b > 0 && b - Math.sqrt(h) < best) { best = b - Math.sqrt(h); at = q >> 2; } }
    return { i: at, d: best };
  }
  /** Touch ball i: a wave runs from it to the ones it touches, and on from those. */
  poke(i: number) {
    const { near, nearN: K, n } = this.plan, far = new Uint8Array(n).fill(255), p = this.pos; let ring = [i], most = 0; far[i] = 0;
    // each ball only knows its bigger neighbours by name, so look at every link from both ends
    const links: number[][] = Array.from({ length: n }, () => []); for (let a = 0; a < n; a++) if (p[a * 4 + 3] > 0) for (let k = 0; k < K; k++) { const b = near[a * K + k]; if (b === 65535) break; if (p[b * 4 + 3] > 0) { links[a].push(b); links[b].push(a); } }
    for (let d = 1; ring.length && d < 60; d++) { const next: number[] = []; for (const a of ring) for (const b of links[a]) if (far[b] === 255) { far[b] = d; next.push(b); } if (next.length) most = d; ring = next; }
    this.waves.push({ t: this.now, far, most }); if (this.waves.length > 3) this.waves.shift(); return links[i].sort((a, b) => p[b * 4 + 3] - p[a * 4 + 3]);
  }

  /** t = time into the round; dt = time since the last picture, for what goes on by itself. */
  set(t: number, dt = 0) {
    this.now += dt; this.waves = this.waves.filter((w) => this.now - w.t < w.most * PACE + DIP); const waves = this.waves;
    const p = this.plan, swap = this.was; this.was = this.pos; this.pos = swap; this.t = t;
    const o = this.pos, at = whereabouts(t), from = this.at, y0 = (this.y = height(t)), n = p.n, w = p.w, s = p.s, land = p.land, whole = ACT.whole, flat = p.flat; this.top = lid(t); this.moved = from.leg === at.leg ? Math.abs(at.d - from.d) : 0; this.at = at;
    this.M = p.homes.map((h) => motion(p.legs, h, at)); const M = this.M;
    // the finest beads of the level layer are only wanted while one looks down on it
    const fade = ease((t - ACT.dome - 6) / (ACT.whole - ACT.dome - 6)), mostFlat = this.fine.flat + (this.fine.skin - this.fine.flat) * fade; this.most = mostFlat;
    const early = t < ACT.dome - 1; // nothing above the level layer yet, and what is deep under it stays hidden
    for (let i = 0, q = 0; i < n; i++, q += 4) {
      if (early && i >= flat) { o.fill(0, q); break; } const T = land[i]; o[q + 3] = 0; if (T > t + 1.2 && T < 1e8) continue;
      if (T > 1e8 && (t < whole && p.part[i] === 2)) continue;
      const m = M[p.home[i]], a = w[q], b = w[q + 1], c = w[q + 2], d = w[q + 3], e = m[3] * a + m[7] * b + m[11] * c + m[15] * d + s[i], lim = p.part[i] === 0 ? mostFlat : p.part[i] === 1 && t < ACT.dome ? 20 : this.fine.skin; if (e >= lim || e <= 0) continue;
      const g = lim > 20 ? clamp((lim - e) / (lim * 0.16)) : clamp((lim * 1.06 - e) / (lim * 0.12)), r = 1 / e, x = (m[0] * a + m[4] * b + m[8] * c + m[12] * d) * r, z = (m[2] * a + m[6] * b + m[10] * c + m[14] * d) * r; let y = (m[1] * a + m[5] * b + m[9] * c + m[13] * d) * r;
      if (T > 0 && T < 1e8) { const u = T - t; if (u > 0) { const h = 0.5 * G * u * u; if (h > HIGH) continue; y += h; } else if (u > -0.5) y += hop(-u, r); }
      o[q] = x; o[q + 1] = y + y0; o[q + 2] = z; o[q + 3] = r * (g * (2 - g));
      for (const v of waves) { const u = (this.now - v.t - v.far[i] * PACE) / DIP; if (u > 0 && u < 1) { const k = Math.sin(u * Math.PI); o[q + 3] *= 1 - (0.05 + 0.17 / (1 + v.far[i] * 0.35)) * k * k; } }
    }
    this.fill = clamp((t - ACT.fill) / 14); if (t > ACT.lift) this.fill *= 1 - ease((t - ACT.lift) / 3); if (t > ACT.single - 3) this.fill = Math.max(this.fill, ease((t - ACT.single + 3) / 3));
    this.shade = t > ACT.lift ? 1 - ease((this.y - 0.25) / 1.6) : 0; this.biggest();
  }
  private biggest() {
    const o = this.pos, k = this.big.length, b = this.big; b.fill(-1); if (this.y > 0.9) return; let least = 0;
    for (let q = 0, i = 0; q < o.length; q += 4, i++) { const r = o[q + 3]; if (r <= least || o[q + 1] - r > 0.6) continue; let j = k - 1; if (b[j] >= 0 && o[b[j] * 4 + 3] >= r) continue; while (j > 0 && (b[j - 1] < 0 || o[b[j - 1] * 4 + 3] < r)) { b[j] = b[j - 1]; j--; } b[j] = i; if (b[k - 1] >= 0) least = o[b[k - 1] * 4 + 3]; }
  }
  /** Sort the balls that are there by which one hides which, seen from (x, y, z). For balls that never overlap, the length of
      the line that just touches them settles it exactly. */
  sort(x: number, y: number, z: number) {
    const o = this.pos, key = this.key, slot = this.slot, bin = this.bin; let n = 0; bin.fill(0);
    for (let q = 0, i = 0; q < o.length; q += 4, i++) { const r = o[q + 3]; if (r <= 0) continue; const a = o[q] - x, b = o[q + 1] - y, c = o[q + 2] - z, k = Math.min(2047, Math.sqrt(Math.max(0, a * a + b * b + c * c - r * r)) * 220) | 0; slot[n] = i; key[n++] = k; bin[k + 1]++; }
    for (let k = 0; k < 2048; k++) bin[k + 1] += bin[k]; for (let k = 0; k < n; k++) this.list[bin[key[k]]++] = slot[k]; this.count = n;
  }
}
/** Two small hops after landing. */
function hop(u: number, r: number) { const v = 1.35 + 0.5 * Math.min(1, r * 3), a = (2 * v) / G; if (u < a) return v * u - 0.5 * G * u * u; u -= a; const w = v * 0.3, b = (2 * w) / G; return u < b ? w * u - 0.5 * G * u * u : 0; }
