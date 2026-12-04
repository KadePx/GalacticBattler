// Orbit Golf rules: the day's holes and the ball's flight. Pure and deterministic (fixed step, no
// Math.random), so a round can be re-run from its shots alone: the same code checks scores on the server.
import { rng } from '../daily/day';

// Only + - * / and Math.sqrt in the rules (never hypot, exp, sin...): those are exact in every JS engine,
// so a round flown on a phone replays to the same result on the server.
const len2 = (x: number, y: number) => Math.sqrt(x * x + y * y);

export const W = 1000; // the field, in world units (portrait)
export const H = 1600;
export const BALL_R = 12;
export const CUP_R = 22;
export const DT = 1 / 120;
export const MAX_DRAG = 260; // longest pull, world units
export const MAX_STROKES = 8; // then the hole is picked up
export const HOLES = 5;
export const STAR_R = 20;
export const GATE_R = 30;
const OUT = 80; // how far past the edge before a ball is lost

/** The physics. A ball coasts through "space dust": drag slows it, a little friction stops it for good. */
export const K = {
  power: 2150, // launch speed at a full pull
  lin: 1.2, // drag, per second
  fric: 110, // friction, units/s²: a ball only drifts where a pull is stronger than this
  reach: 3.4, // a body pulls out to this many of its radii
  reach2: 1 / (1 - 1 / (3.4 * 3.4)), // keeps the pull at the surface equal to g
  edge: 170, // within this of the field edge the dust thickens...
  edgeK: 0.045, // ...by this much per unit, so strong pulls die before they go out
  well: 140, // the wormhole pulls within this
  wellA: 600, // that hard near the middle
  wellV: 250, // on a ball moving at least this fast (slower: less)
  cupV: 330, // faster than this and the ball skims over the cup
  green: 330, // around the cup the "tide" drifts the ball one way, like the slope of a green
  slope: 95, // at most (weaker than friction, so a ball at rest stays put)
  maxT: 6, // seconds; a ball still moving after this stops where it is
  restV: 10,
  restT: 0.2,
};

/** How long the aiming dots look ahead, hole by hole: generous on hole 1, little by hole 5. */
export const PREVIEW = [1.8, 1.4, 1.1, 0.9, 0.75];

export interface Body { x: number; y: number; r: number; g: number; sun?: boolean; ring?: boolean; hue: number }
/** A moon circles planet `p` at distance `d`, turning by (c, s) each step of flight (c = sqrt(1 - s²)). */
export interface Moon { p: number; d: number; r: number; g: number; ux: number; uy: number; s: number; c: number; hue: number }
export type HoleKind = 'open' | 'line' | 'wall' | 'guard' | 'behind';
export interface Hole {
  kind: HoleKind;
  tee: { x: number; y: number }; cup: { x: number; y: number }; bodies: Body[];
  tide: { x: number; y: number }; // the green's drift: a pull in this direction within K.green of the cup
  moons: Moon[]; gates: { x: number; y: number }[]; star: { x: number; y: number } | null; par: number;
}
export type TwistId = 'moons' | 'gates' | 'star';
export interface Twist { id: TwistId; name: string; blurb: string }

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TWISTS: Record<TwistId, [string, string]> = {
  moons: ['Moon Swing', 'Moons circle the planets, but only while your ball is flying.'],
  gates: ['Warp Gate', 'Fly into one warp gate and out of the other, same speed.'],
  star: ['Star Hunt', 'Grab the ★ on a hole for −1 stroke.'],
};

/** Today's twist: the same for everyone, named for the weekday ("Moon Swing Friday"). */
export function twistOf(day: string): Twist {
  const r = rng(`orbit:${day}:twist`);
  const id = (['moons', 'gates', 'star'] as const)[Math.floor(r() * 3)];
  const wd = WEEKDAYS[new Date(day + 'T12:00:00Z').getUTCDay()] ?? '';
  return { id, name: `${TWISTS[id][0]} ${wd}`.trim(), blurb: TWISTS[id][1] };
}

