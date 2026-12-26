// Turns the plain arrays shapes.ts makes into geometry.
import * as THREE from 'three';

type Numbers = Float32Array | Uint8Array | Int8Array;
/** How many numbers a corner carries under each name. */
export const SIZE: Record<string, number> = { position: 3, normal: 4, color: 4, aD: 4, aE: 3, aU: 4, aC: 4, aT: 4, aM: 3, aS: 3, aK: 4, aL: 4, aO: 2 };

/** One entry for every copy that is drawn. */
export const each = (a: Float32Array | Uint8Array, n = 4): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(a, n, a instanceof Uint8Array);
/** Hangs plain arrays on a new geometry, each under its own name. */
export function cutOf(m: object): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(m as Record<string, Numbers>)) if (SIZE[k]) g.setAttribute(k, new THREE.BufferAttribute(a, SIZE[k], !(a instanceof Float32Array))); return g;
}
/** The same geometry drawn n times, each time with other entries. */
export function copyOf(g: THREE.BufferGeometry, at: Record<string, THREE.InstancedBufferAttribute>, n: number): THREE.InstancedBufferGeometry {
  const c = new THREE.InstancedBufferGeometry(); c.setIndex(g.index); for (const k in g.attributes) c.setAttribute(k, g.attributes[k]); for (const k in at) c.setAttribute(k, at[k]); c.instanceCount = n; return c;
}
/** Hands the first n entries of arrays that change to the graphics chip. None at all would send everything. */
export function send(all: THREE.BufferAttribute[], n: number): void { if (n) for (const q of all) { q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } }
