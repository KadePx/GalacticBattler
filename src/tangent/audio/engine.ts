// What it sounds like. Every ball that lands knocks and sings: high or low by its size, in the voice of what it is made of. When the
// pattern flows, a ball sings as it grows past certain sizes, so the pattern plays its own tune and repeats it as it repeats itself.
// Works on any kind of audio context, so a whole round can be checked without speakers.
import type { Clip } from '../../labyrinth/audio/synth';
import { type Mat, STUFF } from '../gfx/looks';
import { ACT, BEAT, type Plan, made } from '../plan';
import { G, type Stage, whereabouts } from '../stage';
import { BASES } from './synth';

export interface Ear { x: number; y: number; z: number; rx: number; rz: number }
export interface Moment { stage: Stage; balls: Mat[]; key: number; t: number; dt: number; ear: Ear }
interface Loop { g: AudioParam; p: AudioParam; r: AudioParam }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), lerp = (a: number, b: number, k: number) => a + (b - a) * k, hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
//                paint   glaze    marble   wood    terrazzo metal   felt    pearl    stone    glass   wax
const KNOCK = ['thup', 'clack', 'clack', 'tock', 'clack', 'ding', 'thup', 'clack', 'clack', 'tink', 'thup'], VOICE = ['felt', 'clay', 'clay', 'wood', 'clay', 'bell', 'felt', 'glass', 'clay', 'glass', 'felt'];
/** D major without its two restless notes: whatever lands together sounds good together. */
const FIVE = [0, 2, 4, 7, 9], ROOT = 38;
const tune = (m: number, up = 0) => { const r = m - ROOT, o = Math.floor(r / 12), d = r - o * 12; let k = 0; while (k < 4 && FIVE[k + 1] <= d + 0.5) k++; k += up; return ROOT + 12 * (o + Math.floor(k / 5)) + FIVE[((k % 5) + 5) % 5]; };
/** A ball half as large sings most of an octave higher. */
const pitch = (r: number) => 45 + 9.6 * Math.log2(0.5 / r);
/** The sizes at which a growing ball sings. In every step of the pattern exactly as many pass each of them (2, 8 and 11 in the bowl,
    4, 16 and 32 in the globe), so the tune is as regular as the thing itself. */
const MARKS = [1 / 3.2, 1 / 6.5, 1 / 8.5];
const PADS: [name: string, from: number, base: number][] = [['padHigh', 63, 69], ['padMid', 45, 57], ['padLow', 0, 38]];
type Chord = [notes: number[], level: number, fade: number];
const FILL: Chord[] = [[[38, 45, 52], 0.55, 2], [[38, 45, 54, 57, 64], 0.6, 3], [[35, 47, 54, 57, 62], 0.65, 3], [[31, 43, 50, 59, 66], 0.7, 3], [[33, 45, 52, 59, 62], 0.75, 3]];
const FLOW: Chord[] = [[38, 45, 54, 61, 64], [35, 42, 50, 57, 61], [31, 43, 50, 57, 59], [33, 45, 52, 57, 62], [42, 49, 52, 57, 64], [31, 43, 50, 59, 66], [40, 47, 55, 59, 66], [33, 45, 52, 59, 61], [38, 45, 54, 57, 64]].map((n) => [n, 0.9, 1.5]);
const TURN: Chord[] = [[35, 42, 50, 57, 61, 66], [31, 43, 50, 57, 59, 66], [40, 47, 55, 59, 66], [42, 49, 52, 57, 64], [33, 45, 52, 57, 61, 64]].map((n) => [n, 0.95, 2.4]);
const DOME: Chord[] = [[[33, 45, 52, 57, 62], 0.6, 3], [[33, 45, 54, 59, 64], 0.75, 3], [[33, 45, 55, 59, 61, 64], 0.9, 3]];
const REST: Record<string, Chord> = { lid: [[38, 50, 57], 0.6, 3], full: [[38, 45, 54, 57, 64, 69], 0.8, 1.2], whole: [[38, 45, 50, 57, 62, 66, 69], 1.1, 0.7], lift: [[31, 43, 50, 59, 66, 69], 0.95, 2], one: [[33, 45, 50, 57, 64], 0.9, 3], single: [[38, 45, 50, 54, 57, 62, 66, 69], 1.3, 0.6], end: [[38, 45, 57], 0.6, 3] };

