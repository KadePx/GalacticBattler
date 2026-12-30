// Things that come onto the land while it is played: houses, works, cows, haystacks. They join the copies the land
// has of its own, so they are drawn together with them and look like them.
import type * as THREE from 'three';
import { bytes, linear } from '../colour';
import type { Tools } from '../gfx/props';
import { NEVER, type Shapes } from '../gfx/shapes';
import type { Life } from '../life';
import { topY, wx, wz } from '../paper';
import type { Thing } from './plots';
import { sheet } from './terrain';

/** Something that stands on the land: a model, and which copy of it. */
export interface Stood { m: string; i: number }

export class Flock {
  private spare = new Map<string, { i: number; from: number }[]>(); private lamps: { i: number; from: number }[]; private smokes: number[]; private seed = 0.37;
  /** lamps: how many the land has of its own; those after them are spare. smokes: the same for its smoke. */
  constructor(private S: Shapes, private L: Life, private tools: Tools, private clock: () => number, lamps: number, smokes: number) {
    this.lamps = Array.from({ length: S.lamps.aO.length / 2 - lamps }, (_, i) => ({ i: S.lamps.aO.length / 2 - 1 - i, from: 0 })); this.smokes = Array.from({ length: L.smoke.length - smokes }, (_, i) => L.smoke.length - 1 - i);
  }
  /** Puts a thing on the land. at: when it comes, or 0 if it has always been there. */
  add(t: Thing, at: number): Stood | null {
    const c = this.S.houses[t.m]; if (!c) return null; const free = this.spare.get(t.m), k = free ? free.findIndex((f) => f.from < this.clock()) : -1, i = k >= 0 ? free!.splice(k, 1)[0].i : c.n < c.a.length / 4 ? c.n++ : -1; if (i < 0) return null;
    const j = i * 4; this.seed = (this.seed * 7.31 + 0.137) % 1; c.a.set([wx(t.x), t.gy ?? topY(sheet(t.x, t.y)), wz(t.y), t.s], j); c.b.set([t.th, t.sy ?? 1, at, NEVER], j); c.c.set(bytes(t.w ?? '#ffffff'), j); c.c[j + 3] = (t.o ?? 0) * 250; c.d.set(bytes(t.r ?? '#ffffff'), j); c.d[j + 3] = this.seed * 255; return { m: t.m, i };
  }
  /** Takes it away again. at: when it goes, below zero if it was never there. */
  off(q: Stood, at: number): void { const c = this.S.houses[q.m]; c.b[q.i * 4 + 3] = at; const l = this.spare.get(q.m), e = { i: q.i, from: at + 0.05 }; if (l) l.push(e); else this.spare.set(q.m, [e]); }
  /** How far it has risen, from 0 to 1. Gives whether one could see the difference. */
  rise(q: Stood, sy: number): boolean { const b = this.S.houses[q.m].b, j = q.i * 4 + 1; if (Math.abs(b[j] - sy) < 0.006) return false; b[j] = sy; return true; }

  /** A light beside a door. */
  light(x: number, y: number, gy: number, up: number, at: number, size = 0.85, colour = '#ff9a3c', strong = 1.3): number {
    const k = this.lamps.findIndex((l) => l.from < this.clock()); if (k < 0) return -1; const [{ i }] = this.lamps.splice(k, 1), { position: P, aL, aO } = this.S.lamps; P.set([wx(x), gy, wz(y)], i * 3); aL.set([...linear(colour).map((v) => v * strong), up], i * 4); aO.set([at, size], i * 2); this.sent(i, true); return i;
  }
  /** A light that somebody carries: moved every frame. x, y, z: in the picture; size 0 puts it out. */
  carry(i: number, x: number, y: number, z: number, up: number, size: number): void { if (i < 0) return; const { position: P, aL, aO } = this.S.lamps; P.set([x, y, z], i * 3); aL[i * 4 + 3] = up; aO[i * 2] = 0; aO[i * 2 + 1] = size; this.sent(i, true); }
  dark(i: number, now: number): void { this.S.lamps.aO[i * 2] = -Math.max(now, 0.001); this.lamps.push({ i, from: now + 0.05 }); this.sent(i, false); }
  private sent(i: number, all: boolean): void { const g = this.tools.lamps; for (const [k, n] of all ? ([['position', 3], ['aL', 4], ['aO', 2]] as const) : ([['aO', 2]] as const)) { const q = g.getAttribute(k) as THREE.BufferAttribute; q.addUpdateRange(i * n, n); q.needsUpdate = true; } }

  /** A chimney that smokes. small: 0 a big one, 1 a smaller one, 2 that of a house. */
  smoke(x: number, y: number, gy: number, up: number, small: 0 | 1 | 2, at: number): number { const i = this.smokes.pop(); if (i === undefined) return -1; Object.assign(this.L.smoke[i], { x: wx(x), z: wz(y), gy, up, at, small, on: 1 }); return i; }
  /** How strong it smokes. */
  puff(i: number, on: number): void { if (i >= 0) this.L.smoke[i].on = on; }
  clear(i: number): void { if (i < 0) return; Object.assign(this.L.smoke[i], { at: NEVER, on: 0 }); this.smokes.push(i); }
}
