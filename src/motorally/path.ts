// Replays: a 10 Hz track of each run, delta-encoded into a short URL-safe string.
// Shared by the game and the API (track.ts has checkRun, which rejects impossible runs).

import { DT, SAMPLE_EVERY } from './sim';

/** One replay frame. state: 0 riding, 1 in the air, 2 crashed. */
export interface Sample { x: number; z: number; y: number; h: number; pitch: number; lean: number; state: number; boost: boolean }

const FIELDS = 6;
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const IDX = new Int8Array(128).fill(-1);
for (let i = 0; i < 64; i++) IDX[ALPHA.charCodeAt(i)] = i;

export const SAMPLE_MS = SAMPLE_EVERY * DT * 1000; // 100
export const MAX_SAMPLES = 3600; // six minutes
export const stepsToMs = (steps: number) => Math.round(steps * DT * 1000);

function quant(s: Sample): number[] {
  const flags = (s.state & 3) | (s.boost ? 4 : 0) | (((Math.round(Math.max(-1, Math.min(1, s.lean)) * 100) + 128) & 255) << 3);
  return [Math.round(s.x * 10), Math.round(s.z * 10), Math.round(s.y * 50), Math.round(s.h * 500), Math.round(s.pitch * 200), flags];
}

/** Headings are stored unwrapped so deltas stay small; the recorder keeps them continuous. */
export function encode(samples: Sample[]): string {
  let out = '';
  let prev = [0, 0, 0, 0, 0, 0];
  for (const s of samples) {
    const q = quant(s);
    for (let f = 0; f < FIELDS; f++) {
      const d = q[f] - prev[f];
      let v = d >= 0 ? d * 2 : -d * 2 - 1;
      while (v >= 32) { out += ALPHA[32 | (v & 31)]; v = Math.floor(v / 32); }
      out += ALPHA[v];
    }
    prev = q;
  }
  return out;
}

export function decode(str: string): Sample[] | null {
  if (typeof str !== 'string') return null;
  const out: Sample[] = [];
  const cur = [0, 0, 0, 0, 0, 0];
  let f = 0, v = 0, mul = 1;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const k = code < 128 ? IDX[code] : -1;
    if (k < 0) return null;
    v += (k & 31) * mul;
    if (k & 32) { mul *= 32; if (mul > 2 ** 30) return null; continue; }
    cur[f] += v & 1 ? -(v + 1) / 2 : v / 2;
    v = 0; mul = 1;
    if (++f === FIELDS) {
      f = 0;
      const fl = cur[5];
      out.push({
        x: cur[0] / 10, z: cur[1] / 10, y: cur[2] / 50, h: cur[3] / 500, pitch: cur[4] / 200,
        lean: (((fl >> 3) & 255) - 128) / 100, state: fl & 3, boost: !!(fl & 4),
      });
      if (out.length > MAX_SAMPLES) return null;
    }
  }
  return f === 0 && v === 0 ? out : null;
}