/** The day's five holes: more planets as the round goes on, suns that burn from hole 3, and the twist. */
export function makeHoles(day: string, withPar = true): Hole[] {
  const twist = twistOf(day).id;
  const holes: Hole[] = [];
  for (let i = 0; i < HOLES; i++) {
    const r = rng(`orbit:${day}:${i}`);
    const between = (a: number, b: number) => a + r() * (b - a);
    const tee = { x: between(250, 750), y: between(1390, 1460) };
    const cup = i === 0 ? { x: between(200, 800), y: between(330, 520) } : { x: between(160, 840), y: between(150, 290) };
    const want = Math.min(4, 1 + Math.floor(i * 0.75) + (r() < 0.45 ? 1 : 0));
    const bodies: Body[] = [];
    const planet = (x: number, y: number, rad: number, g: number): Body => ({ x, y, r: rad, g, ring: r() < 0.3, hue: Math.floor(between(0, 360)) });
    const lx = cup.x - tee.x, ly = cup.y - tee.y, ll = len2(lx, ly), ux = lx / ll, uy = ly / ll;
    // Each hole has a shape. Hole 1 is an opener; after that, anything goes.
    const kind: HoleKind = i === 0 ? (r() < 0.6 ? 'open' : 'line') : (['line', 'line', 'wall', 'guard', 'behind'] as const)[Math.floor(r() * 5)];
    if (kind === 'line') {
      // A planet near the straight line from tee to cup, so the shot has to curve.
      const t = between(0.35, 0.65);
      bodies.push(planet(tee.x + lx * t + between(-90, 90), tee.y + ly * t, between(70, 115), between(1000, 1600)));
    } else if (kind === 'wall') {
      // Two planets side by side across the middle: thread the gap or go around.
      const t = between(0.4, 0.6), ra = between(65, 100), rb = between(65, 100), gap = between(55, 120);
      const mx = tee.x + lx * t + between(-60, 60), my = tee.y + ly * t;
      const off = (ra + rb + gap) / 2;
      const px = -uy, py = ux; // across the line
      bodies.push(planet(mx - px * off, my - py * off, ra, between(900, 1400)));
      bodies.push(planet(mx + px * off, my + py * off, rb, between(900, 1400)));
    } else if (kind === 'guard') {
      // Something beside the cup: a sun later in the round, a small planet early.
      const sun = i >= 2 && r() < 0.6;
      const rad = sun ? between(36, 50) : between(45, 70);
      const sx = between(-1, 1), sy = between(-0.2, 1);
      const sl = len2(sx, sy) || 1;
      const d = rad + between(85, 115);
      const x = cup.x + (sx / sl) * d, y = cup.y + (sy / sl) * d;
      bodies.push(sun ? { x, y, r: rad, g: between(1500, 2000), sun: true, hue: 30 } : planet(x, y, rad, between(700, 950)));
    } else if (kind === 'behind') {
      // A big planet right in front of the cup: come round it, or over it.
      const rad = between(80, 110), d = rad + between(95, 130);
      bodies.push(planet(cup.x - ux * d + between(-40, 40), cup.y - uy * d, rad, between(800, 1100)));
    }
    let tries = 0;
    while (bodies.length < want + (kind === 'wall' ? 1 : 0) && tries++ < 400) {
      const sun = i >= 2 && !bodies.some((b) => b.sun) && r() < 0.5;
      const b: Body = sun
        ? { x: between(140, 860), y: between(420, 1180), r: between(38, 58), g: between(1800, 2600), sun: true, hue: 30 }
        : planet(between(120, 880), between(380, 1220), between(50, 120), between(850, 1700));
      const clear = bodies.every((o) => len2(o.x - b.x, o.y - b.y) > o.r + b.r + 70)
        && len2(tee.x - b.x, tee.y - b.y) > b.r + 150
        && len2(cup.x - b.x, cup.y - b.y) > b.r + 140;
      if (clear) bodies.push(b);
    }
    // The green's tide: gentle on hole 1, up to K.slope later.
    let tx = between(-1, 1), ty = between(-1, 1);
    const tl = len2(tx, ty) || 1;
    const tide = K.slope * (i === 0 ? between(0.3, 0.6) : between(0.45, 1)) / tl;
    tx *= tide; ty *= tide;
    const h: Hole = { kind, tee, cup, bodies, tide: { x: tx, y: ty }, moons: [], gates: [], star: null, par: 3 };
    // Is a spot free of everything already on the hole (with `gap` to spare)?
    const free = (x: number, y: number, gap: number) =>
      x > 90 && x < W - 90 && y > 300 && y < H - 260
      && bodies.every((o) => len2(o.x - x, o.y - y) > o.r + gap)
      && len2(cup.x - x, cup.y - y) > K.well + gap && len2(tee.x - x, tee.y - y) > 120 + gap;
    if (twist === 'moons') {
      const planets = bodies.map((b, k) => k).filter((k) => !bodies[k].sun);
      for (const p of planets.slice(0, 2)) {
        const pb = bodies[p];
        const mr = between(14, 22), d = pb.r + between(55, 95);
        let ux = between(-1, 1), uy = between(-1, 1);
        const ul = len2(ux, uy) || 1;
        ux /= ul; uy /= ul;
        const s = between(0.0045, 0.0075) * (r() < 0.5 ? -1 : 1); // about 0.5-0.9 rad a second
        const ok = bodies.every((o, k) => k === p || len2(o.x - pb.x, o.y - pb.y) > d + mr + o.r + 30)
          && len2(cup.x - pb.x, cup.y - pb.y) > d + mr + 60 && len2(tee.x - pb.x, tee.y - pb.y) > d + mr + 50;
        if (ok) h.moons.push({ p, d, r: mr, g: between(500, 800), ux, uy, s, c: Math.sqrt(1 - s * s), hue: Math.floor(between(0, 360)) });
      }
    } else if (twist === 'gates') {
      // One gate low on the field, one high, on opposite sides: a shortcut if you can thread it.
      for (let k = 0; k < 200 && h.gates.length < 2; k++) {
        const left = r() < 0.5;
        const a = { x: left ? between(110, 420) : between(580, 890), y: between(820, 1180) };
        const b = { x: left ? between(560, 890) : between(110, 440), y: between(330, 640) };
        if (free(a.x, a.y, 70) && free(b.x, b.y, 70) && len2(a.x - b.x, a.y - b.y) > 400) h.gates.push(a, b);
      }
    } else {
      // The star sits off the straight line, often near trouble.
      for (let k = 0; k < 200 && !h.star; k++) {
        const x = between(110, 890), y = between(420, 1150);
        const lx = cup.x - tee.x, ly = cup.y - tee.y;
        const off = Math.abs((x - tee.x) * ly - (y - tee.y) * lx) / len2(lx, ly);
        if (off > 160 && free(x, y, 45)) h.star = { x, y };
      }
    }
    if (withPar) h.par = holePar(h);
    holes.push(h);
  }
  return holes;
}

