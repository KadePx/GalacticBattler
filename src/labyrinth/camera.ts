// The camera. Left alone it films the day, cutting where the score cuts; take hold of the picture and it is
// yours to turn. No graphics code in here, so the shots can be checked for collisions without a screen.
import { sunAz } from './day';
import { PITCH, RINGS, TAU, angDiff, clamp, lerp, ringR, rng, smooth } from './layout';
import { type Cycle, type OrbState, orbAt, raiseAt, rotAt, groupN, topOf } from './score';
import type { World } from './world';

/** Where the camera is, what it looks at, its height of view in degrees, and how open the lens is (0..1). */
export interface Pose { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number; open: number; focus: number }
export const pose0 = (): Pose => ({ px: 34, py: 21, pz: 30, lx: 0, ly: 0, lz: 0, fov: 38, open: 0, focus: 40 });

type P3 = readonly [number, number, number];
export interface Take {
  name: string; t0: number; t1: number;
  /** How much of its width the picture needs: on a tall screen the camera steps back by this much. */
  wide: number;
  /** Keep above whatever stone comes up underneath. */
  clear?: boolean;
  /** ...within this many metres (small in the corridors, where the walls are always near). */
  reach?: number;
  at(t: number, u: number, o: Pose): void;
  lift?: Float32Array;
}

const put = (o: Pose, p: P3, l: P3, fov: number, open = 0, focus = 0) => {
  o.px = p[0]; o.py = p[1]; o.pz = p[2]; o.lx = l[0]; o.ly = l[1]; o.lz = l[2]; o.fov = fov; o.open = open; o.focus = focus;
};
const mix3 = (a: P3, b: P3, u: number): P3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const polar = (r: number, a: number, y: number): P3 => [Math.cos(a) * r, y, Math.sin(a) * r];

// ------------------------------------------------------------------ following the little sun
const O = {} as OrbState;
/** How far along its path it is at time t, evened out so it does not stop dead when the sun waits. */
function along(c: Cycle, t: number) {
  let s = 0;
  for (let i = -4; i <= 4; i++) { const q = clamp(t + i * 0.16, c.orb.tIn + 0.01, c.orb.t1 - 0.01); orbAt(c, q, O); s += q < c.orb.t0 ? O.x - c.orb.x[0] : O.s; }
  return s / 9;
}
/** The point that far along the path; before its start, straight out over the lake to the west. */
function pathAt(c: Cycle, s: number): [number, number] {
  const o = c.orb, n = o.x.length;
  if (s <= 0) return [o.x[0] + s, o.z[0]];
  const f = Math.min(n - 1.001, s / o.step), i = Math.floor(f), k = f - i;
  return [lerp(o.x[i], o.x[i + 1], k), lerp(o.z[i], o.z[i + 1], k)];
}
function easedPath(c: Cycle, s: number, spread: number): [number, number] {
  let x = 0, z = 0;
  for (let i = -3; i <= 3; i++) { const p = pathAt(c, s + (i / 3) * spread); x += p[0]; z += p[1]; }
  return [x / 7, z / 7];
}
function around(c: Cycle, t: number, spread: number): [number, number] {
  let x = 0, z = 0;
  for (let i = -5; i <= 5; i++) { orbAt(c, clamp(t + (i / 5) * spread, c.orb.tIn + 0.01, c.ph.release), O); x += Math.max(O.x, -95); z += O.z; }
  return [x / 11, z / 11];
}

