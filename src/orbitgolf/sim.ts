// Orbit Golf rules: the day's holes and the ball's flight. Pure and deterministic (fixed step, no
// Math.random), so a round can be re-run from its shots alone: the same code can check scores on the server.
import { rng } from '../daily/day';

// Only + - * / and Math.sqrt here (never hypot, exp, sin...): those are exact in every JS engine, so a
// round flown on a phone replays to the same result on the server.
const len2 = (x: number, y: number) => Math.sqrt(x * x + y * y);
const DRAG = 0.9937694906233947; // Math.exp(-0.75 / 120) written out: space dust, a full pull coasts about one field length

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
      const clear = bodies.every((o) => len2(o.x - b.x, o.y - b.y) > o.r + b.r + 70)
        && len2(tee.x - b.x, tee.y - b.y) > b.r + 150
        && len2(cup.x - b.x, cup.y - b.y) > b.r + 120;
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
  const len = len2(dx, dy);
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
  const cx = h.cup.x - b.x, cy = h.cup.y - b.y, cd = len2(cx, cy);
  if (cd < 80 && cd > 0.001) {
    const a = 700 * (1 - cd / 80);
    ax += (cx / cd) * a;
    ay += (cy / cd) * a;
  }
  b.vx += ax * DT;
  b.vy += ay * DT;
  b.vx *= DRAG;
  b.vy *= DRAG;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  st.t += DT;

  for (const p of h.bodies) {
    const dx = b.x - p.x, dy = b.y - p.y, d = len2(dx, dy);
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
  const speed = len2(b.vx, b.vy);
  if (len2(h.cup.x - b.x, h.cup.y - b.y) < CUP_R && speed < 750) return 'cup';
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

/** Pulls are kept to 0.1 of a unit, so the saved shot is exactly the shot that was played. */
export const quantize = (v: number) => Math.round(v * 10) / 10;
export const MIN_PULL = 12; // shorter drags are taps, not shots

export interface Replay {
  strokes: number[]; // per finished hole (a picked-up hole counts MAX_STROKES)
  paths: { x: number; y: number }[][][]; // per hole, per shot: points along the flight (every 4th step)
}

/**
 * Play a whole round from its pulls, by the same rules as the game: out of bounds or into a sun costs a
 * stroke and the ball comes back; at MAX_STROKES the hole is picked up. Returns a reason if the shots
 * can't be a real round (bad numbers, shots after the ball went in, holes left unfinished).
 */
export function replayRound(holes: Hole[], shots: unknown, opts: { paths?: boolean; partial?: boolean } = {}): Replay | string {
  if (!Array.isArray(shots) || shots.length > holes.length) return 'bad shots';
  const out: Replay = { strokes: [], paths: [] };
  for (let i = 0; i < shots.length; i++) {
    const list = shots[i];
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_STROKES) return `bad shots on hole ${i + 1}`;
    const h = holes[i];
    const ball: Ball = { x: h.tee.x, y: h.tee.y, vx: 0, vy: 0 };
    let strokes = 0;
    let done = false;
    const paths: { x: number; y: number }[][] = [];
    for (let k = 0; k < list.length; k++) {
      if (done) return `shots after hole ${i + 1} ended`;
      const p = list[k];
      if (!Array.isArray(p) || p.length !== 2) return 'bad shot';
      const [dx, dy] = p as number[];
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx !== quantize(dx) || dy !== quantize(dy)) return 'bad shot';
      if (len2(dx, dy) < MIN_PULL || len2(dx, dy) > MAX_DRAG * 4) return 'bad shot';
      const from = { x: ball.x, y: ball.y };
      Object.assign(ball, launch(dx, dy));
      const st = { t: 0, still: 0 };
      const path = [from];
      let end: Ending | null = null;
      for (let n = 1; !end; n++) {
        end = step(h, ball, st);
        if (opts.paths && n % 4 === 0) path.push({ x: ball.x, y: ball.y });
      }
      path.push({ x: ball.x, y: ball.y });
      if (opts.paths) paths.push(path);
      strokes++;
      if (end === 'cup') { done = true; continue; }
      if (end === 'out' || end === 'burn') {
        strokes++;
        ball.x = from.x; ball.y = from.y; ball.vx = ball.vy = 0;
      }
      if (strokes >= MAX_STROKES) { strokes = MAX_STROKES; done = true; }
    }
    if (!done) {
      if (opts.partial && i === shots.length - 1) break; // a hole still being played
      return `hole ${i + 1} not finished`;
    }
    out.strokes.push(strokes);
    if (opts.paths) out.paths.push(paths);
  }
  return out;
}