export interface Ball { x: number; y: number; vx: number; vy: number }
export type Ending = 'cup' | 'rest' | 'out' | 'burn';
/** What carries over between shots on a hole: where the moons are, and whether the star is taken. */
export interface HoleState { mx: number[]; my: number[]; star: boolean }
/** One shot in flight. `hit` says what happened on the last step (for sounds and sparks). */
export interface Flight { t: number; still: number; warp: number; hit: null | 'bounce' | 'warp' | 'star'; hitV: number; body: number }

export const holeState = (h: Hole): HoleState => ({ mx: h.moons.map((m) => m.ux * m.d), my: h.moons.map((m) => m.uy * m.d), star: false });
export const cloneState = (s: HoleState): HoleState => ({ mx: s.mx.slice(), my: s.my.slice(), star: s.star });
export const newFlight = (): Flight => ({ t: 0, still: 0, warp: -1, hit: null, hitV: 0, body: -1 });
export const moonAt = (h: Hole, hs: HoleState, i: number) => ({ x: h.bodies[h.moons[i].p].x + hs.mx[i], y: h.bodies[h.moons[i].p].y + hs.my[i] });

/**
 * Speed for a pull of (dx, dy) world units (pull back: the ball flies the other way). Speed grows with the
 * square of the pull, so short putts get a long, fine-grained stretch of the drag and full drives the rest.
 */
export function launch(dx: number, dy: number): { vx: number; vy: number } {
  const len = len2(dx, dy);
  if (len === 0) return { vx: 0, vy: 0 };
  const u = (len > MAX_DRAG ? MAX_DRAG : len) / MAX_DRAG;
  const k = (K.power * u * u) / len;
  return { vx: -dx * k, vy: -dy * k };
}

/** A body's pull: g at its surface, falling off with distance and gone at `reach` radii (so far space is calm). */
function gravity(b: Ball, x: number, y: number, r: number, g: number, acc: { x: number; y: number }) {
  const dx = x - b.x, dy = y - b.y;
  const d2 = Math.max(dx * dx + dy * dy, r * r);
  const r2 = r * r, R2 = r2 * K.reach * K.reach;
  if (d2 >= R2) return;
  const a = g * r2 * (1 / d2 - 1 / R2) * K.reach2;
  const d = Math.sqrt(d2);
  acc.x += (dx / d) * a;
  acc.y += (dy / d) * a;
}

/** Push the ball out of a round body and bounce it (the body moving at mvx, mvy). Returns how hard it hit. */
function bounce(b: Ball, x: number, y: number, r: number, mvx: number, mvy: number): number {
  const dx = b.x - x, dy = b.y - y, d = len2(dx, dy) || 1;
  const nx = dx / d, ny = dy / d;
  b.x = x + nx * (r + BALL_R);
  b.y = y + ny * (r + BALL_R);
  const rx = b.vx - mvx, ry = b.vy - mvy;
  const vn = rx * nx + ry * ny;
  if (vn >= 0) return 0;
  const tx = rx - vn * nx, ty = ry - vn * ny;
  b.vx = tx * 0.8 - vn * nx * 0.45 + mvx;
  b.vy = ty * 0.8 - vn * ny * 0.45 + mvy;
  return -vn;
}

/** One fixed step of flight. Returns how the flight ended, or null while it goes on. */
export function step(h: Hole, b: Ball, st: Flight, hs: HoleState): Ending | null {
  st.hit = null;
  const acc = { x: 0, y: 0 };
  for (const p of h.bodies) gravity(b, p.x, p.y, p.r, p.g, acc);
  for (let i = 0; i < h.moons.length; i++) {
    const m = h.moons[i], p = h.bodies[m.p];
    gravity(b, p.x + hs.mx[i], p.y + hs.my[i], m.r, m.g, acc);
  }
  // The wormhole pulls when the ball is close: near misses curl in.
  const cx = h.cup.x - b.x, cy = h.cup.y - b.y, cd = len2(cx, cy);
  if (cd < K.well && cd > 0.001) {
    // It pulls on a moving ball, not a still one: near misses curl in, but a putt left short stays short.
    const sp = len2(b.vx, b.vy);
    const a = K.wellA * (1 - cd / K.well) * (sp < K.wellV ? sp / K.wellV : 1);
    acc.x += (cx / cd) * a;
    acc.y += (cy / cd) * a;
  }
  if (cd < K.green) {
    acc.x += h.tide.x;
    acc.y += h.tide.y;
  }
  b.vx += acc.x * DT;
  b.vy += acc.y * DT;
  // Drag, thicker near the edge of the field.
  let f = 1 - K.lin * DT;
  const e = Math.min(b.x, W - b.x, b.y, H - b.y);
  if (e < K.edge) f -= K.edgeK * (K.edge - e) * DT;
  if (f < 0.5) f = 0.5;
  b.vx *= f;
  b.vy *= f;
  // Friction: takes a fixed bite of speed, so a ball where nothing pulls hard comes to a stop.
  let speed = len2(b.vx, b.vy);
  const bite = K.fric * DT;
  if (speed <= bite) { b.vx = 0; b.vy = 0; speed = 0; } else {
    const k = (speed - bite) / speed;
    b.vx *= k;
    b.vy *= k;
    speed -= bite;
  }
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  st.t += DT;
  // Moons move only while a ball flies.
  for (let i = 0; i < h.moons.length; i++) {
    const m = h.moons[i], x = hs.mx[i], y = hs.my[i];
    hs.mx[i] = m.c * x - m.s * y;
    hs.my[i] = m.s * x + m.c * y;
  }

  for (let k = 0; k < h.bodies.length; k++) {
    const p = h.bodies[k];
    if (len2(b.x - p.x, b.y - p.y) < p.r + BALL_R) {
      if (p.sun) { st.body = k; return 'burn'; }
      const v = bounce(b, p.x, p.y, p.r, 0, 0);
      if (v > 60) { st.hit = 'bounce'; st.hitV = v; st.body = k; }
    }
  }
  for (let i = 0; i < h.moons.length; i++) {
    const m = h.moons[i], p = h.bodies[m.p], mx = p.x + hs.mx[i], my = p.y + hs.my[i];
    if (len2(b.x - mx, b.y - my) < m.r + BALL_R) {
      const v = bounce(b, mx, my, m.r, -m.s * hs.my[i] / DT, m.s * hs.mx[i] / DT);
      if (v > 60) { st.hit = 'bounce'; st.hitV = v; st.body = h.bodies.length + i; }
    }
  }
  if (h.gates.length === 2) {
    // A ball that starts its shot sitting in a gate doesn't warp straight back (one beside a gate can putt in).
    if (st.t < DT * 1.5 && st.warp < 0) {
      const sx = b.x - b.vx * DT, sy = b.y - b.vy * DT; // about where this step began
      for (let k = 0; k < 2; k++) if (len2(sx - h.gates[k].x, sy - h.gates[k].y) < GATE_R) st.warp = k;
    }
    if (st.warp >= 0) {
      const g = h.gates[st.warp];
      if (len2(b.x - g.x, b.y - g.y) > GATE_R * 2) st.warp = -1;
    } else {
      for (let k = 0; k < 2; k++) {
        const g = h.gates[k], o = h.gates[1 - k];
        if (len2(b.x - g.x, b.y - g.y) < GATE_R) {
          b.x = o.x + (b.x - g.x);
          b.y = o.y + (b.y - g.y);
          st.warp = 1 - k;
          st.hit = 'warp';
          break;
        }
      }
    }
  }
  if (h.star && !hs.star && len2(b.x - h.star.x, b.y - h.star.y) < STAR_R + BALL_R) {
    hs.star = true;
    st.hit = 'star';
  }
  speed = len2(b.vx, b.vy);
  if (len2(h.cup.x - b.x, h.cup.y - b.y) < CUP_R && speed < K.cupV) return 'cup';
  if (b.x < -OUT || b.x > W + OUT || b.y < -OUT || b.y > H + OUT) return 'out';
  st.still = speed < K.restV ? st.still + DT : 0;
  if (st.still > K.restT || st.t > K.maxT) {
    b.vx = b.vy = 0;
    // Off the drawn field is lost too (the dust there stops most balls first, but not all).
    return b.x < 0 || b.x > W || b.y < 0 || b.y > H ? 'out' : 'rest';
  }
  return null;
}

/** Where a shot would go for the first `secs` seconds: the aiming dots (moons move as they would). */
export function preview(h: Hole, hs: HoleState, from: { x: number; y: number }, v: { vx: number; vy: number }, secs: number) {
  const b: Ball = { x: from.x, y: from.y, ...v };
  const st = newFlight();
  const s2 = cloneState(hs);
  s2.star = true; // no star sparks in a preview
  const pts: { x: number; y: number }[] = [];
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    if (step(h, b, st, s2)) { pts.push({ x: b.x, y: b.y }); break; }
    if (i % 6 === 5) pts.push({ x: b.x, y: b.y });
  }
  return pts;
}

/** Pulls are kept to 0.1 of a unit, so the saved shot is exactly the shot that was played. */
export const quantize = (v: number) => Math.round(v * 10) / 10;
export const MIN_PULL = 12; // shorter drags are taps, not shots

/** A hole's score: strokes taken, less one for the star (never below 1); a picked-up hole is MAX_STROKES. */
export const holeScore = (strokes: number, star: boolean) => (strokes >= MAX_STROKES ? MAX_STROKES : Math.max(1, strokes - (star ? 1 : 0)));

export interface HolePlay {
  strokes: number; // strokes so far, penalties included
  done: boolean;
  score: number; // when done
  ball: Ball; // where it rests now
  hs: HoleState;
  ends: Ending[];
  paths: { x: number; y: number }[][]; // with opts.paths: points along each shot (every 4th step)
}