export class Sound {
  /** What can be listened to on its own, for checks. */
  readonly parts: Record<string, GainNode>; readonly out: GainNode; readonly counts: Record<string, number> = {};
  private b = new Map<string, AudioBuffer[]>(); private last = new Map<string, number>(); private loops: Partial<Record<string, Loop>> = {}; private verb: ConvolverNode; private dry: GainNode; private bars: { f: BiquadFilterNode; g: GainNode }[] = []; private floor: BiquadFilterNode; private hum: { o: OscillatorNode[]; g: GainNode };
  private now = 0; private plan?: Plan; private cursor = 0; private until = 0; private lastT = 0; private lastD = 0; private leg = 0; private slow = 0; private tk = { knock: 4, note: 3, mark: 3 }; private rain = [0, 0, 0]; private rate = [0, 0, 0]; private act = ''; private hold = 0; private voices: { g: GainNode; s: AudioBufferSourceNode }[] = [];

  /** `small`: phone or tablet speakers, which cannot move enough air for deep sound; the ear is given its overtones instead. */
  constructor(readonly c: BaseAudioContext, small = false, private light = false, private rnd: () => number = Math.random) {
    const gain = (v: number, to?: AudioNode) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, Q = (type: BiquadFilterType, f: number, q = 0.707, to?: AudioNode) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };
    const comp = (t: number, k: number, r: number, a: number, rel: number) => { const n = c.createDynamicsCompressor(); n.threshold.value = t; n.knee.value = k; n.ratio.value = r; n.attack.value = a; n.release.value = rel; return n; };
    // everything meets in `mix`, is gently held together, then kept below full scale
    this.out = gain(0, c.destination); const lim = comp(-4, 0, 20, 0.002, 0.14), pre = gain(0.63, lim), glue = comp(-20, 14, 2.2, 0.012, 0.28), mix = gain(1); lim.connect(this.out); glue.connect(pre);
    if (small) mix.connect(Q('highpass', 95, 0.7, Q('highpass', 95, 0.7, glue))); else mix.connect(glue);
    const sh = c.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i - 512) / 512; cv[i] = Math.tanh(x * 3.2) * 0.6 + 0.22 * (Math.abs(x) - 0.25); } sh.curve = cv; mix.connect(Q('lowpass', 125, 0.7, sh)); sh.connect(Q('highpass', 150, 0.7, Q('lowpass', 760, 0.6, gain(small ? 0.75 : 0.14, pre))));
    this.verb = c.createConvolver(); this.verb.normalize = false; this.verb.connect(gain(0.85, mix)); this.dry = gain(1, mix); const bus = (dry: number, wet: number) => { const g = gain(1); g.connect(gain(dry, this.dry)); g.connect(gain(wet, this.verb)); return g; };
    this.parts = { balls: bus(1, 0.22), rain: bus(1, 0.16), notes: bus(1, 0.42), music: bus(1.2, 0.26), air: bus(1, 0.1), deep: bus(1, 0.35) };
    // rolling is heard through four windows that slide up and round, so that it seems to climb for ever
    this.bars = [0, 1, 2, 3].map(() => { const g = gain(0, this.parts.rain), f = Q('bandpass', 400, 5, g); if ('automationRate' in f.frequency) f.frequency.automationRate = 'k-rate'; return { g, f }; }); this.floor = Q('lowpass', 700, 0.5, this.parts.rain);
    const hg = gain(0, Q('lowpass', 1500, 0.5, this.parts.deep)); this.hum = { g: hg, o: [-4, 4].map((d) => { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 294; o.detune.value = d; o.connect(hg); o.start(); return o; }) };
  }

  add(k: Clip) {
    const c = this.c, b = c.createBuffer(k.ch.length, k.ch[0].length, k.sr); k.ch.forEach((y, i) => b.copyToChannel(y as Float32Array<ArrayBuffer>, i)); if (k.name === 'room') { this.verb.buffer = b.sampleRate === c.sampleRate ? b : this.resample(b); return; }
    const l = this.b.get(k.name) ?? []; l.push(b); this.b.set(k.name, l);
    const loop = (...a: (AudioNode | string)[]) => { const id = typeof a[0] === 'string' ? (a.shift() as string) : k.name, to = a as AudioNode[]; const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(p); for (const x of to) p.connect(x); s.start(0, this.rnd() * b.duration); this.loops[id] = { g: g.gain, p: p.pan, r: s.playbackRate }; };
    if (k.name.startsWith('beads')) loop(this.parts.rain); else if (k.name === 'roll') loop(this.floor); else if (k.name === 'air') { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.connect(this.parts.air); loop(f); loop('climb', ...this.bars.map((x) => x.f)); }
  }
  /** A convolver takes only its own rate. */
  private resample(b: AudioBuffer) { const r = this.c.sampleRate, n = Math.round(b.duration * r), o = this.c.createBuffer(b.numberOfChannels, n, r); for (let ch = 0; ch < b.numberOfChannels; ch++) { const x = b.getChannelData(ch), y = o.getChannelData(ch), k = b.sampleRate / r, g = Math.sqrt(k); for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; y[i] = ((x[j] ?? 0) * (1 - f) + (x[j + 1] ?? 0) * f) * g; } } return o; }

  private play(name: string, to: AudioNode, gain: number, rate = 1, pan = 0, delay = 0, pick = -1) {
    const l = this.b.get(name); if (!l || gain < 0.002) return; let i = pick; if (i < 0) { i = Math.floor(this.rnd() * l.length); if (l.length > 1 && i === this.last.get(name)) i = (i + 1) % l.length; this.last.set(name, i); } i = Math.min(i, l.length - 1); this.counts[name] = (this.counts[name] ?? 0) + 1;
    const c = this.c, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = l[i]; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = clamp(pan, -1, 1); s.connect(g).connect(p).connect(to); s.onended = () => p.disconnect(); s.start(this.now + Math.max(0, delay));
  }
  /** A note of a ball made of this. High notes are held back a little: the ear needs less of them. */
  private sing(stuff: number, m: number, gain: number, pan = 0, delay = 0) { const f = hz(m); let k = 0; while (k < BASES.length - 1 && f > Math.sqrt(BASES[k] * BASES[k + 1])) k++; this.play(VOICE[stuff], this.parts.notes, gain * 2 ** ((60 - m) / 30), f / BASES[k], pan, delay, k); }
  private hear(e: Ear, x: number, y: number, z: number) { const dx = x - e.x, dy = y - e.y, dz = z - e.z, d = Math.hypot(dx, dy, dz) || 1; return { g: clamp((4.6 / d) ** 0.7, 0.45, 1.5), pan: clamp(((dx * e.rx + dz * e.rz) / d) * 2.1, -0.85, 0.85) }; }
  private to(p: AudioParam | undefined, v: number, tau = 0.10) { p?.setTargetAtTime(v, this.now, tau); }

  /** `late` = how long a sound takes to leave the speakers: what is known ahead is sent off that much earlier. */
  update(o: Moment, when = this.c.currentTime, late = 0) {
    this.now = when; const { stage: s, t, dt } = o, tk = this.tk, speed = dt > 0 ? (t - this.lastT) / dt : 1, jump = t < this.lastT - 1e-3 || t > this.lastT + 1.5, wound = speed > 2.5 || jump, k = this.light ? 0.6 : 1;
    tk.knock = Math.min(5, tk.knock + dt * 30 * k); tk.note = Math.min(3, tk.note + dt * 9 * k); tk.mark = Math.min(4, tk.mark + dt * 8 * k); if (jump || s.plan !== this.plan) { if (jump) this.until = t; const L = s.plan.land, O = s.plan.order; let a = 0, b = O.length; while (a < b) { const m = (a + b) >> 1; if (L[O[m]] <= this.until) a = m + 1; else b = m; } this.cursor = a; this.plan = s.plan; }
    this.landings(o, wound ? 0 : 0.13 + late, wound); if (!jump) { if (s.moved > 1e-4 && !wound) this.growing(o); this.moments(o, wound); }
    this.slow += dt; if (this.slow > 0.06) { this.steady(o, this.slow); this.slow = 0; } this.lastT = t;
  }

  private landings(o: Moment, ahead: number, wound: boolean) {
    const { stage: s, t, ear, balls, key } = o, p = s.plan, L = p.land, O = p.order, tk = this.tk, r = this.rnd, soft = wound ? 0.45 : 1, busy = this.rate[0] + this.rate[1] + this.rate[2];
    while (this.cursor < O.length && L[O[this.cursor]] <= t + ahead) {
      const i = O[this.cursor++], q = i * 4, R = s.pos[q + 3], at = L[i] - t - (ahead > 0 ? ahead - 0.13 : 0); this.until = L[i]; if (R <= 0) continue; this.rain[R > 1 / 26 ? 0 : R > 1 / 75 ? 1 : 2]++; const big = R > 0.12;
      if (!big && tk.knock < 1 && tk.note < 1) continue; const x = s.pos[q], z = s.pos[q + 2], h = this.hear(ear, x, s.y + p.w[q + 1] * R, z), is = STUFF[balls[made(p, i)][0]], v = Math.min(1, (R / 0.5) ** 0.36) * h.g * soft;
      if (big || tk.knock >= 1) {
        tk.knock--; const n = KNOCK[is], k = clamp((0.09 / R) ** 0.5, 0.45, 2.4) * lerp(0.94, 1.06, r()); this.play(n, this.parts.balls, 0.70 * v, k, h.pan, at);
        if (R > 1 / 16) { const w = 1.35 + 0.5 * Math.min(1, R * 3), a = (2 * w) / G; this.play(n, this.parts.balls, 0.23 * v, k * 1.04, h.pan, at + a); this.play(n, this.parts.balls, 0.07 * v, k * 1.08, h.pan, at + a * 1.3); } // it hops twice before it lies still
        const empty = 1 - s.fill; if (t < ACT.full && empty > 0.3 && R > 1 / 13) this.play('bowl', this.parts.balls, 0.55 * empty * empty * Math.min(1, R * 3.4) * h.g * soft, lerp(0.98, 1.02, r()), h.pan * 0.4, at);
      }
      if (big || (tk.note >= 1 && r() < Math.max(0.12, 11 / (busy + 1)))) { tk.note--; const up = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 4.99); this.sing(is, tune(pitch(Math.max(R, 1 / 90)), R > 0.4 ? 0 : up) + key, 0.22 * Math.min(1, (R / 0.5) ** 0.36) * h.g * soft, h.pan, at); }
    }
  }
  /** While the pattern moves: a ball that grows past one of the marks has its say; one that shrinks away whispers. */
  private growing(o: Moment) {
    const { stage: s, ear, balls, key } = o, a = s.pos, b = s.was, p = s.plan, tk = this.tk, out = this.leg === 2;
    for (let q = 0, i = 0; q < a.length; q += 4, i++) {
      const r = a[q + 3], r0 = b[q + 3]; if (r0 <= 0 || r <= 0 || r === r0) continue;
      for (let k = 0; k < 3; k++) {
        const m = MARKS[k], up = r0 <= m && r > m; if (!up && !(out && r0 > m && r <= m)) continue; if (k === 2 && this.light) break; if (out) { if (tk.mark < 1 && k > 0) break; tk.mark--; } const x = a[q], z = a[q + 2], h = this.hear(ear, x, a[q + 1], z), is = STUFF[balls[made(p, i)][0]], turn = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 4.99); this.counts[`mark${k}`] = (this.counts[`mark${k}`] ?? 0) + 1;
        this.sing(is, tune([50, 62, 71][k], out ? 4 - turn : turn) + key, [0.165, 0.10, 0.058][k] * (this.leg === 1 ? 0.8 : 1) * h.g * (out ? 0.7 : 1), h.pan); if (k === 0 && up) this.play(KNOCK[is], this.parts.balls, 0.16 * h.g, 0.6, h.pan); break;
      }
    }
  }
  private moments(o: Moment, wound: boolean) {
    const { stage: s, t, ear, balls, key } = o, a = this.lastT, at = (T: number) => a < T && t >= T, D = this.parts.deep, tr = 2 ** (key / 12); if (wound) return;
    if (at(ACT.open)) this.play('slide', this.parts.balls, 0.30, 1); if (at(ACT.empty - 0.05)) this.play('bowl', this.parts.balls, 0.12, 0.96);
    // the big balls in sight, one after the other
    const row = (n: number, gap: number, g: number, oct = 0) => { let k = 0; for (const i of s.big) { if (i < 0 || k >= n) break; const q = i * 4, h = this.hear(ear, s.pos[q], s.pos[q + 1], s.pos[q + 2]); this.sing(STUFF[balls[made(s.plan, i)][0]], tune(pitch(s.pos[q + 3]) + oct, k % 5) + key, g * 0.88 ** k * h.g, h.pan, k * gap); k++; } };
    const w = whereabouts(t), d = w.d, d0 = w.leg === this.leg ? this.lastD : 0; for (let k = Math.ceil(d0 + 1e-6); k <= d; k++) if (w.leg === 0 && k > 0) row(5, BEAT / 4, 0.13, 12); else if (w.leg === 1) [69, 74, 78, 81].forEach((m, j) => this.sing(9, m + key, 0.10, (j - 1.5) * 0.35, j * BEAT / 4));
    if (w.leg === 1) for (let k = 0; k < 5; k++) if (d0 <= k + 0.12 && d > k + 0.12) this.play('swell', D, 0.24, 0.8, (k & 1 ? 1 : -1) * 0.25);
    if (at(ACT.whole)) { [50, 57, 62, 66, 69, 74, 78, 81].forEach((m, j) => this.sing([3, 5, 9][j % 3], m + key, 0.26 * 0.93 ** j, ((j % 3) - 1) * 0.4, j * 0.075)); this.play('gong', D, 0.26, tr); }
    if (at(ACT.lift - 0.1)) { this.play('swell', D, 0.42, 0.95); this.play('bowl', this.parts.balls, 0.30, 0.9, 0, 0.25); } if (at(ACT.one)) this.play('swell', D, 0.24, 0.62); if (at(ACT.one + 4)) this.play('swell', D, 0.34, 0.7);
    if (at(ACT.single)) { this.play('boom', D, 0.85, 1); this.play('thup', this.parts.balls, 0.7, 0.55); this.play('bowl', this.parts.balls, 0.5, 0.8); this.play('gong', D, 0.62, tr); [62, 69, 74, 78, 81, 86].forEach((m, j) => this.sing(j & 1 ? 5 : 9, m + key, 0.24, ((j % 3) - 1) * 0.45, 0.10 + j * 0.13)); }
    this.lastD = d; this.leg = w.leg;
  }

  /** What goes on and on: beads raining, balls rolling, the air in the room, the harmony. */
  private steady(o: Moment, dt: number) {
    const { stage: s, t, ear, key } = o, L = this.loops, w = whereabouts(t), v = s.moved / Math.max(1e-3, o.dt), near = clamp(4.6 / (Math.hypot(ear.x, ear.y, ear.z) || 1), 0.55, 1.5); this.to(this.dry.gain, lerp(0.8, 1.08, clamp(near - 0.5, 0, 1)), 0.4);
    const per = [34, 150, 1100], rise = t < ACT.dome ? 0.75 + 0.75 * clamp((t - ACT.fill - 8) / 21, 0, 1) : 0.26 + 0.46 * clamp((t - ACT.dome) / (ACT.whole - ACT.dome), 0, 1) ** 1.4, top = [0.50 * rise, 0.70 * rise, 0.88 * rise]; for (let k = 0; k < 3; k++) { this.rate[k] += (this.rain[k] / dt - this.rate[k]) * (1 - Math.exp(-dt / 0.11)); this.rain[k] = 0; const g = Math.sqrt(this.rate[k] / per[k]); this.to(L[`beads${k}`]?.g, g < 0.02 ? 0 : top[k] * Math.min(1.15, g) * near ** 0.5, 0.07); this.to(L[`beads${k}`]?.r, t < ACT.dome ? lerp(0.92, 1.08, clamp((t - ACT.fill) / 30, 0, 1)) : lerp(0.86, 1.12, clamp((t - ACT.dome) / (ACT.whole - ACT.dome), 0, 1)), 0.3); }
    // rolling: v = steps a second
    const f = w.leg === 2 ? 1 - (w.d % 1) : w.d % 1, loud = clamp(v / 0.42, 0, 1.2); this.to(L.roll?.g, 0.16 * loud ** 0.8 * near ** 0.5, 0.12); this.to(L.climb?.g, 0.46 * loud ** 0.8, 0.12); this.to(L.roll?.r, lerp(0.85, 1.1, clamp(loud, 0, 1)), 0.2);
    this.bars.forEach((b, k) => { const u = (k + f) / 4, fresh = u < 0.02 || u > 0.98; b.f.frequency.setTargetAtTime(170 * 2 ** (u * 4.2), this.now, fresh ? 0.004 : 0.05); this.to(b.g.gain, 1.5 * Math.sin(Math.PI * u) ** 2, 0.05); });
    const fall = w.leg === 2 ? w.d / 6.5 : 0; for (const x of this.hum.o) this.to(x.frequency, hz(62 + key - 24 * fall), 0.08); this.to(this.hum.g.gain, w.leg === 2 && fall < 0.999 ? 0.055 * Math.sin(Math.PI * clamp(fall, 0, 1) ** 0.8) ** 0.7 : 0, 0.15);
    this.to(L.air?.g, 0.07, 1);
    const n = (x: number, m: number) => clamp(Math.floor(x), 0, m), act = t < ACT.empty ? 'lid' : t < ACT.full - 0.1 ? `fill${n(((t - ACT.fill) / (ACT.full - ACT.fill)) * 5, 4)}` : t < ACT.flow + 0.4 ? 'full' : t < ACT.still - 0.8 ? `flow${n(w.d + 0.2, 8)}` : t < ACT.whole ? (t < ACT.dome + 1 ? 'full' : `dome${n(((t - ACT.dome) / (ACT.whole - ACT.dome)) * 3, 2)}`) : t < ACT.lift ? 'whole' : t < ACT.turnA + 0.5 ? 'lift' : t < ACT.turnB - 1 ? `turn${n(w.d + 0.15, 4)}` : t < ACT.single ? 'one' : t < ACT.single + 2.6 ? 'single' : 'end';
    this.hold -= dt; if (act !== this.act && (this.hold < 0 || act === 'whole' || act === 'single') && this.b.has('padHigh')) { this.act = act; this.hold = 0.9; const k = +act.slice(-1), c = act.startsWith('fill') ? FILL[k] : act.startsWith('flow') ? FLOW[k] : act.startsWith('dome') ? DOME[k] : act.startsWith('turn') ? TURN[k] : REST[act]; this.chord(c[0].map((m) => m + key), c[1], c[2]); }
  }
  private chord(notes: number[], level: number, fade: number) {
    const c = this.c; for (const v of this.voices) { v.g.gain.setTargetAtTime(0, this.now, Math.max(0.6, fade * 0.42)); v.s.stop(this.now + fade * 2.6 + 3); } this.voices = [];
    notes.forEach((m, i) => { const [name, , base] = PADS.find((q) => m >= q[1])!, b = this.b.get(name)?.[0]; if (!b) return; const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.loop = true; s.playbackRate.value = 2 ** ((m - base) / 12) * (1 + (this.rnd() - 0.5) * 0.003); g.gain.value = 0; g.gain.setTargetAtTime(level * (m < 45 ? 0.22 : m < 58 ? 0.175 : 0.115), this.now + i * 0.04, fade * 0.45); p.pan.value = ((i % 2) * 2 - 1) * 0.12 * i; s.connect(g).connect(p).connect(this.parts.music); s.start(this.now, this.rnd() * b.duration); s.onended = () => p.disconnect(); this.voices.push({ g, s }); });
  }
  /** Someone touched ball i: it sings, then those that touch it, the largest first. */
  touch(o: Moment, i: number, links: number[]) {
    this.now = Math.max(this.now, this.c.currentTime); const { stage: s, balls, key, ear } = o; [i, ...links.slice(0, 7)].forEach((j, k) => { const q = j * 4, r = s.pos[q + 3], h = this.hear(ear, s.pos[q], s.pos[q + 1], s.pos[q + 2]), is = STUFF[balls[made(s.plan, j)][0]], at = k ? 0.05 + k * 0.062 : 0; if (k < 2) this.play(KNOCK[is], this.parts.balls, 0.34 * h.g, clamp((0.09 / r) ** 0.5, 0.5, 2.2), h.pan, at); this.sing(is, tune(pitch(Math.max(r, 1 / 60)) + (r > 0.4 ? 12 : 0), k % 5) + key, 0.36 * 0.84 ** k * h.g, h.pan, at); });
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
  /** Must be called from a click or tap the first time. (A phone's sounds are made at 32 kHz; mixing them at that rate too costs a third less.) */
  set(on: boolean) {
    this.on = on;
    if (on && !this.ctx) { const nav = navigator as unknown as { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = 'playback'; try { this.ctx = new AudioContext(this.light ? { latencyHint: 'balanced', sampleRate: 32000 } : { latencyHint: 'balanced' }); } catch { this.ctx = new AudioContext(); } this.s = new Sound(this.ctx, this.small, this.light); for (const c of this.clips) this.s.add(c); this.clips = []; this.prepare(); }
    if (!this.ctx || !this.s) return; const c = this.ctx, g = this.s.out.gain; if (on) void c.resume(); g.cancelScheduledValues(c.currentTime); g.setTargetAtTime(on ? 1 : 0, c.currentTime + (on ? 0.05 : 0), on ? 0.35 : 0.12); if (!on) setTimeout(() => { if (!this.on) void c.suspend(); }, 700);
  }
  private get live() { return this.on && this.s && this.ctx?.state === 'running'; }
  update(o: Moment) { if (this.live) this.s!.update(o, this.ctx!.currentTime, clamp((this.ctx!.outputLatency || this.ctx!.baseLatency || 0.02) - 0.02, 0, 0.25)); }
  touch(o: Moment, i: number, links: number[]) { if (this.live) this.s!.touch(o, i, links); }
}
