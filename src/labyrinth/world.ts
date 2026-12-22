// The labyrinth right now: reads the score each frame and turns it into heights, angles and events.
import { type Blocks, FLOOR_Y, GROUPS, RINGS, TAU, buildBlocks, clamp } from './layout';
import type { Ask } from './ahead';
import { type Cycle, type Ev, type OrbState, type Pulse, buildCycle, groupN, lastKey, orbAt, pulseAt, raiseAt, ringGlow, rotAt, swellAt, topOf } from './score';

export class World {
  readonly B: Blocks;
  cycle!: Cycle;
  startRot = new Array<number>(GROUPS).fill(0);
  t = 0; // time within the day
  index = 0;
  clock = 0; // time since the page opened (never wraps)
  readonly top: Float32Array; readonly theta: Float32Array; readonly pTop: Float32Array; readonly pTheta: Float32Array;
  readonly glow: Float32Array; readonly age: Float32Array; readonly speed: Float32Array;
  readonly raise: Float32Array;
  readonly orb = { on: false, x: 0, y: 0.9, z: 0, vx: 0, vz: 0, power: 0, far: 0, s: 0 } as OrbState;
  readonly turning = new Float32Array(GROUPS); // radians per second
  readonly touches: Pulse[] = []; // stones the viewer has set ringing
  fired: Ev[] = [];
  private evi = 0;
  private next?: Cycle; private asked = -1; private helper?: Worker | null;

  constructor(private lite: boolean, readonly seed: number, startIndex = 0) {
    this.B = buildBlocks(lite);
    const n = this.B.dyn;
    this.top = new Float32Array(n).fill(FLOOR_Y); this.theta = Float32Array.from(this.B.theta.subarray(0, n)); this.pTop = this.top.slice(); this.pTheta = this.theta.slice();
    this.glow = new Float32Array(n); this.age = new Float32Array(n).fill(1000); this.speed = new Float32Array(n); this.raise = new Float32Array(n);
    this.index = startIndex;
    this.cycle = buildCycle(this.B, seed, this.index, this.startRot);
  }

  /** Jump to a moment (tests, and the first frame). */
  seek(t: number) {
    this.t = t; this.fired = [];
    const ev = this.cycle.events;
    this.evi = 0;
    while (this.evi < ev.length && ev[this.evi].t <= t) this.evi++;
    this.pose(1 / 60);
    for (let b = 0; b < this.B.dyn; b++) {
      const l = this.cycle.keys[b];
      let i = lastKey(l, t);
      while (i > 0 && l[i - 1].to > 0.1) i--;
      this.age[b] = this.top[b] <= 0 ? 0 : i < 0 ? 1000 : Math.max(0, t - l[i].t - l[i].d * 0.42);
    }
    this.pTop.set(this.top); this.pTheta.set(this.theta); this.speed.fill(0);
  }
  /** Winding the day on or back by hand: the lake and the air keep their own time. */
  wind(t: number, dt: number) { this.clock += dt; this.seek(clamp(t, 0, this.cycle.length - 0.05)); }

  update(dt: number) {
    this.clock += dt; this.t += dt; this.fired = [];
    if (this.t >= this.cycle.length) {
      this.t -= this.cycle.length;
      this.startRot = this.cycle.endRot; this.index++; this.evi = 0;
      this.cycle = this.next?.index === this.index ? this.next : buildCycle(this.B, this.seed, this.index, this.startRot); this.next = undefined;
    } else if (this.asked !== this.index && this.t > 5) this.ahead();
    const ev = this.cycle.events;
    while (this.evi < ev.length && ev[this.evi].t <= this.t) this.fired.push(ev[this.evi++]);
    for (let i = this.touches.length - 1; i >= 0; i--) if (this.clock - this.touches[i].t > 6) this.touches.splice(i, 1);
    this.pTop.set(this.top); this.pTheta.set(this.theta);
    this.pose(dt);
  }

  /** Have tomorrow ready before it is needed. Without a helper it is simply worked out when the day turns. */
  private ahead() {
    this.asked = this.index; if (typeof Worker === 'undefined' || this.helper === null) return;
    try {
      if (!this.helper) { this.helper = new Worker(new URL('./ahead.ts', import.meta.url), { type: 'module' }); this.helper.onmessage = (e: MessageEvent<Cycle>) => { this.next = e.data; }; this.helper.onerror = () => { this.helper = null; }; }
      this.helper.postMessage({ lite: this.lite, seed: this.seed, index: this.index + 1, rot: this.cycle.endRot } satisfies Ask);
    } catch { this.helper = null; }
  }

  private rot = new Float32Array(GROUPS);
  private pose(dt: number) {
    const { B, cycle: c, t } = this;
    for (let g = 0; g < GROUPS; g++) {
      const r = (rotAt(c, g, t, this.startRot) * TAU) / groupN(g);
      this.turning[g] = Math.abs(r - this.rot[g]) > 1 ? 0 : (r - this.rot[g]) / Math.max(1e-4, dt);
      this.rot[g] = r;
    }
    const swells = c.swells.some((s) => t > s.t0 && t < s.t1), pulses = c.pulses.some((p) => t > p.t && t < p.t + 8), touch = this.touches.length > 0;
    const ringG = Array.from({ length: RINGS }, (_, i) => ringGlow(c, i, t));
    for (let b = 0; b < B.dyn; b++) {
      const g = B.group[b], th = B.theta[b] + this.rot[g], wall = g < RINGS;
      let y = raiseAt(c, b, t);
      this.raise[b] = y;
      if (swells && y > 0.02) y *= swellAt(c, th, B.R[b], t);
      let top = topOf(B, b, y);
      if (pulses || touch) {
        const x = Math.cos(th) * B.R[b], z = Math.sin(th) * B.R[b];
        if (pulses) top += pulseAt(c.pulses, x, z, t);
        if (touch) top += pulseAt(this.touches, x, z, this.clock);
      }
      const was = this.top[b];
      this.theta[b] = th; this.top[b] = top;
      this.speed[b] = (top - was) / Math.max(1e-4, dt);
      if (Math.abs(this.speed[b]) > 60) this.speed[b] = 0;
      this.age[b] = top <= 0.01 ? 0 : was <= 0.01 ? 0.001 : this.age[b] + dt;
      this.glow[b] = wall ? ringG[g] : 0;
    }
    orbAt(c, t, this.orb);
  }

  /** The block standing at a point, or -1. */
  blockAt(x: number, z: number): number {
    const r = Math.hypot(x, z), th = Math.atan2(z, x);
    let best = -1, d = 1e9;
    for (let b = 0; b < this.B.dyn; b++) {
      if (Math.abs(this.B.R[b] - r) > this.B.thick[b] + 0.02) continue;
      const a = Math.abs(Math.atan2(Math.sin(th - this.theta[b]), Math.cos(th - this.theta[b])));
      if (a < d) { d = a; best = b; }
    }
    return best;
  }
  touch(x: number, z: number, amp = 0.34) {
    if (this.touches.length > 5) this.touches.shift();
    this.touches.push({ t: this.clock, x, z, amp: clamp(amp, 0, 0.6), v: 11, w: 1.35, reach: 19 });
  }
}
