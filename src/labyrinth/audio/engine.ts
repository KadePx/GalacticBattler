// What the labyrinth sounds like: the score's events become stone, water and notes, placed where they happen
// as heard from the camera. Works on any kind of audio context, so a whole day can be checked without speakers.
import type { DayLook } from '../day';
import { GROUPS, RINGS, clamp, lerp, smooth } from '../layout';
import type { World } from '../world';
import type { Clip } from './synth';

/** Where the listener is, which way is right, and how far off the thing being looked at is. */
export interface Ear { x: number; y: number; z: number; rx: number; rz: number; reach: number }
interface Loop { g: AudioParam; p: AudioParam; r: AudioParam }
interface Spot { g: number; pan: number; z: 0 | 1 | 2 }

// D E F# A B: at home in D major by day and in B minor by night
const SCALE = [50, 52, 54, 57, 59];
const degree = (d: number) => SCALE[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5);
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const PADS: [name: string, from: number, base: number][] = [['padHigh', 63, 69], ['padMid', 45, 57], ['padLow', 0, 38]];
/** The harmony of each part of the day. */
const CHORDS: Record<string, { n: number[]; l: number; f: number }> = {
  dawn: { n: [38, 45, 52, 57, 64], l: 0.85, f: 4 }, rise: { n: [38, 45, 54, 57, 64, 66], l: 0.80, f: 4 },
  dayA: { n: [31, 43, 50, 59, 66], l: 0.62, f: 4 }, dayB: { n: [33, 45, 52, 59, 61], l: 0.62, f: 4 }, dayC: { n: [38, 45, 54, 61, 64], l: 0.66, f: 4 },
  dusk: { n: [35, 42, 50, 57, 61, 66], l: 0.92, f: 5 }, night0: { n: [35, 47, 54, 57, 62], l: 0.80, f: 4 }, night1: { n: [31, 43, 50, 57, 59, 66], l: 0.80, f: 4 }, night2: { n: [40, 47, 55, 59, 66], l: 0.80, f: 4 }, night3: { n: [42, 49, 52, 57, 64], l: 0.80, f: 4 },
  rest: { n: [33, 45, 50, 57, 64], l: 0.90, f: 3 }, turn: { n: [33, 45, 52, 57, 59, 64], l: 0.95, f: 5 }, line: { n: [31, 43, 50, 59, 62, 69], l: 1.0, f: 2 },
  away: { n: [38, 45, 50, 54, 57, 62, 66, 69], l: 1.25, f: 0.8 }, fall: { n: [38, 45, 52, 57, 64], l: 0.85, f: 5 },
};

export class Sound {
  /** Every way into the mix, by bus: for listening to one part alone. */
  readonly parts: Record<string, GainNode[]> = { stone: [], water: [], air: [], music: [], sun: [] };
  readonly out: GainNode; readonly bus: Record<'stone' | 'water' | 'air' | 'music' | 'sun', GainNode>; readonly wet: GainNode;
  private b = new Map<string, AudioBuffer[]>(); private last = new Map<string, number>(); private loops: Partial<Record<string, Loop>> = {};
  private send: GainNode; private verb: ConvolverNode; private zones: GainNode[] = []; private wzones: GainNode[] = []; private sunIn: BiquadFilterNode; private birdIn: GainNode; private windF: BiquadFilterNode;
  private now = 0; private slow = 0; private tk = { hit: 3, note: 2, tick: 2, wet: 2, low: 2 }; private bulk = 0; private act = ''; private voices: { g: GainNode; s: AudioBufferSourceNode }[] = []; private groupR: number[] = [];
  private birdT = 1.5; private loonT = 1e9; private twinkle = 0; private lastT = 0; private gustT = 0; private gust = 0.5; private hold = 0;