// ------------------------------------------------------------------ the film
/** A day's shots, in order, with no gaps. `calm` keeps the camera still in each one. */
export function planDay(c: Cycle, calm = false): Take[] {
  const R = rng((Math.imul(c.seed + 11, 0x9e3779b1) ^ Math.imul(c.index + 3, 0x85ebca6b)) >>> 0), p = c.ph, list: Take[] = [];
  const s1 = R.f() < 0.5 || c.index === 0 ? 1 : -1; // which side of the sun's line the day is filmed from
  const add = (name: string, t1: number, wide: number, at: Take['at'], clear = true, reach = 1.1) => { const t0 = list.length ? list[list.length - 1].t1 : 0; if (t1 - t0 > 0.5) list.push({ name, t0, t1, wide, clear, reach, at: calm ? (_t, _u, o) => at(lerp(t0, t1, 0.5), 0.5, o) : at }); };
  const move = (a: P3, b: P3, la: P3, lb: P3, f0: number, f1 = f0, open = 0, focus = 0): Take['at'] => (_t, u, o) => put(o, mix3(a, b, u), mix3(la, lb, u), lerp(f0, f1, u), open, focus);
  const orbit = (r0: number, r1: number, a0: number, a1: number, y0: number, y1: number, look: P3, fov: number, look1: P3 = look): Take['at'] => (_t, u, o) => put(o, polar(lerp(r0, r1, u), lerp(a0, a1, u), lerp(y0, y1, u)), mix3(look, look1, u), fov);

  // First light over the empty lake.
  if (c.index % 3 === 1) add('dawn-stones', p.rise - 0.2, 0.2, move([-53, 2.6, 6.6 * s1], [-45, 2.2, 5.6 * s1], [20, 3.4, -1.5 * s1], [20, 3.0, -1.5 * s1], 42));
  else add('dawn', p.rise - 0.2, 0.25, move([-50, 7.6, 19 * s1], [-42.5, 4.6, 14.5 * s1], [20, 4.2, 0], [20, 2.6, 0], 44));

  // The walls come up. Start beside whichever of them moves first.
  const first = firstUp(c, s1), fa = first.a + 0.52 * s1;
  add('emerge', p.rise + 6.6, 0.3, (_t, u, o) => put(o, polar(first.r + lerp(8.2, 9.6, u), fa - 0.10 * u * s1, lerp(1.15, 3.1, u * u)), polar(first.r * 0.82, first.a, 0.75), 44, 0.18, 9));
  if (R.f() < 0.5) add('crane', p.dayA - 0.3, 1, (_t, u, o) => { const e = u * u * (3 - 2 * u); put(o, polar(lerp(33, 38, e), (0.62 + 0.20 * u) * s1, lerp(3.4, 18, e)), [lerp(6, 0, e), lerp(1.2, 0, e), 0], 40); });
  else add('rise-orbit', p.dayA - 0.3, 1, orbit(44, 38, 0.95 * s1, 0.50 * s1, 11, 15, [0, 0.4, 0], 38));

  // The day's movements: each seen first as a pattern, then from among the stones (or the other way round).
  const day = (name: string, t0: number, t1: number, k: number) => {
    const a = R.range(0, TAU), dir = R.f() < 0.5 ? 1 : -1, mid = lerp(t0, t1, 0.52), lit = sunAz(c)((t0 + mid) / 2) + dir * (1.05 + 0.55 * (a / TAU)); // from outside, with the light across the walls
    const over = () => { const h = R.range(54, 62); return (_t: number, u: number, o: Pose) => put(o, polar(1.2, a + dir * 0.30 * u, lerp(h, h - 7, u)), [0, 0, 0], 39); };
    const high = () => orbit(46, 43, a, a + dir * 0.34, 24, 21, [0, -1, 0], 37);
    const rim = () => orbit(33.5, 32.5, lit, lit + dir * 0.30, 6.4, 5.2, [0, 0.6, 0], 42);
    const amongst = () => { const i = R.int(4, 6), r = ringR(i) + 1.4; return (_t: number, u: number, o: Pose) => { const q = a + dir * 0.36 * u; put(o, polar(r, q, 3.9), polar(ringR(i - 2), q + dir * 0.62, 1.0), 46, 0.22, 8.5); }; };
    const low = () => orbit(37, 36, lit, lit + dir * 0.22, 3.9, 3.3, [0, 0.4, 0], 36); // just high enough to see over the first wall
    const along_ = () => { const i = R.int(5, 7), r = ringR(i); return (_t: number, u: number, o: Pose) => { const q = a + dir * 0.12 * u; put(o, polar(r + 0.95, q, 3.15), polar(r - 0.55, q + dir * (4.6 / r), 1.95), 38, 0.85, 4.0); }; };
    const [x, y]: [Take['at'], Take['at']] =
      name === 'swell' ? [low(), high()] : name === 'tower' ? [rim(), high()] : name === 'teeth' ? [high(), amongst()] : name === 'dial' ? [over(), along_()] : k % 2 ? [along_(), over()] : [over(), amongst()];
    add(`${name}-1`, mid, 0.9, x); add(`${name}-2`, t1, 0.8, y);
  };
  day(c.names[1], p.dayA - 0.3, p.dayB - 0.4, 0);
  day(c.names[2], p.dayB - 0.4, p.dayC - 0.4, 1);
  if (R.f() < 0.5 || c.index === 0) add('late', p.dayCEnd - 1.6, 1, (_t, u, o) => put(o, polar(lerp(26, 36, u), (2.5 - 0.42 * u) * s1, lerp(7.5, 14, u)), [0, 0.3, 0], 42));
  else add('late-low', p.dayCEnd - 1.6, 0.7, orbit(34, 33, 2.05 * s1, 1.72 * s1, 4.2, 5.4, [0, 0.8, 0], 42));

  // The sun goes down at the end of the avenue, and a smaller one comes in along its light.
  add('dusk', p.orbIn + 1.4, 0.35, move([37, 7.4, 15.5 * s1], [32.5, 5.4, 12.6 * s1], [-20, 2.4, 0], [-22, 3.0, 0], 41));
  if (c.index % 2 === 0) add('arrival', p.run + 0.9, 0.1, (t, _u, o) => { const g = around(c, t, 1.1), x = clamp(g[0], -90, -27), k = smooth(-62, -34, g[0]); put(o, [-33.6, lerp(2.5, 1.9, k), 8.4 * s1], [lerp(-75, x, 0.35 + 0.65 * k), 1.6, lerp(0, g[1], k)], 46); });
  else add('arrival-in', p.run + 0.9, 0.3, (t, u, o) => { orbAt(c, t, O); const x = clamp(O.x, -110, -24); put(o, [lerp(-9.5, -13, u), 6.6, 8.5 * s1], [x * 0.55 - 14, 0.6, 0], 42); });

  // Its walk through the maze.
  const walk: ((t0: number, t1: number) => void)[] = [
    (_a, b) => add('chase', b, 0, (t, _u, o) => { const q = easedPath(c, along(c, t) - 5.6, 0.55); let dx = 0, dz = 0;
      for (let i = -4; i <= 4; i++) { const w = 5 - Math.abs(i), k = t + i * 0.19, s = along(c, k), a = easedPath(c, s - 5.6, 0.55), f = easedPath(c, s - 1.8, 2.2), g = around(c, k, 0.6), x = lerp(f[0], g[0], 0.4) - a[0], z = lerp(f[1], g[1], 0.4) - a[1], l = Math.hypot(x, z) || 1; dx += (w * x) / l; dz += (w * z) / l; } // turn the head early and slowly
      const l = Math.hypot(dx, dz) || 1; put(o, [q[0], 1.42, q[1]], [q[0] + (dx / l) * 5, 1.02, q[1] + (dz / l) * 5], 56, 0.30, 5.6); }, true, 0.24),
    (_a, b) => add('over', b, 0.2, (t, _u, o) => { const q = around(c, t, 2.6), f = around(c, t, 0.9), r = Math.max(3, Math.hypot(q[0], q[1])), an = Math.atan2(q[1], q[0]) + 0.5 * s1; put(o, polar(r + 7.4, an, 6.3), [f[0], 0.5, f[1]], 40, 0.16, 10); }),
    (_a, b) => { const a = R.range(0, TAU); add('night-plan', b, 1, (_t, u, o) => put(o, polar(1.6, a + 0.22 * u * s1, lerp(80, 74, u)), [0, 0, 0], 40)); },
    (_a, b) => { // it comes round the bend and goes past the lens: found where the corridor runs on unbroken
      let best = 1e9, tm = b, s = 0;
      for (let t = list[list.length - 1].t1 + 3.6; t < Math.min(b + 1.6, c.orb.t1 - 2.4); t += 0.12) {
        const at = along(c, t); let d = Math.abs(t - b + 0.6) * 0.06;
        for (let e = -1.4; e <= 8.4; e += 0.7) { const v = pathAt(c, at - e), ring = (Math.hypot(v[0], v[1]) - ringR(0)) / PITCH, f = ring - Math.floor(ring) - 0.5; d += f * f * (e < 5 ? 9 : 4); }
        if (d < best) { best = d; tm = t; s = at; }
      }
      const q = pathAt(c, s), r = Math.hypot(q[0], q[1]) || 1, k = (r + 0.56) / r, back = easedPath(c, s - 7, 1.2);
      const was = list[list.length - 1]; was.t1 = Math.max(was.t1, tm - 4.4); // no waiting in the dark
      add('pass', tm + 0.5, 0, (_t, u, o) => put(o, [q[0] * k, 0.66 + 0.10 * u, q[1] * k], [back[0], 0.98, back[1]], 56, 0.35, 5), false);
    },
    (_a, b) => add('high-follow', b, 0.35, (t, _u, o) => { const q = around(c, t, 3), f = around(c, t, 1.6); put(o, [q[0] * 0.5 - 3, 22, q[1] * 0.5 + 9 * s1], [f[0] * 0.86, 0, f[1] * 0.86], 40); }),
  ];
  const order = c.index % 2 === 0 ? [0, 1, 2, 3, 0, 4] : [0, 4, 3, 0, 1, 2], span = (p.runEnd - 1.6 - (p.run + 0.9)) / order.length;
  order.forEach((k, i) => { const t0 = p.run + 0.9 + i * span; walk[k](t0, t0 + span); });

  // It rests in the middle, and the rings turn into line round it.
  const L = c.locks, court = Math.min(L[0] + 0.7, p.align + 4), a0 = Math.PI - 0.75 * s1;
  add('court', court, 0, (_t, u, o) => put(o, polar(3.25, a0 + 0.42 * u * s1, lerp(1.25, 1.75, u)), [0, 1.12, 0], 54, 0.35, 3.3), false);
  add('locks', lerp(L[4], L[5], 0.35), 0.8, orbit(29, 27, Math.PI - 0.62 * s1, Math.PI - 0.40 * s1, 8.6, 9.6, [7, 0, 0], 42, [9, 0, 0]));
  add('locks-plan', p.alignEnd + 0.9, 1, (_t, u, o) => put(o, polar(1.3, Math.PI + (0.12 - 0.24 * u) * s1, lerp(60, 54, u)), [0, 0, 0], 39));
  add('release', p.release + 2.5, 0.1, (t, u, o) => { const k = smooth(p.release - 0.2, p.release + 2.2, t); put(o, [lerp(-10.4, -8.6, u), lerp(4.6, 5.0, u), 3.5 * s1], [lerp(7, 40, k), lerp(0.4, 3.2, k), 0], lerp(46, 41, k)); });
  add('sinking', c.length + 0.01, 0.6, (_t, u, o) => put(o, [lerp(-38, -44, u), lerp(12.5, 9.5, u), lerp(20, 18.5, u) * s1], [lerp(4, 14, u), lerp(-0.6, 1.6, u), 0], 43));
  return list;
}

