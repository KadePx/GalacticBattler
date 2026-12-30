// The camera, and the hands that move it: drag to move, scroll or pinch to come closer, turn and tilt, or fly somewhere.
import * as THREE from 'three';
import { clamp, F, FH, FW, H, lerp, MG, ss, W, Yc, at as read } from './paper';

/** Where one looks: the middle of the picture on the map, how near (0 the whole land, 1 a street), how far leant over, and turned. */
export interface Place { x: number; y: number; k: number; tilt: number; turn: number }
interface Flight { a: Place; b: Place; t: number; s: number; up: number }
type Spot = [x: number, y: number];
export const NEAR = 15; // the closest the eye gets
const KEYS: Record<string, string> = { ArrowLeft: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'u', w: 'u', ArrowDown: 'd', s: 'd', '+': 'in', '=': 'in', '-': 'out', q: 'ql', e: 'qr', r: 'tu', f: 'td' };
const SIGHT = [0.1, 0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1]; // where along the line from what one looks at to the eye a hill may be in the way
const round = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)); // the short way round

export class View {
  readonly cam = new THREE.PerspectiveCamera(30, 1, 1, 9000); readonly at: Place;
  /** The whole land, as this screen shows it best. */
  readonly home: Place;
  /** How far the eye is from what it looks at, and how much heights are stretched from there. */
  eye = 100; vy = 1; w = 1; h = 1; near = NEAR;
  /** Called once hands take over. */
  used: () => void = () => undefined;
  /** Called when somebody taps the land without dragging it, and when a mouse passes over it. */
  tapped: (x: number, y: number) => void = () => undefined; over: (x: number, y: number) => void = () => undefined;
  private goal = 0; private far = 1500; private lift = 0; private back = 0; private fresh = true; private flight: Flight | null = null; /** What the view goes along with. */ private lead: (() => Partial<Place> | null) | null = null; private pin: Spot | null = null; private glide: Spot = [0, 0]; /** Which keys are down, and what each does. */ private keys = new Map<string, string>(); /** Fingers, or a mouse with a button down. */ private held = new Map<number, Spot>(); private a = new THREE.Vector3(); private judge: () => void = () => undefined;