  /** `small`: phone or tablet speakers, which cannot move enough air for deep sound; the ear is given its overtones instead. */
  constructor(readonly c: BaseAudioContext, small = false, private rnd: () => number = Math.random) {
    const G = (v: number, to?: AudioNode) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, Q = (type: BiquadFilterType, f: number, q = 0.707, to?: AudioNode) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };
    const comp = (t: number, k: number, r: number, a: number, rel: number) => { const n = c.createDynamicsCompressor(); n.threshold.value = t; n.knee.value = k; n.ratio.value = r; n.attack.value = a; n.release.value = rel; return n; };
    // everything meets in `mix`, is gently held together, then kept below full scale
    this.out = G(0, c.destination); const lim = comp(-4, 0, 20, 0.002, 0.14), pre = G(0.62, lim), glue = comp(-20, 14, 2.4, 0.014, 0.30), mix = G(1); lim.connect(this.out); glue.connect(pre);
    if (small) mix.connect(Q('highpass', 95, 0.7, Q('highpass', 95, 0.7, glue))); else mix.connect(glue);
    const sh = c.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i - 512) / 512; cv[i] = Math.tanh(x * 3.2) * 0.6 + 0.22 * (Math.abs(x) - 0.25); } sh.curve = cv; mix.connect(Q('lowpass', 125, 0.7, sh)); sh.connect(Q('highpass', 150, 0.7, Q('lowpass', 760, 0.6, G(small ? 0.75 : 0.16, pre))));
    this.bus = { stone: G(1, mix), water: G(1, mix), air: G(1, mix), music: G(1.32, mix), sun: G(1, mix) };
    this.verb = c.createConvolver(); this.verb.normalize = false; this.wet = G(0.85, mix); this.verb.connect(this.wet); this.send = G(1, this.verb);
    const zone = (id: keyof typeof this.bus, lp: number, dry: number, wet: number) => { const f = Q('lowpass', lp, 0.5), i = G(1, f); f.connect(G(dry, this.bus[id])); f.connect(G(wet, this.send)); this.parts[id].push(i); return i; };
    this.zones = [zone('stone', 15000, 1, 0.16), zone('stone', 5200, 0.85, 0.34), zone('stone', 1900, 0.62, 0.62)];
    this.wzones = [zone('water', 15000, 1, 0.10), zone('water', 7000, 0.8, 0.25), zone('water', 3000, 0.5, 0.4)];
    this.birdIn = zone('air', 5200, 0.35, 0.8); this.sunIn = Q('lowpass', 3000, 0.5, this.bus.sun); this.bus.sun.connect(G(0.55, this.send)); this.bus.music.connect(G(0.28, this.send)); for (const k of ['stone', 'water', 'air', 'music', 'sun'] as const) this.parts[k].push(this.bus[k]);
    this.windF = Q('lowpass', 420, 0.6, Q('highpass', 90, 0.6, this.bus.air));
  }

  add(k: Clip) {
    const b = this.c.createBuffer(k.ch.length, k.ch[0].length, k.sr); k.ch.forEach((y, i) => b.copyToChannel(y as Float32Array<ArrayBuffer>, i));
    if (k.name === 'valley') { this.verb.buffer = b.sampleRate === this.c.sampleRate ? b : this.resample(b); return; }
    const l = this.b.get(k.name) ?? []; l.push(b); this.b.set(k.name, l); const S = this.bus;
    const loop = (to: AudioNode, rate = 1, id = k.name) => { const c = this.c, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; g.gain.value = 0; s.connect(g).connect(p).connect(to); s.start(0, this.rnd() * b.duration); this.loops[id] = { g: g.gain, p: p.pan, r: s.playbackRate }; };
    if (k.name.startsWith('grind')) loop(this.zones[+k.name[5] > 1 ? 0 : 1]); else if (k.name === 'pour') loop(this.wzones[1]); else if (k.name === 'lap') loop(S.water); else if (k.name === 'crickets') loop(S.air); else if (k.name === 'pink') loop(this.windF); else if (k.name === 'choir') { loop(this.sunIn); loop(this.sunIn, 1.4983, 'choir5'); }
  }
  /** A convolver takes only its own rate. */
  private resample(b: AudioBuffer) { const r = this.c.sampleRate, n = Math.round(b.duration * r), o = this.c.createBuffer(b.numberOfChannels, n, r); for (let ch = 0; ch < b.numberOfChannels; ch++) { const x = b.getChannelData(ch), y = o.getChannelData(ch), k = b.sampleRate / r, g = Math.sqrt(k); for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; y[i] = ((x[j] ?? 0) * (1 - f) + (x[j + 1] ?? 0) * f) * g; } } return o; }

  private play(name: string, to: AudioNode, gain: number, rate = 1, pan = 0, delay = 0, pick = -1) {
    const l = this.b.get(name); if (!l || gain < 0.002) return; let i = pick; if (i < 0) { i = Math.floor(this.rnd() * l.length); if (l.length > 1 && i === this.last.get(name)) i = (i + 1) % l.length; this.last.set(name, i); } i = Math.min(i, l.length - 1);
    const c = this.c, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = l[i]; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = clamp(pan, -1, 1); s.connect(g).connect(p).connect(to); s.onended = () => p.disconnect(); s.start(this.now + delay);
  }
  /** A struck stone bar, at the pitch of a midi note. */
  private bar(m: number, to: AudioNode, gain: number, pan = 0, delay = 0) { const f = hz(m), i = f < 208 ? 0 : f < 415 ? 1 : 2; this.play('bar', to, gain, f / [146.83, 293.66, 587.33][i], pan, delay, i); }
  private glass(m: number, to: AudioNode, gain: number, pan = 0, delay = 0) { this.play('glass', to, gain, hz(m) / 587.33, pan, delay); }
  private hear(e: Ear, x: number, y: number, z: number): Spot { const dx = x - e.x, dy = y - e.y, dz = z - e.z, d = Math.hypot(dx, dy, dz) || 1, ref = 4.5 + 0.36 * e.reach; return { g: 1 / (1 + (d / ref) ** 1.3), pan: clamp(((dx * e.rx + dz * e.rz) / d) * 0.85, -0.9, 0.9), z: d < 5 + 0.25 * e.reach ? 0 : d < 15 + 0.9 * e.reach ? 1 : 2 }; }
  private to(p: AudioParam | undefined, v: number, tau = 0.10) { p?.setTargetAtTime(v, this.now, tau); }

  update(W: World, e: Ear, look: DayLook, dt: number, when = this.c.currentTime) {
    this.now = when; const B = W.B, t = W.t, p = W.cycle.ph, tk = this.tk, r = this.rnd, jump = t < this.lastT - 1 || t > this.lastT + 1.5; if (jump) { this.birdT = 1; this.loonT = p.run + lerp(6, 16, r()); }
    if (!this.groupR.length) for (let g = 0; g < GROUPS; g++) { let R = 8; for (let b = 0; b < B.dyn; b++) if (B.group[b] === g) { R = B.R[b]; break; } this.groupR.push(R); }
    tk.hit = Math.min(4, tk.hit + dt * 15); tk.note = Math.min(2, tk.note + dt * 5.2); tk.tick = Math.min(3, tk.tick + dt * 9); tk.wet = Math.min(2, tk.wet + dt * 4.2); tk.low = Math.min(2, tk.low + dt * 5); this.bulk *= Math.exp(-dt * 2.6);
    // ---- what just happened
    const hits: { v: number; id: number; down: boolean; s: Spot }[] = [];
    for (const v of W.fired) {
      if (v.type === 'seat' || v.type === 'thud' || v.type === 'lift') {
        const b = v.id, th = W.theta[b], s = this.hear(e, Math.cos(th) * B.R[b], 0.4, Math.sin(th) * B.R[b]);
        if (v.type === 'lift') { if (v.v > 0.3 && tk.low >= 1 && r() < 0.5) { tk.low--; this.play('shift', this.zones[s.z], 0.18 * s.g * v.v, lerp(0.8, 1.1, r()), s.pan, r() * 0.03); } } else hits.push({ v: s.g * v.v, id: b, down: v.type === 'thud', s });
        continue;
      }
      if (v.type === 'tick' || v.type === 'ring' || v.type === 'stop' || v.type === 'lock') {
        const g = v.id, R = this.groupR[g], a = Math.atan2(e.z, e.x), s = this.hear(e, Math.cos(a) * R, 1, Math.sin(a) * R), k = g < RINGS ? g / (RINGS - 1) : 0.5, wall = g < RINGS;
        if (v.type === 'tick') { if (tk.tick >= 1) { tk.tick--; const pan = clamp(s.pan + (r() - 0.5) * 0.7, -0.9, 0.9); this.play('tick', this.zones[s.z], 0.44 * v.v * (0.35 + s.g), lerp(1.2, 0.72, k) * lerp(0.95, 1.05, r()), pan); if (wall) this.bar(degree(8 - g + (r() < 0.22 ? 5 : 0)), this.zones[1], 0.13 * v.v * (0.5 + s.g), pan); } }
        else if (v.type === 'ring') this.play('shift', this.zones[s.z], 0.30 * (0.3 + s.g), lerp(1.1, 0.75, k), s.pan);
        else if (v.type === 'stop') this.play('thud', this.zones[s.z], 0.72 * (0.3 + s.g), lerp(1.05, 0.72, k), s.pan);
        else { const n = degree(g); this.play('lock', this.zones[1], 0.62 + 0.20 * k, lerp(1.12, 0.86, k), 0); this.bar(n, this.zones[1], 0.26, 0, 0.055); this.bar(n + 12, this.zones[2], 0.12, 0.2, 0.06); this.glass(n + 12, this.sunIn, 0.10, -0.2, 0.07); if (g === RINGS - 1) [62, 66, 69, 74, 78].forEach((m, i) => this.glass(m, this.sunIn, 0.10, (i - 2) * 0.3, 0.35 + i * 0.16)); }
        continue;
      }
      const o = this.hear(e, W.orb.x, W.orb.y, W.orb.z);
      if (v.type === 'orbIn') { this.glass(81, this.birdIn, 0.16); this.glass(86, this.birdIn, 0.12, 0.2, 0.5); this.play('boom', this.zones[2], 0.12, 0.9); }
      else if (v.type === 'arrive') { this.play('boom', this.zones[1], 0.34, 1.05); [69, 74, 81].forEach((m, i) => this.glass(m, this.sunIn, 0.12, (i - 1) * 0.3, i * 0.12)); }
      else if (v.type === 'release') { this.play('whoosh', this.zones[0], 0.62, 1, 0); this.play('boom', this.zones[1], 0.80, 1, 0, 0.5); [74, 78, 81, 86, 90].forEach((m, i) => this.glass(m, this.sunIn, 0.12, (i - 2) * 0.35, 0.5 + i * 0.09)); }
      else if (v.type === 'gone') { this.play('boom', this.zones[2], 0.30, 0.85); this.glass(86, this.birdIn, 0.12, 0, 0.1); }
      else if (v.type === 'door') this.play('shift', this.zones[Math.max(0, o.z)], 0.16 * (0.3 + o.g), 0.95, o.pan);
      else if (v.type === 'pulse') this.play('boom', this.zones[2], 0.26, 0.9);
    }
    if (hits.length) {
      hits.sort((a, b) => b.v - a.v);
      for (const h of hits) {
        if (tk.hit >= 1 && h.v > 0.01) { tk.hit--; const late = r() * 0.028; if (h.down) this.play('thud', this.zones[h.s.z], 0.86 * h.v, lerp(0.76, 1.02, r()), h.s.pan, late); else { this.play('thud', this.zones[h.s.z], 0.62 * h.v, lerp(1.0, 1.32, r()), h.s.pan, late); this.play('tick', this.zones[h.s.z], 0.24 * h.v, lerp(0.7, 1, r()), h.s.pan, late); } } else this.bulk += h.v * 0.12;
        const g = B.group[h.id]; if (g < RINGS && tk.note >= 1 && W.fired.length && h.v > 0.03 && r() < 0.8) { tk.note--; this.bar(degree(8 - g + (r() < 0.25 ? 5 : 0) - (h.down && r() < 0.4 ? 5 : 0)), this.zones[Math.max(1, h.s.z)], 0.20 * (0.35 + h.s.g), h.s.pan, r() * 0.04); }
        if (g < RINGS && tk.wet >= 1 && (h.down || r() < 0.2)) { tk.wet--; this.play('splash', this.wzones[h.s.z], (h.down ? 0.34 : 0.14) * h.v, lerp(0.8, 1.15, r()), h.s.pan, 0.02 + r() * 0.05); }
      }
    }
    for (const g of W.cycle.orb.gateT) if (g > this.lastT && g <= t && !jump) { const o = this.hear(e, W.orb.x, 1, W.orb.z); this.glass(degree(10 + Math.floor(r() * 5)), this.sunIn, 0.13 * (0.4 + o.g), o.pan); }
    this.slow += dt; if (this.slow > 0.065) { this.steady(W, e, look, this.slow); this.slow = 0; }
    this.lastT = t;
  }

  /** The things that go on and on: grinding, running water, wind, the little sun, the harmony. */
  private steady(W: World, e: Ear, look: DayLook, dt: number) {
    const B = W.B, L = this.loops, t = W.t, c = W.cycle, p = c.ph, r = this.rnd; let sum = 0, pan = 0, fast = 0;
    for (let g = 0; g < GROUPS; g++) { const R = this.groupR[g], v = Math.abs(W.turning[g]) * R; if (v < 0.01) continue; const a = Math.atan2(e.z, e.x), s = this.hear(e, Math.cos(a) * R, 0.6, Math.sin(a) * R), k = Math.min(1.5, v) ** 0.8 * (0.25 + s.g) * (0.55 + (0.45 * R) / 28); sum += k * k; pan += s.pan * k * k; fast = Math.max(fast, v); }
    let up = 0, wet = 0, wp = 0, upp = 0; for (let b = 0; b < B.dyn; b++) { const v = Math.abs(W.speed[b]); if (v < 0.03) continue; const s = this.hear(e, Math.cos(W.theta[b]) * B.R[b], 0.3, Math.sin(W.theta[b]) * B.R[b]), k = Math.min(3, v) * s.g; up += k; upp += k * s.pan; if (W.speed[b] > 0 ? W.top[b] > 0 && W.top[b] < 1.5 : W.top[b] < 0.5) { wet += k; wp += k * s.pan; } }
    const gr = Math.sqrt(sum), lift = Math.sqrt(up / 9), pn = (pan + upp * 0.05) / (sum + up * 0.05 + 1e-3), n = clamp(gr * 0.62 + lift * 0.34 + this.bulk * 0.16, 0, 1.3), rate = clamp(0.78 + 0.26 * fast + 0.06 * lift, 0.7, 1.3);
    this.to(L.grind0?.g, 0.24 * n); this.to(L.grind1?.g, 0.25 * n * n ** 0.2); this.to(L.grind2?.g, 0.075 * clamp(gr * 0.9 + lift * 0.25, 0, 1) ** 1.4); for (const k of ['grind0', 'grind1', 'grind2']) { this.to(L[k]?.p, clamp(pn * 0.7, -0.6, 0.6), 0.2); this.to(L[k]?.r, rate, 0.2); }
    const w = Math.min(1, Math.sqrt(wet / 14)); this.to(L.pour?.g, 0.34 * w, 0.16); this.to(L.pour?.p, clamp((wp / (wet + 1e-3)) * 0.7, -0.6, 0.6), 0.3); this.to(L.pour?.r, 0.86 + 0.2 * w, 0.3);
    // air and animals
    const low = 1 / (1 + Math.max(0, e.y) / 7), high = 1 - low; this.gustT -= dt; if (this.gustT < 0) { this.gustT = lerp(1.6, 4.5, r()); this.gust = r(); this.to(this.windF.frequency, lerp(230, 640, this.gust * (0.6 + 0.4 * high)), 1.6); }
    this.to(L.pink?.g, (0.10 + 0.24 * look.wind) * (0.45 + 0.55 * high) * (0.55 + 0.7 * this.gust), 1.4); this.to(L.lap?.g, 0.05 + 0.17 * low, 0.5); this.to(L.crickets?.g, 0.055 * look.night * (0.6 + 0.4 * low), 1.5);
    this.birdT -= dt; if (this.birdT < 0) { const morn = 1 - smooth(p.riseEnd, p.dayA + 6, t), eve = smooth(p.dayCEnd - 6, p.dayCEnd, t) * (1 - smooth(p.sunset, p.orbIn, t)), day = t < p.sunset ? 1 : 0; if (day) this.play('bird', this.birdIn, lerp(0.05, 0.13, r()) * (0.45 + 0.55 * Math.max(morn, eve)), lerp(0.94, 1.06, r()), lerp(-0.85, 0.85, r())); this.birdT = day ? lerp(1.4, 4.2, r()) / (0.22 + 0.78 * Math.max(morn, eve * 0.7)) : 3; }
    if (t > this.loonT && t < p.align) { this.play('loon', this.birdIn, 0.062, 1, lerp(-0.7, 0.7, r())); this.loonT = t + (r() < 0.5 ? 3.8 : lerp(17, 30, r())); } else if (t < p.run) this.loonT = Math.min(this.loonT, p.run + lerp(5, 14, this.gust));
    // the little sun hums, and glitters as it goes
    const o = W.orb, s = this.hear(e, o.x, o.y, o.z), on = o.on ? o.power * smooth(120, 20, o.far < 0.01 ? 0 : Math.abs(o.x)) : 0, v = Math.hypot(o.vx, o.vz), dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz) || 1, dop = clamp(1 - ((o.vx * dx + o.vz * dz) / d) * 0.0035, 0.86, 1.14), h = on * (0.05 + 0.95 * s.g);
    this.to(L.choir?.g, 0.26 * h, 0.15); this.to(L.choir5?.g, 0.12 * h, 0.15); this.to(L.choir?.p, s.pan, 0.12); this.to(L.choir5?.p, s.pan, 0.12); this.to(L.choir?.r, dop, 0.2); this.to(L.choir5?.r, 1.4983 * dop, 0.2); this.to(this.sunIn.frequency, 900 + 5200 * s.g, 0.2);
    if (on > 0.3 && t > p.run && t < p.runEnd) { this.twinkle -= dt * (0.4 + v * 0.3); if (this.twinkle < 0) { this.twinkle = lerp(0.5, 1.9, r()); this.glass(degree(10 + Math.floor(r() * 6)), this.sunIn, lerp(0.03, 0.075, r()) * (0.35 + s.g), clamp(s.pan + (r() - 0.5) * 0.4, -0.9, 0.9)); } }
    const act = t < p.rise ? 'dawn' : t < p.dayA - 1 ? 'rise' : t < p.dayB - 1 ? 'dayA' : t < p.dayC - 1 ? 'dayB' : t < p.dayCEnd - 1 ? 'dayC' : t < p.run - 1 ? 'dusk' : t < p.runEnd - 1.5 ? `night${Math.floor(((t - p.run + 1) / (p.runEnd - p.run)) * 4.6) % 4}` : t < c.locks[0] - 0.2 ? 'rest' : t < c.locks[8] ? 'turn' : t < p.release + 0.45 ? 'line' : t < p.release + 5.2 ? 'away' : 'fall';
    this.hold -= dt; if (act !== this.act && this.hold < 0 && this.b.has('padHigh')) { this.act = act; this.hold = 1.1; this.chord(CHORDS[act].n, CHORDS[act].l, CHORDS[act].f); }
  }
  private chord(notes: number[], level: number, fade: number) {
    const c = this.c; for (const v of this.voices) { v.g.gain.setTargetAtTime(0, this.now, Math.max(0.7, fade * 0.42)); v.s.stop(this.now + fade * 2.6 + 3); } this.voices = [];
    notes.forEach((m, i) => { const [name, , base] = PADS.find((q) => m >= q[1])!, b = this.b.get(name)?.[0]; if (!b) return; const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.loop = true; s.playbackRate.value = 2 ** ((m - base) / 12) * (1 + (this.rnd() - 0.5) * 0.003); g.gain.value = 0; g.gain.setTargetAtTime(level * (m < 45 ? 0.17 : m < 58 ? 0.125 : 0.075), this.now + i * 0.05, fade * 0.45); p.pan.value = ((i % 2) * 2 - 1) * 0.12 * i; s.connect(g).connect(p).connect(this.bus.music); s.start(this.now, this.rnd() * b.duration); s.onended = () => p.disconnect(); this.voices.push({ g, s }); });
  }
  /** Someone touched the water or a stone. */
  touch(e: Ear, x: number, z: number, stone: boolean) {
    this.now = Math.max(this.now, this.c.currentTime); const s = this.hear(e, x, 0.5, z), d = clamp(Math.round(9 - (Math.hypot(x, z) - 4.6) / 2.85), 0, 11);
    this.play('plip', this.wzones[0], 0.20 * (0.5 + s.g), lerp(0.85, 1.15, this.rnd()), s.pan); if (stone) this.play('thud', this.zones[1], 0.16, 1.2, s.pan); [0, 2, 4].forEach((k, i) => this.bar(degree(d + k), this.zones[1], 0.17 * 0.8 ** i, s.pan + (i - 1) * 0.2, i * 0.085)); this.glass(degree(d + 5), this.sunIn, 0.07, s.pan, 0.04);
  }
}