/** The angle and radius of the walls that rise first, on the side with the light. */
function firstUp(c: Cycle, side: number) {
  let best = { r: 7, a: 0.9 * side }, score = 1e9;
  const seen = c.first;
  for (const q of seen) { const a = angDiff(q.a, 0), want = 0.85 * side, s = (q.t - c.ph.rise) * 0.55 + Math.abs(angDiff(a, want)) * 0.8; if (s < score) { score = s; best = { r: q.r, a: q.a }; } }
  return best;
}

// ------------------------------------------------------------------ steering clear of stone
/** Highest stone within `reach` of a point at time t. */
export function stoneAt(W: World, c: Cycle, rot: number[], t: number, x: number, z: number, reach: number) {
  const B = W.B, r = Math.hypot(x, z), a = Math.atan2(z, x); let top = -1;
  for (let b = 0; b < B.dyn; b++) {
    const dr = Math.abs(B.R[b] - r) - B.thick[b]; if (dr > reach) continue;
    const th = B.theta[b] + (rotAt(c, B.group[b], t, rot) * TAU) / groupN(B.group[b]), da = Math.abs(angDiff(a, th)) * B.R[b] - B.half[b];
    if (da > reach || Math.hypot(Math.max(0, dr), Math.max(0, da)) > reach) continue;
    top = Math.max(top, topOf(B, b, raiseAt(c, b, t)));
  }
  if (Math.abs(r) > 34) for (let b = B.dyn; b < B.n; b++) if (B.kind[b] === 4 && Math.hypot(Math.cos(B.theta[b]) * B.R[b] - x, Math.sin(B.theta[b]) * B.R[b] - z) < reach + 1.2) top = Math.max(top, B.low[b]);
  return top;
}

const tall = (aspect: number) => clamp((1.5 - aspect) / 1.04, 0, 1);
/** Fit a shot to the shape of the screen. */
function fit(o: Pose, wide: number, aspect: number) {
  const k = tall(aspect); if (k <= 0) return;
  const s = 1 + 0.42 * k * wide; o.px = o.lx + (o.px - o.lx) * s; o.pz = o.lz + (o.pz - o.lz) * s; if (o.py > 3 || wide > 0.5) o.py = o.ly + (o.py - o.ly) * s;
  o.fov = Math.min(66, o.fov * (1 + 0.30 * k));
}

const STEP = 0.25;
/** Work out how far a shot has to rise, and when, to stay above the stones. */
export function clearTake(T: Take, W: World, c: Cycle, rot: number[], aspect: number) {
  const n = Math.ceil((T.t1 - T.t0) / STEP) + 1, need = new Float32Array(n), o = pose0();
  for (let i = 0; i < n; i++) { const t = Math.min(T.t1, T.t0 + i * STEP); T.at(t, (t - T.t0) / (T.t1 - T.t0), o); fit(o, T.wide, aspect); const top = stoneAt(W, c, rot, t, o.px, o.pz, T.reach ?? 1.1); need[i] = Math.max(0, top + (top > 0 ? 0.75 : 0.4) - o.py); }
  const wide = new Float32Array(n), out = new Float32Array(n), w = 5; // begin early and level off gently
  for (let i = 0; i < n; i++) { let m = 0; for (let k = -w; k <= w; k++) m = Math.max(m, need[clamp(i + k, 0, n - 1)]); wide[i] = m; }
  for (let i = 0; i < n; i++) { let s = 0, q = 0; for (let k = -w; k <= w; k++) { const g = Math.cos((k / (w + 1)) * Math.PI * 0.5) ** 2; s += wide[clamp(i + k, 0, n - 1)] * g; q += g; } out[i] = s / q; }
  T.lift = out;
}
export function takePose(T: Take, t: number, aspect: number, o: Pose) {
  const u = clamp((t - T.t0) / (T.t1 - T.t0), 0, 1); T.at(t, u, o); fit(o, T.wide, aspect);
  if (T.lift) { const f = clamp((t - T.t0) / STEP, 0, T.lift.length - 1), i = Math.min(T.lift.length - 2, Math.floor(f)); o.py += lerp(T.lift[Math.max(0, i)], T.lift[Math.min(T.lift.length - 1, i + 1)], f - i); }
  if (!o.focus) o.focus = Math.hypot(o.px - o.lx, o.py - o.ly, o.pz - o.lz);
}

// ------------------------------------------------------------------ film or hand
export class Camera {
  readonly pose = pose0();
  mode: 'film' | 'free' = 'film';
  /** Stand back and take it all in (while the day is being wound on by hand). */
  aside = false; private wasAside = false;
  /** True for the one frame that starts a new shot. */
  cut = true;
  idle = 0;
  take = '';
  /** Seconds without a touch before the film carries on. */
  patience = 28;
  onMode?: (m: 'film' | 'free') => void;
  private takes: Take[] = []; private c?: Cycle; private now?: Take; private asp = 0;
  private t = { x: 0, y: 0.8, z: 0 }; private r = 40; private az = 0; private el = 0.5; private fov = 42;
  private v = { az: 0, el: 0, r: 0 }; private floor = 0; private held = false;
  constructor(private W: World, private calm = false) {}

  update(dt: number, aspect: number) {
    const W = this.W; this.cut = false; if (Math.abs(aspect - this.asp) > 0.02) { this.asp = aspect; this.takes.forEach((q) => (q.lift = undefined)); }
    if (this.c !== W.cycle) { this.c = W.cycle; this.takes = planDay(W.cycle, this.calm); this.now = undefined; }
    if (this.aside && this.mode === 'film') { const k = tall(aspect), o = this.pose; put(o, polar(46 * (1 + 0.42 * k), 0.95, 23 * (1 + 0.42 * k)), [0, -0.5, 0], Math.min(66, 38 * (1 + 0.30 * k)), 0, 50); if (!this.wasAside) { this.cut = true; this.wasAside = true; } this.now = undefined; this.take = 'aside'; return; }
    this.wasAside = false;
    if (this.mode === 'free') { if (!this.held) this.idle += dt; if (this.idle > this.patience) this.film(); else return this.free(dt); }
    let q = this.now; if (!q || W.t < q.t0 || W.t >= q.t1) { q = this.takes.find((k) => W.t >= k.t0 && W.t < k.t1) ?? this.takes[this.takes.length - 1]; if (q !== this.now) { this.now = q; this.cut = true; } }
    if (q.clear && !q.lift) clearTake(q, W, W.cycle, W.startRot, aspect);
    this.take = q.name; takePose(q, W.t, aspect, this.pose);
  }
  /** Time has jumped: start from whatever shot belongs here. */
  reset() { this.now = undefined; }

