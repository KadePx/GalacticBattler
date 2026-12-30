// Quiet sounds, made in the browser: a chime when something is finished, paper that is moved, a knock on wood, a train
// that sets off, and the bells of a new city.
// Nothing is heard before the player has pressed something, because browsers do not allow it earlier.
export type Tone = 'done' | 'grown' | 'idea' | 'end' | 'build' | 'open' | 'no' | 'train' | 'city';

export class Sound {
  on = true; private c: AudioContext | null = null; private out: GainNode | null = null; private hiss: AudioBuffer | null = null; private last = 0;
  constructor(on: boolean) { this.on = on; const wake = () => { if (this.on) void this.ready()?.resume(); }; addEventListener('pointerdown', wake, { capture: true, passive: true }); addEventListener('keydown', wake, { capture: true, passive: true }); document.addEventListener('visibilitychange', () => { if (document.hidden) void this.c?.suspend(); else if (this.on) void this.c?.resume(); }); }
  private ready(): AudioContext | null {
    if (this.c || !('AudioContext' in window)) return this.c; const c = (this.c = new AudioContext()), out = (this.out = c.createGain()), soft = c.createDynamicsCompressor(); out.gain.value = 0.32; out.connect(soft); soft.connect(c.destination);
    const n = c.sampleRate * 0.6, b = (this.hiss = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return c;
  }
  /** One struck bar: a tone with two others above it that die away sooner, like a small glockenspiel. */
  private bar(f: number, at: number, loud: number, long = 1.5): void { const { c, out } = this; if (!c || !out) return; for (const [k, v, l] of [[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.12, 0.2]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * k; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud * v, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + long * l); o.connect(g).connect(out); o.start(at); o.stop(at + long * l + 0.05); } }
  /** Paper: a breath of noise through a filter that moves. */
  private paper(at: number, loud: number, long: number, from: number, to: number): void { const { c, out, hiss } = this; if (!c || !out || !hiss) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = hiss; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + long); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + long * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, at + long); s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.2, long + 0.05); }
  /** A mallet on a peg. */
  private knock(at: number, loud: number, f = 190): void { const { c, out } = this; if (!c || !out) return; const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.7, at); o.frequency.exponentialRampToValueAtTime(f, at + 0.03); g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.13); o.connect(g).connect(out); o.start(at); o.stop(at + 0.16); this.paper(at, loud * 0.4, 0.05, 2600, 1300); }
  /** Steam through three pipes at once: it swells, holds, and sinks a little as it stops. */
  private whistle(at: number, long: number, loud: number): void { const { c, out } = this; if (!c || !out) return; for (const f of [587.3, 698.5, 880]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.93, at); o.frequency.linearRampToValueAtTime(f, at + 0.09); o.frequency.setValueAtTime(f, at + long - 0.1); o.frequency.linearRampToValueAtTime(f * 0.96, at + long + 0.08); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.07); g.gain.setValueAtTime(loud, at + long - 0.08); g.gain.linearRampToValueAtTime(0, at + long + 0.1); o.connect(g).connect(out); o.start(at); o.stop(at + long + 0.15); } this.paper(at, loud * 0.5, Math.min(0.55, long), 2400, 3000); }
  /** Two calls of the whistle, then the engine begins to work, faster and faster, until it is too far away to be heard. */
  private leaves(t: number): void { this.whistle(t, 0.34, 0.15); this.whistle(t + 0.52, 0.8, 0.15); let at = t + 1.35, gap = 0.6; for (let i = 0; i < 26; i++) { const far = 1 - i / 26; this.paper(at, (i % 4 ? 0.2 : 0.3) * far, Math.min(0.24, gap * 0.8), 620, 210); at += gap; gap = Math.max(0.17, gap * 0.93); } }
  /** Six bells rung one after the other from the highest down, three times over, each time a little calmer. */
  private peal(t: number): void { [784, 698.5, 659.3, 587.3, 523.3, 392].forEach((f, i) => { for (const k of [0, 1, 2]) this.bar(f, t + (k * 6 + i) * 0.23 + k * 0.12, 0.27 - k * 0.055, 2.6); }); }
  play(k: Tone): void {
    const c = this.on ? this.c : null; if (!c || c.state !== 'running') return; const t = c.currentTime + 0.01, bell = (l: number[], gap: number, loud = 0.3, long = 1.5) => l.forEach((f, i) => this.bar(f, t + i * gap, loud, long)); if (k !== 'end' && k !== 'train' && k !== 'city' && t - this.last < 0.09) return; this.last = t;
    if (k === 'train') this.leaves(t); else if (k === 'city') this.peal(t); else if (k === 'done') bell([659.3, 987.8], 0.11); else if (k === 'grown') bell([523.3, 659.3, 784, 1046.5], 0.1, 0.28, 1.8); else if (k === 'idea') bell([587.3, 880, 1174.7], 0.14, 0.24, 2); else if (k === 'end') bell([392, 523.3, 659.3, 784, 1046.5, 784, 1046.5, 1318.5], 0.19, 0.32, 2.8);
    else if (k === 'build') { this.knock(t, 0.5); this.knock(t + 0.13, 0.36, 215); } else if (k === 'open') this.paper(t, 0.11, 0.16, 1500, 4200); else this.knock(t, 0.3, 110);
  }
}
