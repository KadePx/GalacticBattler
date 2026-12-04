// Orbit Golf rules: the day's holes and the ball's flight. Pure and deterministic (fixed step, no
// Math.random), so a round can be re-run from its shots alone: the same code can check scores on the server.
import { rng } from '../daily/day';

export const W = 1000; // the field, in world units (portrait)
export const H = 1600;
export const BALL_R = 12;
export const CUP_R = 26;
export const DT = 1 / 120;
export const MAX_DRAG = 260; // longest pull, world units
export const POWER = 5.4; // speed per unit of pull
export const MAX_STROKES = 8; // then the hole is picked up
export const HOLES = 5;
const OUT = 80; // how far past the edge before a ball is lost
const MAX_FLIGHT = 9; // seconds; a ball still moving after this stops where it is

export interface Body { x: number; y: number; r: number; g: number; sun?: boolean; ring?: boolean; hue: number }
export interface Hole { tee: { x: number; y: number }; cup: { x: number; y: number }; bodies: Body[]; par: number }

/** The day's five holes: more planets as the round goes on, and suns that burn from hole 3. */
export function makeHoles(day: string): Hole[] {
  const holes: Hole[] = [];
  for (let i = 0; i < HOLES; i++) {
    const r = rng(`orbit:${day}:${i}`);
    const between = (a: number, b: number) => a + r() * (b - a);
    const tee = { x: between(250, 750), y: between(1390, 1460) };
    const cup = { x: between(160, 840), y: between(150, 290) };
    const want = Math.min(4, 1 + Math.floor(i * 0.75) + (r() < 0.45 ? 1 : 0));
    const bodies: Body[] = [];
    // The first planet often sits near the straight line from tee to cup, so the shot has to curve.
    if (r() < 0.7) {
      const t = between(0.35, 0.65);
      bodies.push({
        x: tee.x + (cup.x - tee.x) * t + between(-90, 90), y: tee.y + (cup.y - tee.y) * t,
        r: between(70, 120), g: between(1100, 1700), ring: r() < 0.3, hue: Math.floor(between(0, 360)),
      });
    }
    let tries = 0;
    while (bodies.length < want && tries++ < 400) {
      const sun = i >= 2 && !bodies.some((b) => b.sun) && r() < 0.5;
      const b: Body = sun
        ? { x: between(140, 860), y: between(420, 1180), r: between(38, 60), g: between(2000, 2800), sun: true, hue: 30 }
        : { x: between(120, 880), y: between(380, 1220), r: between(50, 125), g: between(900, 1900), ring: r() < 0.25, hue: Math.floor(between(0, 360)) };
      const clear = bodies.every((o) => Math.hypot(o.x - b.x, o.y - b.y) > o.r + b.r + 70)
        && Math.hypot(tee.x - b.x, tee.y - b.y) > b.r + 150
        && Math.hypot(cup.x - b.x, cup.y - b.y) > b.r + 120;
      if (clear) bodies.push(b);
    }
    const planets = bodies.filter((b) => !b.sun).length;
    const par = 2 + (planets >= 2 ? 1 : 0) + (bodies.length >= 4 ? 1 : 0);
    holes.push({ tee, cup, bodies, par });
  }
  return holes;
}

export interface Ball { x: number; y: number; vx: number; vy: number }
export type Ending = 'cup' | 'rest' | 'out' | 'burn';

/** Speed for a pull of (dx, dy) world units (pull back: the ball flies the other way). */
export function launch(dx: number, dy: number): { vx: number; vy: number } {
  const len = Math.hypot(dx, dy);
  const k = len > MAX_DRAG ? MAX_DRAG / len : 1;
  return { vx: -dx * k * POWER, vy: -dy * k * POWER };
}

/** One fixed step. Returns how the flight ended, or null while it goes on. `still` counts resting time. */
export function step(h: Hole, b: Ball, st: { t: number; still: number }): Ending | null {
  let ax = 0, ay = 0;
  for (const p of h.bodies) {
    const dx = p.x - b.x, dy = p.y - b.y;
    const d2 = Math.max(dx * dx + dy * dy, p.r * p.r);
    const a = (p.g * p.r * p.r) / d2; // g is the pull at the surface
    const d = Math.sqrt(d2);
    ax += (dx / d) * a;
    ay += (dy / d) * a;
  }
  // The wormhole pulls gently when the ball is close.
  const cx = h.cup.x - b.x, cy = h.cup.y - b.y, cd = Math.hypot(cx, cy);
  if (cd < 80 && cd > 0.001) {
    const a = 700 * (1 - cd / 80);
    ax += (cx / cd) * a;
    ay += (cy / cd) * a;
  }
  b.vx += ax * DT;
  b.vy += ay * DT;
  const drag = Math.exp(-0.75 * DT); // space dust: a full pull coasts about one field length
  b.vx *= drag;
  b.vy *= drag;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  st.t += DT;

  for (const p of h.bodies) {
    const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
    if (d < p.r + BALL_R) {
      if (p.sun) return 'burn';
      const nx = dx / d, ny = dy / d;
      b.x = p.x + nx * (p.r + BALL_R);
      b.y = p.y + ny * (p.r + BALL_R);
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const tx = b.vx - vn * nx, ty = b.vy - vn * ny;
        b.vx = tx * 0.82 - vn * nx * 0.5;
        b.vy = ty * 0.82 - vn * ny * 0.5;
      }
    }
  }
  const speed = Math.hypot(b.vx, b.vy);
  if (Math.hypot(h.cup.x - b.x, h.cup.y - b.y) < CUP_R && speed < 750) return 'cup';
  if (b.x < -OUT || b.x > W + OUT || b.y < -OUT || b.y > H + OUT) return 'out';
  st.still = speed < 16 ? st.still + DT : 0;
  if (st.still > 0.35 || st.t > MAX_FLIGHT) {
    b.vx = b.vy = 0;
    return 'rest';
  }
  return null;
}

/** Where a shot would go for the first `secs` seconds: the aiming dots. */
export function preview(h: Hole, from: { x: number; y: number }, v: { vx: number; vy: number }, secs = 0.5) {
  const b: Ball = { x: from.x, y: from.y, ...v };
  const st = { t: 0, still: 0 };
  const pts: { x: number; y: number }[] = [];
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    if (step(h, b, st)) break;
    if (i % 6 === 0) pts.push({ x: b.x, y: b.y });
  }
  return pts;
}