/** Play a hole's pulls in order, by the game's rules. A string says why they can't be real shots. */
export function playHole(h: Hole, list: unknown, opts: { paths?: boolean } = {}): HolePlay | string {
  if (!Array.isArray(list) || list.length > MAX_STROKES) return 'bad shots';
  const ball: Ball = { x: h.tee.x, y: h.tee.y, vx: 0, vy: 0 };
  const hs = holeState(h);
  const out: HolePlay = { strokes: 0, done: false, score: 0, ball, hs, ends: [], paths: [] };
  for (let k = 0; k < list.length; k++) {
    if (out.done) return 'shots after the hole ended';
    const p = list[k];
    if (!Array.isArray(p) || p.length !== 2) return 'bad shot';
    const [dx, dy] = p as number[];
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx !== quantize(dx) || dy !== quantize(dy)) return 'bad shot';
    if (len2(dx, dy) < MIN_PULL || len2(dx, dy) > MAX_DRAG * 4) return 'bad shot';
    const from = { x: ball.x, y: ball.y };
    Object.assign(ball, launch(dx, dy));
    const st = newFlight();
    const path = [from];
    let end: Ending | null = null;
    for (let n = 1; !end; n++) {
      end = step(h, ball, st, hs);
      if (opts.paths && n % 4 === 0) path.push({ x: ball.x, y: ball.y });
    }
    path.push({ x: ball.x, y: ball.y });
    if (opts.paths) out.paths.push(path);
    out.ends.push(end);
    out.strokes++;
    if (end === 'cup') { out.done = true; continue; }
    if (end === 'out' || end === 'burn') {
      out.strokes++;
      ball.x = from.x; ball.y = from.y;
    }
    ball.vx = ball.vy = 0;
    if (out.strokes >= MAX_STROKES) { out.strokes = MAX_STROKES; out.done = true; }
  }
  if (out.done) out.score = holeScore(out.strokes, hs.star);
  return out;
}

export interface Replay {
  strokes: number[]; // score per finished hole (a picked-up hole counts MAX_STROKES)
  paths: { x: number; y: number }[][][]; // per hole, per shot: points along the flight (every 4th step)
  ends: Ending[][];
}

/**
 * Play a whole round from its pulls. Returns a reason if the shots can't be a real round (bad numbers,
 * shots after the ball went in, holes left unfinished). With `partial`, the last hole may be unfinished.
 */
export function replayRound(holes: Hole[], shots: unknown, opts: { paths?: boolean; partial?: boolean } = {}): Replay | string {
  if (!Array.isArray(shots) || shots.length > holes.length) return 'bad shots';
  const out: Replay = { strokes: [], paths: [], ends: [] };
  for (let i = 0; i < shots.length; i++) {
    const list = shots[i];
    if (!Array.isArray(list) || list.length === 0) return `bad shots on hole ${i + 1}`;
    const r = playHole(holes[i], list, opts);
    if (typeof r === 'string') return `${r} on hole ${i + 1}`;
    if (!r.done) {
      if (opts.partial && i === shots.length - 1) break; // a hole still being played
      return `hole ${i + 1} not finished`;
    }
    out.strokes.push(r.score);
    out.ends.push(r.ends);
    if (opts.paths) out.paths.push(r.paths);
  }
  return out;
}

// ---------- par ----------

/**
 * Par from how hard the hole plays, not how many bodies it has: the hole's shape, how many bodies sit on the
 * straight line, and how many of a fan of tee shots end near the cup. Fitted to simulated players over 60
 * days (a dot-reading player lands about a stroke a round over par). Takes a few ms a hole.
 */
export function holePar(h: Hole): number {
  const lx = h.cup.x - h.tee.x, ly = h.cup.y - h.tee.y, L2 = lx * lx + ly * ly;
  let block = 0;
  for (const b of h.bodies) {
    let t = ((b.x - h.tee.x) * lx + (b.y - h.tee.y) * ly) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    if (len2(h.tee.x + lx * t - b.x, h.tee.y + ly * t - b.y) < b.r + 60) block++;
  }
  const shape = { open: 0.1, line: 0, wall: -0.2, guard: 0.33, behind: 0.57 }[h.kind];
  // Warp gates play about half a stroke a round harder than the rest (a gate on the way up throws a ball off line).
  const gates = h.gates.length ? 0.1 : 0;
  const p = Math.round(2.3 + shape + gates + 0.3 * block - 3.6 * teeEase(h).near);
  return p < 2 ? 2 : p > 5 ? 5 : p;
}

