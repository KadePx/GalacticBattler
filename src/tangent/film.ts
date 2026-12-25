// The camera: a slow path of its own through every round, which a visitor can lean on.
import { ACT, BAR } from './plan';
import { HOVER, height } from './stage';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** When; which way round (degrees); how high (degrees); how large a ball fits the picture; what is looked at: height, and a step aside to the right. */
type Key = [t: number, az: number, el: number, fit: number, y: number, x: number];
const A = ACT, flow = A.still - A.flow, turn = A.turnB - A.turnA;
const KEYS: Key[] = [
  [0, 60, 17, 1.42, 0.02, 0], [A.empty - 0.5, 66, 40, 1.24, -0.12, 0], [A.fill + 2, 72, 50, 1.14, -0.12, 0], [A.fill + 7, 82, 44, 1.10, 0, 0],
  [A.fill + 14, 96, 36, 0.86, 0.02, 0.10], [A.fill + 20, 112, 31, 0.60, 0.04, 0.22], [A.fill + 25.5, 132, 40, 0.86, 0, 0.06], [A.full, 150, 56, 1.12, 0, 0],
  [A.flow + flow * 0.16, 158, 57, 1.10, 0, 0], [A.flow + flow * 0.40, 176, 30, 0.72, 0.06, 0], [A.flow + flow * 0.68, 204, 25, 0.66, 0.08, 0], [A.still, 232, 46, 1.10, 0, 0],
  [A.dome + 3 * BAR, 252, 30, 1.24, 0.22, 0], [A.whole, 276, 20, 1.34, 0.30, 0], [A.turnA, 296, 9, 1.62, 0.84, 0],
  [A.turnA + turn * 0.18, 312, 8, 1.24, HOVER, 0], [A.turnA + turn * 0.42, 344, 16, 0.80, HOVER, 0.12], [A.turnA + turn * 0.66, 378, 6, 0.84, HOVER, -0.1], [A.turnA + turn * 0.9, 402, -2, 1.22, HOVER, 0],
  [A.one + 3, 412, 9, 1.52, 1.02, 0], [A.single, 418, 15, 1.44, 0.10, 0], [A.end, 420, 17, 1.42, 0.02, 0], [A.end + 9, 424, 20, 1.40, 0, 0],
];

/** A smooth curve through the keys that never overshoots a turn. */
function read(t: number): number[] {
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++; const p = KEYS[Math.max(0, i - 1)], a = KEYS[i], b = KEYS[i + 1], n = KEYS[Math.min(KEYS.length - 1, i + 2)], h = b[0] - a[0], u = clamp((t - a[0]) / h), u2 = u * u, u3 = u2 * u;
  return [1, 2, 3, 4, 5].map((k) => {
    const s = (b[k] - a[k]) / h, sl = a === p ? 0 : (a[k] - p[k]) / (a[0] - p[0]), sr = n === b ? 0 : (n[k] - b[k]) / (n[0] - b[0]), m = (l: number, r: number) => (l * r <= 0 ? 0 : (2 * l * r) / (l + r));
    return (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * m(sl, s) + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * h * m(s, sr);
  });
}

/** The sun: when; how far to the side of the camera (degrees); how high; how late in the day it is. */
const SUN: [number, number, number, number][] = [
  [0, 60, 24, 0.75], [A.empty, 58, 44, 0.12], [A.fill + 8, 54, 50, 0], [A.full, 50, 54, 0], [A.flow + flow * 0.5, 60, 50, 0], [A.still, 62, 45, 0.05], [A.whole, 64, 38, 0.22], [A.turnA, 64, 34, 0.34], [A.turnB, 60, 28, 0.62], [A.single, 58, 24, 0.9], [A.end, 58, 23, 1], [A.end + 9, 58, 22, 1],
];
const along = (K: number[][], t: number, k: number) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] <= t) i++; return K[i][k] + (K[i + 1][k] - K[i][k]) * ease((t - K[i][0]) / (K[i + 1][0] - K[i][0])); };

