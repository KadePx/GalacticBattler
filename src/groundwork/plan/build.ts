// Whether a building fits somewhere, and how to walk up to it.
import type { House, Pt } from '../types';
import { wet } from './ground';
import { track } from './rails';
import { around, claim, footprint, gapTo, house, sheet, touch, type Taken } from './stand';

/** What to know about a building before it stands: off is how far it keeps from a railway, low the lowest sheet it may stand on. */
export type Wish = Partial<House> & { off?: number; low?: number };
/** Whether a building fits: level, dry, clear of the tracks, and nothing else there at the time. */
export const room = (m: string, x: number, y: number, th: number, { s = 1, at = 0, gone = 9, off = 0.4, low = 1 }: Wish = {}): Taken | null => {
  const b = footprint(m, x, y, th, s), S = sheet(b.x, b.y); if (S < low) return null; for (const a of [-1, -0.5, 0, 0.5, 1]) for (const e of [-1, 0, 1]) { const X = b.x + b.c * b.w * a + b.n * b.d * e, Y = b.y + b.c * b.d * e - b.n * b.w * a; if (sheet(X, Y) !== S || wet(X, Y) < 0.14 || track(X, Y) < off) return null; }
  for (const q of around(b.x, b.y)) if (q.t0 < gone && q.t1 > at && touch(b, q)) return null; return Object.assign(b, { t0: at, t1: gone });
};
/** Builds it, if it fits. */
export const put = (m: string, x: number, y: number, th: number, o: Wish = {}): House | null => { const b = room(m, x, y, th, o); if (!b) return null; claim(b); return house(m, x, y, th, o); };
/** Ways to walk up to a building from the open: [far, middle, near], clear of water, walls and rails. n: only from that side, long: how much open ground it takes. */
export const wayIn = (x: number, y: number, n?: Pt, long = 2): Pt[][] => { const o: Pt[][] = []; for (let i = 0; i < 24; i++) { const g = (i / 24) * 6.2832, c = Math.cos(g), s = Math.sin(g), P = (d: number): Pt => [x + c * d, y + s * d]; if (n && c * n[0] + s * n[1] < (long < 2 ? -0.1 : 0.35)) continue; let d0 = 0.5; while (d0 < 2.2 && gapTo(...P(d0)) < 0.24) d0 += 0.1; if (d0 >= 2.2 || [0, 0.2, 0.4, 0.6, 0.8, 1].some((e) => { const q = P(d0 + e * long); return gapTo(...q) < 0.22 || track(...q) < 0.7 || wet(...q) < 0.4 || sheet(...q) < 1; })) continue; o.push([P(d0 + long), P(d0 + long / 2), P(d0)]); } return o; };