  constructor(private wide: Partial<Place>, private high: Partial<Place>, w: number, h: number, private calm: boolean) { this.home = { x: 512, y: 418, k: 0, tilt: 0.16, turn: 0 }; this.fit(w, h); this.at = { ...this.home }; this.goal = this.at.k; this.aim(); }
  get flying(): boolean { return !!this.flight; }
  /** Goes along with something that moves, once it has flown there, until a hand takes hold of the land or it is sent elsewhere. */
  ride(to: (() => Partial<Place> | null) | null): void { this.lead = to; }
  get riding(): boolean { return !!this.lead; }
  /** Nothing moves the view, and no hand is on it. */
  get still(): boolean { return !this.flight && !this.lead && !this.held.size && !this.keys.size && !this.glide[0] && !this.glide[1] && Math.abs(this.goal - this.at.k) < 1e-3; }
  /** A tall screen: a phone held upright. */
  get tall(): boolean { return this.h > this.w * 1.15; }
  size(w: number, h: number): void { this.fit(w, h); this.aim(); }
  /** Whether the view rests at this place. */
  isAt(p: Partial<Place>): boolean { return !this.flight && (Object.keys(p) as (keyof Place)[]).every((k) => Math.abs(k === 'turn' ? round(this.at.turn - p.turn!) : this.at[k] - p[k]!) < 0.01); }
  /** A place as this screen shows it best: tall screens may have a view of their own, and windows nearly as high as wide look from further away. */
  framed(p: Partial<Place>, tall?: Partial<Place>): Partial<Place> { const a = this.w / this.h; return a < 1.25 && (tall || this.tall) ? { ...p, ...tall } : a < 1.5 && p.k !== undefined ? { ...p, k: p.k - (0.8 * Math.log(1.5 / a)) / Math.log(this.far / this.near) } : p; }
  /** How near the view is when the eye is this far away. */
  depth(d: number): number { return clamp(1 - Math.log(Math.max(1, d / this.near)) / Math.log(this.far / this.near), 0, 1); }
  /** A view with all these points in it, in the part of the window that is free: left, top, right, bottom. d: no nearer than this. */
  frame(pts: Spot[], free: [number, number, number, number], d = 26, tilt = 0, turn = this.at.turn): Partial<Place> {
    const { w, h } = this, cs = Math.cos(turn), sn = Math.sin(turn), tn = 2 * Math.tan((this.cam.fov * Math.PI) / 360), r = pts.map(([x, y]) => x * cs - y * sn), u = pts.map(([x, y]) => x * sn + y * cs), [r0, r1, u0, u1] = [Math.min(...r), Math.max(...r), Math.min(...u), Math.max(...u)], fw = Math.max(80, free[2] - free[0]) * 0.8, fh = Math.max(80, free[3] - free[1]) * 0.74; let k = 0, flat = 1;
    for (let i = 0; i < 3; i++) { flat = Math.cos(lerp(0.62, 1.02, ss(0.1, 0.9, k)) + tilt); k = this.depth(Math.max(d, (((r1 - r0) / fw) * h) / tn, (((u1 - u0) * flat) / fh) * (h / tn))); } // how steeply one looks depends on how near one is, and the other way round
    const px = (this.near * Math.pow(this.far / this.near, 1 - k) * tn) / h, a = (r0 + r1) / 2 - ((free[0] + free[2]) / 2 - w / 2) * px, b = (u0 + u1) / 2 - (((free[1] + free[3]) / 2 - h / 2) * px) / flat; return { x: a * cs + b * sn, y: b * cs - a * sn, k, tilt, turn };
  }
  /** Finds out how the whole land shows best on a page of this size. */
  private fit(w: number, h: number): void {
    this.w = w; this.h = h; const { home } = this, tn = 2 * Math.tan((this.cam.fov * Math.PI) / 360), a = w / h, f = Math.min(3900, Math.max(700 / tn, 1010 / (tn * a)));
    if (this.tall) Object.assign(home, { x: 540, y: 384, turn: Math.PI / 2, tilt: -0.24, k: 1 - Math.log(Math.max(1010 / tn, 730 / (tn * a)) / NEAR) / Math.log(f / NEAR), ...this.high }); // the land stands on end
    else Object.assign(home, { x: 512, y: 418, k: 0, tilt: 0.16, turn: 0, ...this.wide });
  }
  /** Goes there at once. */
  jump(p: Partial<Place>): void { this.lead = null; Object.assign(this.at, p); this.goal = this.at.k; this.flight = null; this.glide = [0, 0]; this.fresh = true; this.aim(); }
  /** Flies there, higher up the longer the way. */
  go(p: Partial<Place>, seconds?: number): void {
    const a = { ...this.at }, b = { ...a, ...p }; b.turn = a.turn + round(b.turn - a.turn); this.lead = null; this.glide = [0, 0]; if (this.calm) { this.jump(b); return; }
    const way = Math.hypot(b.x - a.x, b.y - a.y) / NEAR, want = 1 - Math.log(Math.max(1, way * 1.1)) / Math.log(this.far / NEAR); this.flight = { a, b, t: 0, s: seconds ?? clamp(1.3 + way * 0.035, 1.4, 3.4), up: clamp(Math.min(a.k, b.k) - want, 0, 0.5) };
  }

