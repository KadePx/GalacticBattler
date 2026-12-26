// A mesh that more and more pieces are added to while the game runs, so that a hundred roads are still one thing to draw.
import * as THREE from 'three';
import { cutOf, SIZE } from '../gfx/arrays';
import type { Paint, Thing, Tools } from '../gfx/props';

type Numbers = Float32Array | Int8Array | Uint8Array;
/** A piece of a mesh: its corners under their names, and its triangles. */
export interface Piece { position: Float32Array; index: Uint32Array; [name: string]: Numbers | Uint32Array }
const more = <T extends Numbers | Uint32Array>(a: T, n: number): T => { const o = new (a.constructor as new (n: number) => T)(n); o.set(a as never); return o; };

export class Pool {
  readonly o: Thing; /** Corners in use. */ n = 0; private e = 0; private a: Record<string, Numbers> = {}; private ix: Uint32Array; private room: number;
  /** like: any piece, to see what its corners carry. */
  constructor(tools: Tools, paint: Paint, like: Piece, cast = false, room = 24000) {
    this.room = room; for (const k in like) if (SIZE[k] && k !== 'index') this.a[k] = new (like[k].constructor as new (n: number) => Numbers)(room * SIZE[k]); this.ix = new Uint32Array(room * 2); this.o = tools.add(this.geometry(), paint, cast); this.o.visible = false;
  }
  private geometry(): THREE.BufferGeometry { const g = cutOf(this.a); g.setIndex(new THREE.BufferAttribute(this.ix, 1)); g.setDrawRange(0, this.e); return g; }
  /** Adds a piece and gives the number of its first corner. */
  add(p: Piece): number {
    const m = p.position.length / 3, from = this.n, e = this.e; if (!m) return from;
    if (from + m > this.room || e + p.index.length > this.ix.length) { while (from + m > this.room || e + p.index.length > this.room * 2) this.room *= 2; for (const k in this.a) this.a[k] = more(this.a[k], this.room * SIZE[k]); this.ix = more(this.ix, this.room * 2); const g = this.o.geometry; this.o.geometry = this.geometry(); this.o.frustumCulled = false; g.dispose(); }
    for (const k in this.a) { this.a[k].set(p[k] as never, from * SIZE[k]); this.mark(k, from, m); } for (let i = 0; i < p.index.length; i++) this.ix[e + i] = p.index[i] + from;
    this.n += m; this.e += p.index.length; const g = this.o.geometry, q = g.index!; q.addUpdateRange(e, p.index.length); q.needsUpdate = true; g.setDrawRange(0, this.e); this.o.visible = true; return from;
  }
  /** What the corners carry under a name, to be changed by hand; mark() then says which of them changed. */
  at(name: string): Numbers { return this.a[name]; }
  mark(name: string, from: number, n: number): void { const q = this.o.geometry.getAttribute(name) as THREE.BufferAttribute; q.addUpdateRange(from * SIZE[name], n * SIZE[name]); q.needsUpdate = true; }
}
