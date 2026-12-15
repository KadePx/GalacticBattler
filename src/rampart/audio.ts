// Rampart: a few synthesised sounds, no files.
// ---------------------------------------------------------------- sound: a few synthesised blips

let ac: AudioContext | null = null;
const lastPlayed: Record<string, number> = {};
export const sound = { muted: false };
export function blip(kind: string) {
  if (sound.muted) return;
  if (!ac) { try { ac = new AudioContext(); } catch { return; } }
  const now = ac.currentTime;
  if ((lastPlayed[kind] ?? -1) > now - 0.06) return;
  lastPlayed[kind] = now;
  const out = ac.createGain();
  out.connect(ac.destination);
  const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0) => {
    const o = ac!.createOscillator(), v = ac!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, now + at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + at + dur);
    v.gain.setValueAtTime(vol, now + at); v.gain.exponentialRampToValueAtTime(0.001, now + at + dur);
    o.connect(v); v.connect(out); o.start(now + at); o.stop(now + at + dur + 0.02);
  };
  const noise = (dur: number, vol: number, freq: number, q = 1) => {
    const len = Math.floor(ac!.sampleRate * dur), buf = ac!.createBuffer(1, len, ac!.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), v = ac!.createGain();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; v.gain.value = vol;
    src.buffer = buf; src.connect(f); f.connect(v); v.connect(out); src.start(now);
  };
  switch (kind) {
    case 'bow': noise(0.07, 0.08, 2400, 3); break;
    case 'clash': tone('square', 900 + Math.random() * 300, 500, 0.05, 0.03); break;
    case 'die': tone('triangle', 260, 120, 0.12, 0.05); break;
    case 'ouch': tone('sawtooth', 300, 140, 0.18, 0.05); break;
    case 'oil': noise(0.7, 0.2, 900, 0.6); break;
    case 'ballista': tone('triangle', 140, 60, 0.18, 0.18); noise(0.12, 0.12, 1200, 2); break;
    case 'throw': tone('sine', 90, 50, 0.3, 0.12); break;
    case 'collapse': case 'crash': noise(0.9, 0.35, 180, 0.5); tone('sine', 70, 30, 0.6, 0.2); break;
    case 'ram': tone('sine', 80, 40, 0.25, 0.3); noise(0.15, 0.15, 300, 1); break;
    case 'gateDown': noise(1.2, 0.4, 200, 0.4); break;
    case 'ladder': noise(0.4, 0.2, 500, 0.8); break;
    case 'ladderUp': tone('square', 200, 220, 0.08, 0.04); break;
    case 'horn': tone('sawtooth', 147, 147, 1.4, 0.06); tone('sawtooth', 110, 110, 1.4, 0.05); break;
    case 'won': [392, 494, 587].forEach((f, i) => tone('triangle', f, f, 0.35, 0.08, i * 0.14)); break;
    case 'lost': [294, 247, 196].forEach((f, i) => tone('triangle', f, f * 0.98, 0.5, 0.08, i * 0.22)); break;
    case 'coin': tone('square', 1200, 1600, 0.07, 0.03); break;
    case 'build': noise(0.15, 0.12, 700, 1); break;
    case 'keepHit': tone('sine', 110, 60, 0.2, 0.12); break;
    case 'onWall': tone('square', 420, 380, 0.07, 0.025); break;
    case 'dock': noise(0.5, 0.2, 260, 0.6); break;
  }
}

