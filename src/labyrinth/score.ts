// The score: everything that happens in one day of the labyrinth, worked out in advance from a seed.
// Nothing here is simulated step by step: where a stone, a ring or the little sun is at time t can be
// asked for any t, which is what lets the renderer, the sound and the tests all agree.
import {
  type Blocks, type Rng, COURSES, CORR_N, FLOOR_Y, GROUPS, PITCH, RINGS, TAU,
  angDiff, clamp, corrR, lerp, mod, ringN, ringR, rng, smooth,
} from './layout';
import { type Leg, type Maze, genMaze, routePath } from './maze';

/** A block going from one height to another (1 = its normal raised height, 0 = flush with the floor). */
export interface Key { t: number; d: number; from: number; to: number }
/** A ring turning, measured in whole blocks. */
export interface Turn { t: number; d: number; from: number; to: number; detent: number }
/** A travelling wave that presses the walls down as it passes. */
export interface Swell { t0: number; t1: number; fade: number; arms: number; speed: number; amp: number; twist: number; pow: number }
/** A ring-shaped shiver through all the stones, spreading from a point. */
export interface Pulse { t: number; x: number; z: number; amp: number; v: number; w: number; reach: number }
export type EvType = 'lift' | 'seat' | 'sink' | 'thud' | 'tick' | 'ring' | 'stop' | 'lock' | 'door' | 'orbIn' | 'arrive' | 'release' | 'gone' | 'pulse';
export interface Ev { t: number; type: EvType; id: number; v: number }

export interface Phases {
  rise: number; riseEnd: number; dayA: number; dayAEnd: number; dayB: number; dayBEnd: number; dayC: number; dayCEnd: number;
  sunset: number; orbIn: number; run: number; runEnd: number; align: number; alignEnd: number; release: number; sink: number; sinkEnd: number;
}

export interface OrbTrack {
  x: Float32Array; z: Float32Array; time: Float32Array; // by path sample
  step: number; t0: number; t1: number; // on the path
  tIn: number; // first light on the horizon
  tRel: number; // leaves the centre
  gateT: number[];
}

export interface Cycle {
  index: number; seed: number; length: number;
  keys: Key[][]; turns: Turn[][]; swells: Swell[]; pulses: Pulse[]; events: Ev[];
  orb: OrbTrack; locks: number[]; ph: Phases; endRot: number[]; night: Maze; names: string[];
  /** The first walls to come up: when, and where they stand. */
  first: { t: number; r: number; a: number }[];
}

// ------------------------------------------------------------------ how heavy things move

/** Rising: it cracks loose, creeps, hauls itself up and arrives with some speed left. */
export function riseEase(u: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < 0.07) return 0.012 * smooth(0, 0.07, u);
  if (u < 0.17) return 0.012 + 0.012 * ((u - 0.07) / 0.1);
  const s = (u - 0.17) / 0.83, v = 0.5;
  return 0.024 + 0.976 * (((v - 2) * s + (3 - v)) * s * s);
}
/** Sinking: a small lift as it lets go, then it drops onto its bed. */
export function sinkEase(u: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < 0.1) return -0.008 * smooth(0, 0.1, u);
  const s = (u - 0.1) / 0.9, v = 0.95;
  return -0.008 + 1.008 * (((v - 2) * s + (3 - v)) * s * s);
}
const settle = (tau: number, amp: number) => (tau > 0 && tau < 0.8 ? -amp * Math.exp(-9 * tau) * Math.sin(36 * tau) : 0);

const ACC = 0.26, DEC = 0.2, CRUISE = 1 / (1 - ACC / 2 - DEC / 2);
/** A turning ring: slow to get going, steady, then braked. */
const turnBase = (u: number) =>
  u <= 0 ? 0 : u >= 1 ? 1 : u < ACC ? (CRUISE * u * u) / (2 * ACC) : u < 1 - DEC ? CRUISE * (u - ACC / 2) : 1 - (CRUISE * (1 - u) * (1 - u)) / (2 * DEC);
const turnInv = (b: number) => {
  const b1 = (CRUISE * ACC) / 2, b2 = 1 - (CRUISE * DEC) / 2;
  return b <= b1 ? Math.sqrt((2 * ACC * b) / CRUISE) : b <= b2 ? b / CRUISE + ACC / 2 : 1 - Math.sqrt((2 * DEC * (1 - b)) / CRUISE);
};