  /** How high the ground is, in world coordinates. */
  private ground(x: number, z: number): number { return Math.max(0, Yc(Math.max(0, read(F, FW, FH, x + W / 2 + MG, z + H / 2 + MG)))) * this.vy; }
  /** How high the paper may reach at the most, right under the eye: the sheets of a level end up to two thirds of it above the smooth ground. */
  private paper(x: number, z: number): number { return Yc(Math.max(0, read(F, FW, FH, x + W / 2 - 0.5 + MG, z + H / 2 - 0.5 + MG) + 0.67)) * this.vy; }
  /** How much less the view has to lean, starting at `from`, so that no hill rises to the line of sight at the places `along` it. room: how far above the ground it has to be there. */
  private hidden(from: number, along: number[], room: number): number {
    const { at, eye: d, lean: t } = this, x = at.x - W / 2, z = at.y - H / 2, sx = Math.sin(at.turn) * d, sz = Math.cos(at.turn) * d; let b = from;
    while (t - b > 0.12 && along.some((f) => { const s = Math.sin(t - b) * f, X = x + sx * s, Z = z + sz * s; return this.lift + Math.cos(t - b) * d * f < Math.max(this.ground(X, Z) + d * room * f, f === 1 ? this.paper(X, Z) + Math.min(d, 15) * room : 0); })) b += 0.02; return b;
  }
  get lean(): number { return lerp(0.62, 1.02, ss(0.1, 0.9, this.at.k)) + this.at.tilt; }
  /** Puts the camera where the view says. */
  private aim(): void {
    const { cam, at, w, h } = this, a = w / h, tn = 2 * Math.tan((cam.fov * Math.PI) / 360); this.far = Math.min(3900, Math.max(700 / tn, 1010 / (tn * a))); at.k = clamp(at.k, 0, 1); at.x = clamp(at.x, 10, W - 10); at.y = clamp(at.y, 10, H - 10);
    const d = (this.eye = this.near * Math.pow(this.far / this.near, 1 - at.k)), low = lerp(0.62, 1.02, ss(0.1, 0.9, at.k)); at.tilt = clamp(at.tilt, 0.04 - low, 1.43 - low); const t = this.lean - this.back, x = at.x - W / 2, z = at.y - H / 2, up = this.lift; this.vy = lerp(2.1, 1, ss(0, 0.55, at.k));
    cam.position.set(x + Math.sin(at.turn) * Math.sin(t) * d, up + Math.cos(t) * d, z + Math.cos(at.turn) * Math.sin(t) * d); cam.lookAt(x, up, z); cam.aspect = a; cam.near = d * 0.12; cam.far = d * 5 + 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  /** Which point of the ground is under a point of the screen, in world coordinates. */
  spot(sx: number, sy: number): Spot { const { cam, a } = this; a.set((sx / this.w) * 2 - 1, 1 - (sy / this.h) * 2, 0.5).unproject(cam).sub(cam.position).normalize(); const r = Math.min((cam.position.y - this.lift) / Math.max(0.05, -a.y), this.eye * 4); return [cam.position.x + a.x * r, cam.position.z + a.z * r]; }
  /** Changes the view and slides it so the ground that was under one point of the screen is now under another. */
  private hold(from: Spot, to: Spot, change: () => void): void { const p = this.spot(...from); change(); this.aim(); const q = this.spot(...to); this.at.x += p[0] - q[0]; this.at.y += p[1] - q[1]; this.aim(); }

  /** Moves everything that is under way by dt seconds. */
  step(dt: number): void {
    this.judge(); const { at, keys } = this, down = [...keys.values()], has = (k: string) => (down.includes(k) ? 1 : 0), slow = (k: number) => (this.calm ? 1 : 1 - Math.exp(-dt * k));
    if (keys.size) { const x = has('r') - has('l'), y = has('d') - has('u'), s = this.eye * 0.55 * dt, cs = Math.cos(at.turn), sn = Math.sin(at.turn); at.x += (x * cs + y * sn) * s; at.y += (y * cs - x * sn) * s; if (has('in') || has('out')) { this.pin = null; this.goal = clamp(this.goal + (has('in') - has('out')) * dt * 0.45, 0, 1); } at.turn += (has('ql') - has('qr')) * dt * 1.1; at.tilt += (has('td') - has('tu')) * dt * 0.7; }
    if (this.glide[0] || this.glide[1]) { const g = this.glide, f = Math.exp(-dt * 4.2); at.x += g[0] * dt; at.y += g[1] * dt; g[0] *= f; g[1] *= f; if (Math.hypot(g[0], g[1]) < this.eye * 0.004) g[0] = g[1] = 0; }
    const f = this.flight; if (f) { f.t = Math.min(1, f.t + dt / f.s); const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2, m = clamp((e - 0.08) / 0.84, 0, 1); at.k = this.goal = lerp(f.a.k, f.b.k, e) - f.up * Math.sin(Math.PI * e); at.x = lerp(f.a.x, f.b.x, m); at.y = lerp(f.a.y, f.b.y, m); at.turn = lerp(f.a.turn, f.b.turn, e); at.tilt = lerp(f.a.tilt, f.b.tilt, e); if (f.t >= 1) this.flight = null; }
    const q = f ? null : this.lead?.(); if (q) { const s = slow(5), l = slow(1.6); at.x = lerp(at.x, q.x ?? at.x, s); at.y = lerp(at.y, q.y ?? at.y, s); at.tilt = lerp(at.tilt, q.tilt ?? at.tilt, l); at.turn += round((q.turn ?? at.turn) - at.turn) * l; at.k = this.goal = lerp(at.k, q.k ?? at.k, l); }
    const e = Math.max(0, Yc(Math.max(0, read(F, FW, FH, at.x + MG, at.y + MG)))) * this.vy; this.lift = this.fresh ? e : lerp(this.lift, e, slow(7)); const b = this.hidden(0, SIGHT, 0.06), g = b - this.back; this.back = this.fresh ? b : this.hidden(this.back + clamp(g * slow(g > 0 ? 7 : 2.5), -0.8 * dt, 2.4 * dt), [0.8, 1], 0.025); this.fresh = false; this.aim();
    if (Math.abs(this.goal - at.k) > 1e-4) { const s = this.pin ?? ([this.w / 2, this.h / 2] as Spot); this.hold(s, s, () => { at.k += (this.goal - at.k) * slow(11); }); }
  }

  /** Lets mouse, fingers and keys move the view. */
  listen(c: HTMLElement): void {
    const { at, held } = this, take = () => { this.flight = null; this.lead = null; this.glide = [0, 0]; this.used(); }; let turning = false, turned = -1e9, scale = 1, two: { from: [Spot, Spot]; how: '' | 'pinch' | 'tilt' } | null = null, trail: [t: number, x: number, y: number][] = [], tap = { t: -1e9, x: 0, y: 0, moved: 0 };
    this.judge = () => { // two fingers going up or down side by side tilt the land, anything else pinches and turns it. Asked once a frame, when both have told how far they went
      if (!two || two.how || held.size < 2) return; const { from } = two, [p, q] = [...held.values()], m = [p, q].map((s, i) => [s[0] - from[i][0], s[1] - from[i][1]]), len = m.map((v) => Math.hypot(...v)), far = Math.max(...len), near = Math.min(Math.abs(m[0][1]), Math.abs(m[1][1])), wide = Math.hypot(p[0] - q[0], p[1] - q[1]) - Math.hypot(from[0][0] - from[1][0], from[0][1] - from[1][1]);
      if (far < 9) return; const level = m.every((v, i) => len[i] < 2 || Math.abs(v[1]) > 1.6 * Math.abs(v[0])) && m[0][1] * m[1][1] >= 0 && Math.abs(wide) < far * 0.5; if (level && near < 5 && far < 24) return; two.how = level && near >= 5 ? 'tilt' : 'pinch';
    };
    const closer = (x: number, y: number, by: number) => { this.pin = [x, y]; this.goal = clamp(this.goal + by, 0, 1); };
    addEventListener('contextmenu', (e) => { if (e.target === c || e.timeStamp - turned < 400) e.preventDefault(); }); // also where a turn with the right button ends over the bar
    c.addEventListener('pointerdown', (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* it is gone already */ } if (held.size > 1) return; held.set(e.pointerId, [e.clientX, e.clientY]); turning = e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey; take(); trail = []; two = held.size === 2 ? { from: [...held.values()] as [Spot, Spot], how: '' } : null;
      if (held.size > 1) { tap.t = -1e9; return; } const again = e.timeStamp - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 26 && tap.moved < 9; if (again && !turning) { closer(e.clientX, e.clientY, 0.16); tap.t = -1e9; } else tap = { t: e.timeStamp, x: e.clientX, y: e.clientY, moved: 0 };
    });
    c.addEventListener('pointermove', (e) => {
      const o = held.get(e.pointerId); if (!o) { if (e.pointerType === 'mouse') this.over(e.clientX, e.clientY); return; } if (e.pointerType === 'mouse' && !e.buttons) { up(e); return; } const n: Spot = [e.clientX, e.clientY], dx = n[0] - o[0], dy = n[1] - o[1]; tap.moved += Math.abs(dx) + Math.abs(dy);
      if (two) {
        const other = [...held].find(([k]) => k !== e.pointerId); held.set(e.pointerId, n); if (!other || !two.how) return; const b = other[1];
        if (two.how === 'tilt') { at.tilt -= dy * 0.0032; this.aim(); return; }
        const l0 = Math.hypot(o[0] - b[0], o[1] - b[1]), l1 = Math.hypot(n[0] - b[0], n[1] - b[1]), da = round(Math.atan2(n[1] - b[1], n[0] - b[0]) - Math.atan2(o[1] - b[1], o[0] - b[0])); this.hold([(o[0] + b[0]) / 2, (o[1] + b[1]) / 2], [(n[0] + b[0]) / 2, (n[1] + b[1]) / 2], () => { at.k = this.goal = clamp(at.k + Math.log(l1 / Math.max(20, l0)) / Math.log(this.far / this.near), 0, 1); at.turn += da; }); return;
      }
      held.set(e.pointerId, n); if (turning) { at.turn -= dx * 0.005; at.tilt -= dy * 0.004; this.aim(); return; }
      this.hold(o, n, () => undefined); trail.push([e.timeStamp, at.x, at.y]); while (trail.length > 2 && e.timeStamp - trail[0][0] > 90) trail.shift();
    });
    const up = (e: PointerEvent) => {
      if (!held.delete(e.pointerId)) return; if (e.type === 'pointerup' && !two && !turning && tap.t > 0 && tap.moved < 9) this.tapped(e.clientX, e.clientY); const l = trail[trail.length - 1]; if (!two && !turning && !this.calm && e.type === 'pointerup' && trail.length > 2 && e.timeStamp - l[0] < 50) { const s = (l[0] - trail[0][0]) / 1000, v: Spot = [(l[1] - trail[0][1]) / Math.max(s, 0.016), (l[2] - trail[0][2]) / Math.max(s, 0.016)], m = Math.hypot(...v), top = this.eye * 2.4; if (m > this.eye * 0.05) this.glide = m > top ? [(v[0] * top) / m, (v[1] * top) / m] : v; } // let go while moving, and it slides on a little
      if (turning) turned = e.timeStamp; trail = []; two = null; turning = false;
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); take(); closer(e.clientX, e.clientY, -(e.ctrlKey ? clamp(e.deltaY, -15, 15) * 0.004 : (e.deltaMode ? e.deltaY * 33 : e.deltaY) * 0.00062)); }, { passive: false }); // a pinch on a touchpad arrives as a wheel with ctrl held
    for (const kind of ['gesturestart', 'gesturechange', 'gestureend']) c.addEventListener(kind, (e) => { e.preventDefault(); if (held.size) return; const g = e as unknown as { scale: number; clientX: number; clientY: number }; if (kind === 'gesturestart') { scale = 1; take(); } else { closer(g.clientX, g.clientY, Math.log(g.scale / scale) / Math.log(this.far / this.near)); scale = g.scale; } }, { passive: false }); // Safari on a Mac has words of its own for it
    const free = () => this.keys.clear(); // a key is known by its place: what it writes changes with shift
    addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) { free(); return; } if (e.target instanceof Element && (e.target.matches('input:not([type=radio])') || (e.target.matches('input, button, select') && e.key.startsWith('Arrow')))) return; const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k) { this.keys.set(e.code || k, k); take(); } });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (!e.code) free(); }); for (const gone of ['blur', 'pagehide']) addEventListener(gone, free); document.addEventListener('visibilitychange', free);
  }
}