/** How kindly the tee shots treat you: the share of a fan of shots that end within 250 of the cup, and the best. */
export function teeEase(h: Hole): { near: number; best: number } {
  let near = 0, n = 0, best = 1e9;
  const lx = h.cup.x - h.tee.x, ly = h.cup.y - h.tee.y, ll = len2(lx, ly);
  for (let a = -12; a <= 12; a++) {
    // directions in a fan about the straight line (no trig: step sideways, renormalise)
    const t = a * 0.05;
    let ux = lx / ll + (-ly / ll) * t, uy = ly / ll + (lx / ll) * t;
    const ul = len2(ux, uy);
    ux /= ul; uy /= ul;
    for (let p = 0; p < 6; p++) {
      const pull = MAX_DRAG * (0.7 + p * 0.06);
      const ball: Ball = { x: h.tee.x, y: h.tee.y, ...launch(-ux * pull, -uy * pull) };
      const st = newFlight();
      const hs = holeState(h);
      let end: Ending | null = null;
      while (!end) end = step(h, ball, st, hs);
      n++;
      const d = end === 'cup' ? 0 : end === 'rest' ? len2(ball.x - h.cup.x, ball.y - h.cup.y) : 2000;
      if (d < best) best = d;
      if (d < 250) near++;
    }
  }
  return { near: near / n, best };
}

// ---------- moments worth a callout ----------

export type Moment = 'sun-skim ace' | 'hole in one' | 'double slingshot' | 'boomerang' | 'long putt' | 'lip-in';
export const MOMENT_ICON: Record<Moment, string> = {
  'sun-skim ace': '☀️', 'hole in one': '🌟', 'double slingshot': '🪐', boomerang: '🪃', 'long putt': '🎯', 'lip-in': '🌀',
};

/**
 * What was special about a shot that went in, from its path (points along the flight, several per
 * second). `stroke` is which stroke it was. Display only: never part of the score.
 */
export function moments(h: Hole, path: { x: number; y: number }[], stroke: number): Moment[] {
  const out: Moment[] = [];
  if (path.length < 2) return out;
  let sunMin = 1e9, turn = 0, lastAng: number | null = null;
  const near = new Set<number>();
  let wellTurn = 0, wellIn: number | null = null;
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    h.bodies.forEach((b, k) => {
      const d = Math.hypot(p.x - b.x, p.y - b.y) - b.r - BALL_R;
      if (b.sun) sunMin = Math.min(sunMin, d);
      else if (d < 60) near.add(k);
    });
    if (i > 0) {
      const q = path[i - 1];
      if (Math.hypot(p.x - q.x, p.y - q.y) > 0.5) {
        const ang = Math.atan2(p.y - q.y, p.x - q.x);
        if (lastAng !== null) {
          let d = ang - lastAng;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          turn += d;
          if (Math.hypot(p.x - h.cup.x, p.y - h.cup.y) < K.well) {
            if (wellIn === null) wellIn = i;
            wellTurn += Math.abs(d);
          }
        }
        lastAng = ang;
      }
    }
  }
  const start = path[0];
  const dist = Math.hypot(start.x - h.cup.x, start.y - h.cup.y);
  // Lip-in: the line it entered the pull on would have missed the cup, and the pull curled it in.
  let lip = false;
  if (wellIn !== null && wellIn > 0) {
    const a = path[wellIn - 1], b = path[wellIn];
    const vx = b.x - a.x, vy = b.y - a.y, vl = Math.hypot(vx, vy) || 1;
    const miss = Math.abs((h.cup.x - b.x) * vy - (h.cup.y - b.y) * vx) / vl;
    lip = miss > CUP_R + 16 && wellTurn > 0.8;
  }
  if (stroke === 1) out.push(sunMin < 45 ? 'sun-skim ace' : 'hole in one');
  if (near.size >= 2) out.push('double slingshot');
  if (Math.abs(turn) > Math.PI) out.push('boomerang');
  if (stroke > 1 && dist > 420) out.push('long putt');
  if (lip) out.push('lip-in');
  return out;
}