export function turnAt(k: Turn, t: number) {
  const u = (t - k.t) / k.d, n = k.to - k.from;
  if (u >= 1) return k.to + Math.sign(n) * -settle(t - k.t - k.d, 0.014);
  const x = turnBase(u) * Math.abs(n);
  return k.from + Math.sign(n) * (x - (k.detent / TAU) * Math.sin(TAU * x));
}
export function keyAt(k: Key, t: number) {
  const u = (t - k.t) / k.d;
  if (k.to >= k.from) {
    const h = k.to - k.from;
    return u >= 1 ? k.to + settle(t - k.t - k.d, 0.011 * Math.min(1, h)) : k.from + h * riseEase(u);
  }
  const h = k.from - k.to;
  return u >= 1 ? k.to - settle(t - k.t - k.d, 0.008 * Math.min(1, h)) : k.from - h * sinkEase(u);
}

/** Last entry that has started by time t (entries are in time order), or -1. */
export function lastKey(list: { t: number }[], t: number) {
  let lo = 0, hi = list.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

// ------------------------------------------------------------------ reading the score

export const groupN = (g: number) => (g < RINGS ? ringN(g) : CORR_N[g - RINGS]);

export function rotAt(c: Cycle, g: number, t: number, start: number[]) {
  const l = c.turns[g], i = lastKey(l, t);
  return i < 0 ? start[g] : turnAt(l[i], t);
}

export function raiseAt(c: Cycle, b: number, t: number) {
  const l = c.keys[b], i = lastKey(l, t);
  return i < 0 ? 0 : keyAt(l[i], t);
}

export function swellAt(c: Cycle, theta: number, r: number, t: number) {
  let k = 1;
  for (const s of c.swells) {
    if (t <= s.t0 || t >= s.t1) continue;
    const env = smooth(s.t0, s.t0 + s.fade, t) * (1 - smooth(s.t1 - s.fade, s.t1, t));
    const w = 0.5 + 0.5 * Math.cos(s.arms * theta + s.twist * r - s.speed * (t - s.t0));
    k *= 1 - s.amp * env * Math.pow(w, s.pow);
  }
  return k;
}

export function pulseAt(list: Pulse[], x: number, z: number, t: number) {
  let y = 0;
  for (const p of list) {
    const tau = t - p.t;
    if (tau <= 0) continue;
    const d = Math.hypot(x - p.x, z - p.z), q = (d - p.v * tau) / p.w;
    if (q < -4 || q > 3) continue;
    y += p.amp * Math.exp(-q * q) * (1 - smooth(p.reach * 0.45, p.reach, d)) * smooth(0, 0.25, tau);
  }
  return y;
}

export interface OrbState { on: boolean; x: number; y: number; z: number; vx: number; vz: number; power: number; far: number; s: number }
/** Where the little sun is and how bright. `far` runs 0..1 as it leaves for (or comes from) the horizon. */
export function orbAt(c: Cycle, t: number, out: OrbState): OrbState {
  const o = c.orb, n = o.x.length;
  out.on = t > o.tIn && t < c.ph.release + 5.2;
  out.far = 0; out.power = 1; out.s = 0;
  const bob = 0.05 * Math.sin(t * 1.7) + 0.03 * Math.sin(t * 2.9 + 1);
  if (!out.on) { out.x = 0; out.y = 0.9; out.z = 0; out.vx = out.vz = 0; out.power = 0; return out; }
  if (t < o.t0) {
    // In from the horizon along the sun's glitter path, slowing to walking pace at the terrace.
    const T = o.t0 - o.tIn, u = (t - o.tIn) / T, x0 = o.x[0], v = 4.3;
    const far = 420 * Math.pow(1 - u, 3.4);
    out.x = x0 - far - v * T * (1 - u); out.z = 0;
    out.vx = v + (420 * 3.4 * Math.pow(1 - u, 2.4)) / T; out.vz = 0;
    out.y = 0.9 + bob + far * 0.012; out.far = smooth(30, 380, far);
    out.power = smooth(0, 0.2, u);
    return out;
  }
  if (t < o.t1) {
    let lo = 0, hi = n - 1;
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (o.time[m] <= t) lo = m; else hi = m; }
    const dt = Math.max(1e-4, o.time[hi] - o.time[lo]), f = clamp((t - o.time[lo]) / dt, 0, 1);
    out.x = lerp(o.x[lo], o.x[hi], f); out.z = lerp(o.z[lo], o.z[hi], f);
    const a = Math.max(0, lo - 4), b = Math.min(n - 1, hi + 4), ds = Math.hypot(o.x[b] - o.x[a], o.z[b] - o.z[a]) || 1;
    const sp = Math.min(6, o.step / dt);
    out.vx = ((o.x[b] - o.x[a]) / ds) * sp; out.vz = ((o.z[b] - o.z[a]) / ds) * sp;
    out.y = 0.9 + bob; out.s = (lo + f) * o.step;
    return out;
  }
  // At rest over the dais, then away east.
  const lift = smooth(o.t1, o.t1 + 2.6, t);
  out.vx = out.vz = 0; out.x = 0; out.z = 0;
  out.y = 0.9 + bob + lift * 0.32;
  out.power = 1 + 0.9 * smooth(c.ph.align, c.ph.alignEnd, t) + 1.6 * Math.exp(-Math.abs(t - c.ph.alignEnd) * 2.2) * (t > c.ph.alignEnd ? 1 : 0);
  if (t > o.tRel) {
    const q = t - o.tRel, k = q / 4.6;
    const x = 520 * Math.pow(k, 3.1);
    out.x = x; out.vx = (520 * 3.1 * Math.pow(k, 2.1)) / 4.6;
    out.y += Math.min(9, x * 0.02); out.far = smooth(60, 480, x);
    out.power *= 1 - smooth(4.2, 5.2, q);
  }
  return out;
}

/** How brightly each ring's metal line glows after it locks. */
export function ringGlow(c: Cycle, i: number, t: number) {
  const a = c.locks[i];
  if (t < a) return 0;
  return (1 + 2.2 * Math.exp(-(t - a) * 3.2)) * (1 - smooth(c.ph.release + 0.4, c.ph.release + 3.6, t));
}

// ------------------------------------------------------------------ writing the score

type Phase = (ring: number, theta: number, r: number, k: number) => number;

export function buildCycle(B: Blocks, seed: number, index: number, startRot: number[]): Cycle {
  const R = rng((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const keys: Key[][] = Array.from({ length: B.dyn }, () => []);
  const turns: Turn[][] = Array.from({ length: GROUPS }, () => []);
  const events: Ev[] = [];
  const swells: Swell[] = [];
  const pulses: Pulse[] = [];
  const names: string[] = [];
  const rot = startRot.slice();
  const up = new Float32Array(B.dyn); // where each block will have got to
  const pending = new Array<number>(RINGS).fill(0); // turns a ring still owes before its gates line up

  const slotOf = (b: number) => mod(B.idx[b] + rot[B.group[b]] + (B.group[b] < RINGS ? pending[B.group[b]] : 0), groupN(B.group[b]));
  const thetaOf = (b: number) => mod(B.theta[b] + (rot[B.group[b]] * TAU) / groupN(B.group[b]), TAU);
  const isWall = (b: number) => B.group[b] < RINGS;
  const ringOf = (b: number) => (isWall(b) ? B.group[b] : B.group[b] - RINGS + 0.5);

  const move = (b: number, t: number, d: number, to: number, quiet = false) => {
    const from = up[b];
    if (Math.abs(from - to) < 1e-3) return;
    const l = keys[b], last = l[l.length - 1];
    if (last && t < last.t + last.d) t = last.t + last.d + 0.02;
    l.push({ t, d, from, to });
    up[b] = to;
    if (quiet) return;
    const h = Math.abs(to - from), mass = isWall(b) ? 1 : 0.55;
    if (to > from) { events.push({ t, type: 'lift', id: b, v: h * mass }, { t: t + d, type: 'seat', id: b, v: h * mass }); }
    else events.push({ t, type: 'sink', id: b, v: h * mass }, { t: t + d, type: 'thud', id: b, v: h * mass });
  };
  const turn = (g: number, t: number, d: number, steps: number, detent: number, lock = false) => {
    if (!steps) return;
    const l = turns[g], last = l[l.length - 1];
    if (last && t < last.t + last.d) t = last.t + last.d + 0.05;
    l.push({ t, d, from: rot[g], to: rot[g] + steps, detent });
    rot[g] += steps;
    events.push({ t, type: 'ring', id: g, v: d });
    const n = Math.abs(steps);
    for (let i = 1; i < n; i++) events.push({ t: t + d * turnInv(i / n), type: 'tick', id: g, v: detent });
    events.push({ t: t + d, type: lock ? 'lock' : 'stop', id: g, v: 1 });
    return t + d;
  };

  const closed = new Set<number>(); // gates of the night maze that wait for the little sun before opening
  const want = (b: number, m: Maze) => {
    const g = B.group[b], s = slotOf(b);
    if (g < RINGS) return m.gates[g][s] && !closed.has(g * 1000 + s) ? 0 : 1;
    return m.bars[g - RINGS][s] ? 1 : 0;
  };

  // ---- ways for the walls to come up (or go down): when each block starts, 0..1
  const a0 = R.f() * TAU, sgn = R.f() < 0.5 ? 1 : -1;
  const frac = (th: number) => mod(sgn * (th - a0), TAU) / TAU;
  const fold = (th: number) => Math.abs(angDiff(th, a0)) / Math.PI;
  const px = Math.cos(a0) * 17, pz = Math.sin(a0) * 17;
  const patterns: Record<string, Phase> = {
    bloom: (i, th) => (i / 8) * 0.7 + fold(th) * 0.3,
    inward: (i, th) => ((8 - i) / 8) * 0.7 + fold(th) * 0.3,
    spiral: (i, th) => (i + frac(th) * 3.4) / 11.4,
    clock: (i, th) => frac(th) * 0.86 + (i / 8) * 0.14,
    dominoes: (i, th) => (i % 2 ? 1 - frac(th) : frac(th)) * 0.82 + (i / 8) * 0.18,
    shore: (_i, th, r) => Math.hypot(r * Math.cos(th) - px, r * Math.sin(th) - pz) / 45,
    petals: (i, th) => Math.abs(mod((th - a0) * 6 / TAU, 1) - 0.5) * 0.9 + (i / 8) * 0.55,
    rain: (_i, _th, _r, k) => k,
  };

  const raiseAll = (t0: number, span: number, name: string, m: Maze) => {
    names.push(name);
    const f = patterns[name];
    let end = 0;
    for (let b = 0; b < B.dyn; b++) {
      const w = want(b, m);
      if (!w) continue;
      const k = clamp(f(ringOf(b), thetaOf(b), B.R[b], B.seed[b]), 0, 1);
      const late = isWall(b) ? 0 : 0.9; // barriers follow the walls they join
      const t = t0 + k * span + late + (B.seed[b] - 0.5) * 0.12, d = 2.35 + 0.5 * B.seed[(b * 7) % B.dyn];
      move(b, t, d, 1);
      end = Math.max(end, t + d);
    }
    return end;
  };

  /** Turn rings by `steps` and swap whichever walls differ so the stones end up as maze `m`. */
  const rearrange = (t0: number, span: number, m: Maze, steps: number[], when: (g: number) => [number, number], detent: number) => {
    let end = t0;
    for (let g = 0; g < GROUPS; g++) {
      if (!steps[g]) continue;
      const [t, d] = when(g);
      end = Math.max(end, turn(g, t, d, steps[g], detent) ?? 0);
    }
    for (let b = 0; b < B.dyn; b++) {
      const w = want(b, m);
      if (w === up[b]) continue;
      const k = 0.12 + 0.62 * B.seed[b];
      const d = w ? 2.3 : 1.7;
      move(b, t0 + k * span, d, w);
      end = Math.max(end, t0 + k * span + d);
    }
    return end;
  };

  // ---- the daytime movements
  const mazeFor = () => genMaze(R, 1, 30);
  const movements: Record<string, (t0: number) => number> = {
    // Neighbouring rings turn opposite ways, all together.
    counter: (t0) => {
      const steps = Array.from({ length: GROUPS }, (_, g) => (g < RINGS ? (g % 2 ? -1 : 1) * R.int(5, 7) : g % 2 ? 0 : (g % 4 ? -1 : 1) * R.int(7, 10)));
      return rearrange(t0, 9.5, mazeFor(), steps, (g) => [t0 + (g < RINGS ? g * 0.2 : 0.6 + (g - RINGS) * 0.2), g < RINGS ? 9.2 : 8.2], 0.3);
    },
    // One ring at a time, like dialling a safe.
    dial: (t0) => {
      const inward = R.f() < 0.6;
      const steps = Array.from({ length: GROUPS }, (_, g) => (g < RINGS ? (g % 2 ? -1 : 1) * R.int(3, 5) : 0));
      return rearrange(t0, 11, mazeFor(), steps, (g) => [t0 + (inward ? 8 - g : g) * 1.12, 2.7], 0.72);
    },
    // A wave rolls round and presses the walls under.
    swell: (t0) => {
      const arms = R.pick([2, 3, 3, 5]), dir = R.f() < 0.5 ? 1 : -1;
      swells.push({ t0, t1: t0 + 13.5, fade: 2.8, arms, speed: dir * (arms === 5 ? 2.1 : 1.65), amp: 0.93, twist: dir * R.pick([0.11, 0.2, -0.14]), pow: 1.6 });
      events.push({ t: t0 + 0.8, type: 'pulse', id: -1, v: 0.6 });
      return t0 + 13.5;
    },
    // Every other stone drops while its neighbours stand, then they change places.
    teeth: (t0) => {
      const d = 1.9;
      for (let b = 0; b < B.dyn; b++) {
        if (!isWall(b) || up[b] !== 1) continue;
        const odd = (B.idx[b] + B.group[b]) % 2, k = frac(thetaOf(b)) * 3.4 + ringOf(b) * 0.12;
        if (odd) { move(b, t0 + k, d, 0.16); move(b, t0 + k + 3.9, d + 0.3, 1); }
        else { move(b, t0 + k + 3.7, d, 0.16); move(b, t0 + k + 7.4, d + 0.3, 1); }
      }
      return t0 + 13.6;
    },
    // The rings wind up into a spiral, further out turning further.
    twist: (t0) => {
      const dir = R.f() < 0.5 ? 1 : -1;
      const steps = Array.from({ length: GROUPS }, (_, g) => (g < RINGS ? dir * (2 + g) : 0));
      return rearrange(t0, 10, mazeFor(), steps, () => [t0, 10.4], 0.18);
    },
    // The middle rises into a tower and the rim sinks; then the bowl; then level again.
    tower: (t0) => {
      for (let b = 0; b < B.dyn; b++) {
        if (up[b] !== 1) continue;
        const i = ringOf(b), wall = isWall(b);
        const hi = lerp(1.48, 0.42, i / 8), lo = lerp(0.42, 1.42, i / 8);
        const k = i * 0.11 + 0.25 * B.seed[b];
        move(b, t0 + k, 3.1, wall ? hi : Math.min(hi, 1.08));
        move(b, t0 + k + 4.6, 3.5, wall ? lo : Math.min(lo, 1.08));
        move(b, t0 + k + 9.4, 2.9, 1);
      }
      return t0 + 13.7;
    },
  };

  // ------------------------------------------------ the day, start to finish
  const ph = {} as Phases;
  const day1 = genMaze(R, 1, 30);
  ph.rise = 7.2;
  pulses.push({ t: 4.4, x: 0, z: 0, amp: 0.13, v: 9, w: 1.5, reach: 34 });
  events.push({ t: 4.4, type: 'pulse', id: 0, v: 1 });
  const pats = Object.keys(patterns);
  // The first day always opens with the bloom; after that, whatever the seed says.
  ph.riseEnd = raiseAll(ph.rise, 13.2, index === 0 ? 'bloom' : R.pick(pats), day1);

  const pool = R.shuffle(Object.keys(movements));
  if (index === 0) { pool.splice(pool.indexOf('counter'), 1); pool.unshift('counter'); }
  ph.dayA = ph.riseEnd + 1.6;
  names.push(pool[0]); ph.dayAEnd = movements[pool[0]](ph.dayA);
  ph.dayB = ph.dayAEnd + 1.6;
  names.push(pool[1]); ph.dayBEnd = movements[pool[1]](ph.dayB);

  // ---- the night's maze, with some of its gates not yet where they should be
  const night = genMaze(R, 1, 320);
  const crossings = night.route.map((l, i) => ({ l, i })).filter((q) => q.l.kind === 'gate') as { l: Extract<Leg, { kind: 'gate' }>; i: number }[];
  const firstUse = new Map<number, number>();
  crossings.forEach((q, i) => { if (!firstUse.has(q.l.ring)) firstUse.set(q.l.ring, i); });
  const turners = new Set<number>(); // indices into crossings
  const able = [...firstUse].filter(([ring, i]) => ring > 0 && ring < RINGS - 1 && i > 1 && i < crossings.length - 1).map(([, i]) => i);
  R.shuffle(able).slice(0, 3).forEach((i) => turners.add(i));
  crossings.forEach((q, i) => {
    if (turners.has(i)) pending[q.l.ring] = (R.f() < 0.5 ? 1 : -1) * R.int(2, 4);
    else if (i > 0 && R.f() < 0.55) closed.add(q.l.ring * 1000 + q.l.slot);
  });
  ph.dayC = ph.dayBEnd + 1.4;
  {
    const steps = Array.from({ length: GROUPS }, (_, g) => (g < RINGS ? (g % 2 ? 1 : -1) * R.int(4, 6) : R.f() < 0.5 ? R.pick([-1, 1]) * R.int(5, 9) : 0));
    names.push('settle');
    ph.dayCEnd = rearrange(ph.dayC, 9.5, night, steps, (g) => [ph.dayC + (g < RINGS ? (8 - g) * 0.28 : 0.5), g < RINGS ? 8.6 : 7.6], 0.34);
  }

  // ---- the little sun's walk
  ph.sunset = ph.dayCEnd + 5.5;
  ph.orbIn = ph.sunset + 0.6;
  const path = routePath(night.route, 36);
  const n = path.x.length;
  const speed = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 12), b = Math.min(n - 1, i + 12);
    const chord = Math.hypot(path.x[b] - path.x[a], path.z[b] - path.z[a]), run = (b - a) * path.step;
    speed[i] = lerp(3.5, 5.9, smooth(0.86, 0.985, chord / run));
  }
  // It has to wait at walls that have not turned yet.
  const stops: { s: number; wait: number; i: number }[] = [];
  turners.forEach((i) => stops.push({ s: path.gateS[i] - Math.round((PITCH / 2 + 0.35) / path.step), wait: R.range(1.1, 1.7), i }));
  for (const st of stops) for (let k = -2; k <= 2; k++) speed[clamp(st.s + k, 0, n - 1)] = 0.35;
  speed[n - 1] = 0.3;
  const acc = 4.2;
  for (let i = 1; i < n; i++) speed[i] = Math.min(speed[i], Math.sqrt(speed[i - 1] ** 2 + 2 * acc * path.step));
  for (let i = n - 2; i >= 0; i--) speed[i] = Math.min(speed[i], Math.sqrt(speed[i + 1] ** 2 + 2 * acc * path.step));
  const time = new Float32Array(n);
  const tStart = ph.orbIn + 9.5;
  let tt = tStart;
  const waitAt = new Map(stops.map((q) => [q.s, q.wait]));
  for (let i = 0; i < n; i++) { time[i] = tt; tt += path.step / Math.max(0.2, speed[i]) + (waitAt.get(i) ?? 0); }
  const gateT = path.gateS.map((s) => time[Math.min(n - 1, s)]);
  const orb: OrbTrack = { x: path.x, z: path.z, time, step: path.step, t0: tStart, t1: time[n - 1], tIn: ph.orbIn, tRel: 0, gateT };
  ph.run = tStart; ph.runEnd = orb.t1;
  events.push({ t: ph.orbIn, type: 'orbIn', id: 0, v: 1 }, { t: ph.runEnd, type: 'arrive', id: 0, v: 1 });

  const blockAt = (ring: number, slot: number) => B.ringStart[ring] + mod(slot - rot[ring], ringN(ring));
  // Doors sink just in time, rings turn while it waits, and gates close behind it.
  const lastUse = new Map<number, number>();
  crossings.forEach((q, i) => lastUse.set(q.l.ring, i));
  crossings.forEach((q, i) => {
    const { ring, slot } = q.l;
    if (turners.has(i)) {
      const st = stops.find((s) => s.i === i)!, steps = pending[ring];
      const d = 1.5 + 0.42 * Math.abs(steps), arrive = time[st.s] + st.wait * 0.86;
      pending[ring] = 0;
      turn(ring, arrive - d, d, steps, 0.6);
    } else if (closed.has(ring * 1000 + slot)) {
      closed.delete(ring * 1000 + slot);
      const b = blockAt(ring, slot);
      move(b, gateT[i] - 2.05, 1.45, 0);
      events.push({ t: gateT[i] - 2.05, type: 'door', id: b, v: 1 });
    }
    if (i > 0 && R.f() < 0.7) move(blockAt(ring, slot), gateT[i] + 0.75, 2.1, 1); // seal
  });
  // Rings it has finished with drift round behind it.
  for (const [ring, i] of lastUse) {
    const t = gateT[i] + 3.4;
    if (ring === 0 || t > ph.runEnd - 6 || i >= crossings.length - 1) continue;
    turn(ring, t + R.f() * 2, 7.5, (R.f() < 0.5 ? 1 : -1) * R.int(3, 5), 0.3);
  }

  // ---- the rings lock into line, inside to outside, each a little quicker than the last
  ph.align = ph.runEnd + 2.4;
  const locks: number[] = [];
  let ta = ph.align;
  for (let i = 0; i < RINGS; i++) {
    const nI = ringN(i), prev = turns[i][turns[i].length - 1];
    let best = 0, dist = 1e9;
    for (let s = 0; s < nI; s++) {
      if (up[blockAt(i, s)] > 0) continue;
      let k = mod(-s, nI); if (k > nI / 2) k -= nI;
      const cost = Math.abs(k) < 2 ? 50 : Math.abs(k);
      if (cost < dist) { dist = cost; best = k; }
    }
    if (dist > 11) best = (i % 2 ? 1 : -1) * R.int(4, 7); // no gate near: turn anyway and open one
    const d = 1.75 + Math.min(1.5, Math.abs(best) * 0.12);
    let t = ta - 0.55 * d;
    if (prev) t = Math.max(t, prev.t + prev.d + 0.05);
    const end = turn(i, t, d, best, 0.55, true)!;
    const g = blockAt(i, 0);
    if (up[g] > 0) move(g, end - 1.35, 1.3, 0);
    locks.push(end);
    // Barriers across the line get out of the way.
    if (i < COURSES) {
      const c = i, m = CORR_N[c];
      for (let s = 0; s < m; s++) {
        const a = angDiff((s * TAU) / m, 0) * corrR(c);
        const b = B.corrStart[c] + mod(s - rot[RINGS + c], m);
        if (Math.abs(a) < 2.4 && up[b] > 0) move(b, end - 1.2, 1.3, 0);
      }
    }
    ta = Math.max(end, ta) + lerp(1.42, 0.86, i / 8);
  }
  ph.alignEnd = locks[RINGS - 1];
  ph.release = ph.alignEnd + 2.6;
  orb.tRel = ph.release;
  events.push({ t: ph.release, type: 'release', id: 0, v: 1 }, { t: ph.release + 4.6, type: 'gone', id: 0, v: 1 });

  // ---- everything goes back under, from the open line round to the west
  ph.sink = ph.release + 1.1;
  ph.sinkEnd = 0;
  for (let b = 0; b < B.dyn; b++) {
    if (up[b] <= 0) continue;
    const t = ph.sink + (Math.abs(angDiff(thetaOf(b), 0)) / Math.PI) * 4.4 + (B.R[b] / 28) * 1.1 + 0.25 * B.seed[b], d = 1.9 + 0.3 * B.seed[b];
    move(b, t, d, 0);
    ph.sinkEnd = Math.max(ph.sinkEnd, t + d);
  }
  events.sort((a, b) => a.t - b.t);
  const first: Cycle['first'] = [];
  for (const e of events) { if (e.t > ph.rise + 2.6) break; if (e.type === 'lift' && isWall(e.id)) first.push({ t: e.t, r: B.R[e.id], a: mod(B.theta[e.id] + (startRot[B.group[e.id]] * TAU) / groupN(B.group[e.id]), TAU) }); }
  return {
    index, seed, length: ph.sinkEnd + 3.2, keys, turns, swells, pulses, events, orb, locks, ph, names,
    endRot: rot.map((r, g) => mod(r, groupN(g))), night, first,
  };
}

/** Top height of a block given its raise value (1 = normal). */
export const topOf = (B: Blocks, b: number, y: number) => (y <= 1 ? lerp(FLOOR_Y, B.high[b], y) : B.high[b] + (y - 1) * (B.high[b] - FLOOR_Y));
export { ringR };