export interface Pose { sunAz: number; sunEl: number; dusk: number; px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number; dist: number }
export class Film {
  private az = 0; private el = 0; private zoom = 1; private vaz = 0; private vel = 0; private idle = 99; private held = false; private t = 0;
  readonly pose: Pose = { sunAz: 128, sunEl: 47, dusk: 0, px: 0, py: 2, pz: 4, lx: 0, ly: 0, lz: 0, fov: 30, dist: 4 };
  /** 1 or −1: which way round it goes. */ dir = 1;
  /** Make room for the title: 1 = the bowl stands aside. */ aside = 0;
  constructor(readonly calm = false) {}
  hold(on: boolean) { this.held = on; this.idle = 0; if (on) this.vaz = this.vel = 0; }
  /** Drag by a part of the picture's width and height. */
  drag(x: number, y: number, dt: number) { this.az += x * 150; this.el += y * 80; this.idle = 0; if (dt > 0) { this.vaz = this.vaz * 0.6 + ((x * 150) / dt) * 0.4; this.vel = this.vel * 0.6 + ((y * 80) / dt) * 0.4; } }
  zoomBy(f: number) { this.zoom = clamp(this.zoom * f, 0.42, 1.7); this.idle = 0; }
  update(t: number, dt: number, aspect: number) {
    this.t = t; if (!this.held) { this.az += this.vaz * dt; this.el += this.vel * dt; const f = Math.exp(-dt * 3.2); this.vaz *= f; this.vel *= f; this.idle += dt; }
    // left alone for a while, it finds its own way again
    if (this.idle > 7) { const k = 1 - Math.exp(-dt * 0.55 * ease((this.idle - 7) / 3)); this.az = (((this.az % 360) + 540) % 360) - 180; this.az -= this.az * k; this.el -= this.el * k; this.zoom *= Math.exp(-Math.log(this.zoom) * k); }
    const [azk, el0, fit0, y0, x0] = read(t), az0 = azk * this.dir, base = el0; this.el = clamp(this.el, -base - 4, 86 - base);
    const o = this.pose, wide = clamp((aspect - 0.5) / 0.85), fov = (o.fov = 50 - 20 * wide), hv = (fov * Math.PI) / 360, hh = Math.atan(Math.tan(hv) * aspect), a = Math.min(hv, hh), fit = (fit0 + (1 - wide) * 0.02) * this.zoom;
    const az = ((az0 + this.az + (this.calm ? 0 : 0.6 * Math.sin(t * 0.31))) * Math.PI) / 180, el = ((base + this.el + (this.calm ? 0 : 0.5 * Math.sin(t * 0.23 + 1))) * Math.PI) / 180, as = this.aside * this.aside * (3 - 2 * this.aside), side = x0 * wide - 0.78 * wide * as;
    let d = fit / Math.sin(a); d = Math.min(d, 6.1 / Math.max(0.2, Math.cos(el))); const c = Math.cos(el), rx = -Math.sin(az), rz = Math.cos(az); // (to the right as seen from here is −r)
    o.lx = -rx * side; o.lz = -rz * side; o.ly = -0.58 * (1 - wide) * as + y0 * (y0 > 0.6 ? height(t) / HOVER || 1 : 1); if (t > A.lift && t < A.single) o.ly = y0; o.dist = d;
    // however close one zooms: stay outside the balls
    { const ux = Math.cos(az) * c, uy = Math.sin(el), uz = Math.sin(az) * c, qx = o.lx, qy = o.ly - height(t), qz = o.lz, b = qx * ux + qy * uy + qz * uz, h = b * b - (qx * qx + qy * qy + qz * qz) + 1.36 * 1.36; if (h > 0) d = o.dist = Math.max(d, Math.sqrt(h) - b); }
    o.sunAz = az0 + along(SUN, t, 1) * this.dir; o.sunEl = along(SUN, t, 2); o.dusk = along(SUN, t, 3);
    o.px = o.lx + Math.cos(az) * c * d; o.py = Math.max(-1.9, o.ly + Math.sin(el) * d); o.pz = o.lz + Math.sin(az) * c * d;
  }
}
