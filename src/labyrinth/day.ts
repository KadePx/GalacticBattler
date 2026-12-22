// The light of the day: where sun and moon stand and what the air and water are like, tied to the score so
// the sun always sets just before the little sun arrives.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './layout';
import type { Cycle } from './score';

const D = Math.PI / 180;
/** Smooth curve through points that never overshoots (monotone cubic). */
function curve(p: [number, number][]) {
  const n = p.length, m = new Array<number>(n).fill(0), s = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]);
  m[0] = s[0]; m[n - 1] = s[n - 2];
  return (x: number) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, a = t * t * (3 - 2 * t), b = t * t * t - 2 * t * t + t, c = t * t * t - t * t;
    return p[i][1] * (1 - a) + p[i + 1][1] * a + (b * m[i] + c * m[i + 1]) * h;
  };
}

/** The way to the sun through the day: east is 0, turning through the south. */
export const sunAz = (c: Cycle) => { const p = c.ph; return curve([[0, -0.05], [3.2, 0.0], [p.rise, 0.07], [p.riseEnd, 0.42], [p.dayAEnd, 1.2], [(p.dayB + p.dayBEnd) / 2, 1.62], [p.dayBEnd, 2.15], [p.dayCEnd, 2.86], [p.sunset, 3.07], [p.run, 3.3], [c.length, 2 * Math.PI - 0.05]]); };

export interface DayLook { mistLow: number; mistH: number; haze: number; patch: number; wind: number; bio: number; night: number }
export class Day {
  private elS!: (t: number) => number; private azS!: (t: number) => number; private elM!: (t: number) => number; private azM!: (t: number) => number; private c!: Cycle;
  readonly look: DayLook = { mistLow: 0, mistH: 1, haze: 0, patch: 1, wind: 1, bio: 0, night: 0 };
  set(c: Cycle) {
    if (c === this.c) return;
    this.c = c; const p = c.ph, mid = (p.dayB + p.dayBEnd) / 2, L = c.length;
    this.elS = curve([[0, -4.6], [3.2, 0], [p.rise, 4.2], [p.riseEnd, 15], [p.dayAEnd, 37], [mid, 46], [p.dayBEnd, 33], [p.dayCEnd, 8.5], [p.sunset, 0.2], [p.orbIn + 9, -7], [p.run + 8, -15], [p.release - 2, -16], [L, -4.6]]);
    this.azS = sunAz(c);
    this.elM = curve([[0, -8], [p.dayCEnd, -6], [p.sunset, 3], [p.run, 21], [(p.run + p.runEnd) / 2, 36], [p.runEnd, 39], [p.release, 30], [L, 6]]);
    this.azM = curve([[0, 0.2], [p.sunset, 0.55], [p.run, 0.95], [p.runEnd, 1.95], [L, 2.9]]);
  }
  sun(t: number, out: THREE.Vector3) { const e = this.elS(clamp(t, 0, this.c.length)) * D, a = this.azS(clamp(t, 0, this.c.length)); return out.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)); }
  moon(t: number, out: THREE.Vector3) { const e = this.elM(clamp(t, 0, this.c.length)) * D, a = this.azM(clamp(t, 0, this.c.length)); return out.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)); }
  /** Moonlight comes and goes gently round the ends of the night. */
  moonUp(t: number) { const p = this.c.ph; return smooth(p.sunset + 1, p.run, t) * (1 - smooth(p.release + 1, this.c.length - 1.5, t)); }
  air(t: number): DayLook {
    const p = this.c.ph, l = this.look, dawn = 1 - smooth(p.rise + 4, p.riseEnd + 6, t), dusk = smooth(p.dayCEnd - 4, p.sunset + 3, t), late = smooth(p.release, this.c.length, t);
    l.night = smooth(p.sunset + 2, p.run, t) * (1 - smooth(p.release + 3, this.c.length + 2, t));
    l.mistLow = 0.006 + 0.034 * dawn + 0.012 * dusk * (1 - late) + 0.034 * late; l.mistH = lerp(0.9, 1.25, Math.max(dawn, late)); l.haze = 0.0011 + 0.0013 * dawn + 0.0007 * dusk; l.patch = 1;
    l.wind = 0.42 + 0.58 * (1 - dawn) * (1 - dusk) + 0.02 * dusk; l.bio = l.night;
    return l;
  }
}