/** The page's sound: off until asked for, quiet while the page is hidden. */
export class Player {
  on = false; ready = false; private ctx?: AudioContext; private s?: Sound; private clips: Clip[] = []; private w?: Worker;
  constructor(private light: boolean, private small: boolean) { document.addEventListener('visibilitychange', () => { if (!this.ctx || !this.on) return; if (document.hidden) void this.ctx.suspend(); else void this.ctx.resume(); }); }
  /** Make the sounds, in the background. */
  prepare() {
    if (this.w || this.ready) return; const w = (this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<Clip | null>) => { if (!e.data) { this.ready = true; w.terminate(); this.w = undefined; return; } if (this.s) this.s.add(e.data); else this.clips.push(e.data); }; w.postMessage({ sr: this.light ? 32000 : 48000, light: this.light });
  }
  /** Must be called from a click or tap the first time. */
  set(on: boolean) {
    this.on = on;
    if (on && !this.ctx) { const nav = navigator as unknown as { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = 'playback'; this.ctx = new AudioContext({ latencyHint: 'playback' }); this.s = new Sound(this.ctx, this.small); for (const c of this.clips) this.s.add(c); this.clips = []; this.prepare(); }
    if (!this.ctx || !this.s) return; const c = this.ctx, g = this.s.out.gain; if (on) void c.resume(); g.cancelScheduledValues(c.currentTime); g.setTargetAtTime(on ? 1 : 0, c.currentTime + (on ? 0.05 : 0), on ? 0.7 : 0.12); if (!on) setTimeout(() => { if (!this.on) void c.suspend(); }, 700);
  }
  update(W: World, e: Ear, look: DayLook, dt: number) { if (this.on && this.s && this.ctx?.state === 'running') this.s.update(W, e, look, dt); }
  touch(e: Ear, x: number, z: number, stone: boolean) { if (this.on && this.s && this.ctx?.state === 'running') this.s.touch(e, x, z, stone); }
}