  // ---- by hand
  private turn(m: 'film' | 'free') { if (this.mode !== m) { this.mode = m; this.onMode?.(m); } }
  film() { if (this.mode === 'film') return; this.turn('film'); this.now = undefined; }
  /** Take the camera from the film exactly where it is. */
  take_() {
    this.idle = 0; if (this.mode === 'free') return;
    const p = this.pose; let dx = p.lx - p.px, dy = p.ly - p.py, dz = p.lz - p.pz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let d = dy < -0.04 ? (p.py - 0.8) / -dy : 26; d = clamp(d, 5, 62);
    this.t.x = p.px + dx * d; this.t.y = p.py + dy * d; this.t.z = p.pz + dz * d; this.r = d; this.el = Math.asin(clamp(-dy, -0.3, 0.999)); this.az = Math.atan2(-dz, -dx); this.fov = p.fov; this.v.az = this.v.el = this.v.r = 0; this.floor = p.py; this.turn('free');
  }
  hold(on: boolean) { this.held = on; this.idle = 0; }
  /** Turn by fractions of the screen's height. */
  drag(dx: number, dy: number, dt: number) { this.take_(); const k = 2.3 * clamp(this.fov / 42, 0.6, 1.3), a = -dx * k, e = dy * k; this.az += a; this.el += e; const f = 1 / Math.max(dt, 1 / 240); this.v.az = lerp(this.v.az, a * f, 0.5); this.v.el = lerp(this.v.el, e * f, 0.5); }
  zoom(f: number) { this.take_(); this.r = clamp(this.r * f, 4.5, 74); }
  pan(dx: number, dy: number) { this.take_(); const s = this.r * 0.9, c = Math.cos(this.az), n = Math.sin(this.az); this.t.x += (n * dx - c * dy) * s; this.t.z += (-c * dx - n * dy) * s; }
  private free(dt: number) {
    const v = this.v; if (!this.held) { this.az += v.az * dt; this.el += v.el * dt; } const e = Math.exp(-dt * 3.4); v.az *= e; v.el *= e; if (this.held) { v.az *= Math.exp(-dt * 14); v.el *= Math.exp(-dt * 14); }
    const t = this.t, far = Math.hypot(t.x, t.z), k = 1 - Math.exp(-dt * 2.2); if (far > 27) { t.x *= 27 / far; t.z *= 27 / far; }
    t.y = lerp(t.y, 0.8, k); this.fov = lerp(this.fov, 42, k * 0.6); this.el = clamp(this.el, 0.03, 1.545); // straight down has no up
    const p = this.pose, ce = Math.cos(this.el), x = t.x + Math.cos(this.az) * ce * this.r, z = t.z + Math.sin(this.az) * ce * this.r; let y = t.y + Math.sin(this.el) * this.r;
    let top = -1; const B = this.W.B, W = this.W, rr = Math.hypot(x, z), an = Math.atan2(z, x);
    if (rr < ringR(RINGS - 1) + 2) for (let b = 0; b < B.dyn; b++) { const dr = Math.abs(B.R[b] - rr) - B.thick[b]; if (dr > 1 || W.top[b] <= top) continue; if (Math.abs(angDiff(an, W.theta[b])) * B.R[b] - B.half[b] < 1) top = W.top[b]; }
    const need = Math.max(0.55, top + 0.7); this.floor = need > this.floor ? lerp(this.floor, need, 1 - Math.exp(-dt * 9)) : lerp(this.floor, need, 1 - Math.exp(-dt * 1.6)); y = Math.max(y, Math.min(this.floor, need + 3), top + 0.25);
    p.px = x; p.py = y; p.pz = z; p.lx = t.x; p.ly = t.y; p.lz = t.z; p.fov = Math.min(66, this.fov * (1 + 0.30 * tall(this.asp))); p.open = 0; p.focus = this.r; this.take = 'free';
  }
}
