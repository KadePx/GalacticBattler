// The woods, in a few large batches. Patches far off go in whole. Near the eye every tree is looked at by itself: only those in the picture, or whose shadow falls into it, go to the graphics chip, the nearest first, each cut as finely as its own size there asks for.
import * as THREE from 'three';
import { H, lerp, ss, TILE, W } from '../paper';
import type { TreeKind } from '../types';
import { copyOf, cutOf, each, send } from './arrays';
import type { Shapes } from './shapes';
import type { Uniforms } from './uniforms';

/** How large, in pixels, a tree has to be for the finest cut, the second and the third. Everything smaller gets the fourth. */
const FINE = [34, 13.5, 4.2], CUTS = 4, BINS = 12;
/** The most trees of one kind that get each cut. What does not fit gets the next one. */
const ROOM = [2500, 9000, Infinity, Infinity];

export interface Woods {
  view(d: number, detail: number, pxPerRad: number): void;
  /** Trees were changed: they are gathered again even if nothing has moved. */
  touch(): void;
}

/** add puts a geometry into the scene. tree holds the shared settings of the shader: size, share that is shown, sway. */
export function makeWoods(U: Uniforms, S: Shapes, tree: { value: THREE.Vector4 }, add: (g: THREE.BufferGeometry) => THREE.Mesh): Woods {
  const names = Object.keys(S.trees) as TreeKind[], cuts = names.map((k) => { const g = S.trees[k].map(cutOf); return g.length < CUTS ? [g[0], ...g] : g; }), total = names.map((k) => S.woods.reduce((n, p) => n + (p.kind === k ? p.n : 0), 0));
  const patches = S.woods.map((p) => ({ ...p, kind: names.indexOf(p.kind), ball: new THREE.Sphere(new THREE.Vector3((p.x + 0.5) * TILE - W / 2, 8, (p.y + 0.5) * TILE - H / 2), 54), far: true }));
  const lists = names.flatMap((_, kind) => ROOM.map((most, cut) => {
    const room = Math.min(total[kind], most), at = { aP: each(new Float32Array(room * 4)), aC: each(new Uint8Array(room * 4)), aR: each(new Float32Array(room * 4)) }, g = copyOf(cuts[kind][cut], at, 0), all = Object.values(at), o = add(g); for (const q of all) q.setUsage(THREE.DynamicDrawUsage); o.renderOrder = cut - CUTS; // the nearest first: what they hide need not be painted
    return { g, all, o, room, n: 0, p: at.aP.array, c: at.aC.array, r: at.aR.array };
  }));
  const reach = cuts.map(([g]) => { const a = g.attributes.position.array; let m = 0; for (let i = 0; i < a.length; i += 3) m = Math.max(m, Math.hypot(a[i], a[i + 1], a[i + 2])); return m * 1.25 + 0.1; }), sum = total.reduce((a, b) => a + b, 0);
  const patchOf = new Uint16Array(sum), treeOf = new Uint16Array(sum), binOf = new Uint16Array(sum), next = new Uint32Array(lists.length * BINS), seen = new Float64Array(23), sides = new THREE.Frustum(), pl = new Float64Array(20);

  /** size: how many pixels high a tree is from one step away. few: the share of trees that is shown. */
  const gather = (d: number, size: number, few: number): void => {
    const vy = U.uVy.value, grow = U.uNow.value, big = tree.value.x, sun = U.uSun.value, key = [...U.uVP.value.elements, grow, size, few, big, vy, sun.x, sun.z]; if (key.every((v, i) => v === seen[i])) return; seen.set(key); // nothing has moved
    sides.setFromProjectionMatrix(U.uVP.value); const { x: ex, y: ey, z: ez } = U.uCam.value, [e0, e1, e2] = FINE.map((f) => size / f), low = Math.max(sun.y, 0.2);
    for (let i = 0; i < 4; i++) { const { normal: v, constant } = sides.planes[i]; pl.set([v.x, v.y, v.z, constant, -1 - Math.max(0, -(v.x * sun.x + v.z * sun.z) / low)], i * 5); } // the last one: how far outside of this side a tree may stand, in its own heights, and still throw its shadow in
    next.fill(0); for (const l of lists) l.n = 0; let n = 0;
    patches.forEach((p, w) => {
      const { x, z } = p.ball.center, { kind, aP: a, aC: c, aR: r } = p, m = Math.min(p.n, Math.ceil(p.n * Math.min(1, few * 1.08)) + 1), near = Math.max(d * 0.75, Math.hypot(x - ex, ey, z - ez) - 42); p.far = near > (p.far ? e2 : e2 * 1.13); if (!sides.intersectsSphere(p.ball)) return;
      if (p.far) { const l = lists[kind * CUTS + 3], j = l.n * 4; l.p.set(a.subarray(0, m * 4), j); l.c.set(c.subarray(0, m * 4), j); l.r.set(r.subarray(0, m * 4), j); l.n += m; return; }
      const wide = reach[kind] * big;
      for (let i = 0, k = 0; i < m; i++, k += 4) {
        const x = a[k], y = a[k + 1] * vy, z = a[k + 2], R = a[k + 3] * wide; let q = 0; while (q < 20 && pl[q] * x + pl[q + 1] * y + pl[q + 2] * z + pl[q + 3] > R * pl[q + 4]) q += 5;
        if (q < 20 || grow > r[k + 3] + 0.05 || (r[k + 2] > 0 && grow < r[k + 2] - 0.04)) continue; // out of the picture, felled, or not grown yet
        const e = Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2); if (e < d * 0.27) continue; // right in front of the eye: the shader leaves these out
        let f = e < e0 ? 0 : e < e1 ? 1 : 2; while (lists[kind * CUTS + f].n >= lists[kind * CUTS + f].room) f++;
        const l = kind * CUTS + f, b = l * BINS + Math.min(BINS - 1, Math.floor((f === 0 ? e / e0 : f === 1 ? e / e1 : Math.max(0, e - e1) / (e2 - e1)) * BINS)); lists[l].n++; next[b]++; patchOf[n] = w; treeOf[n] = i; binOf[n++] = b;
      }
    });
    for (let b = 0, at = 0; b < next.length; b++) { if (b % BINS === 0) at = 0; const many = next[b]; next[b] = at; at += many; }
    for (let i = 0; i < n; i++) { const l = lists[Math.floor(binOf[i] / BINS)], j = next[binOf[i]]++ * 4, { aP, aC, aR } = patches[patchOf[i]], k = treeOf[i] * 4; for (let e = 0; e < 4; e++) { l.p[j + e] = aP[k + e]; l.c[j + e] = aC[k + e]; l.r[j + e] = aR[k + e]; } }
    for (const l of lists) { l.g.instanceCount = l.n; l.o.visible = l.n > 0; if (l.n) send(l.all, l.n); }
  };
  return { touch() { seen[0] = NaN; }, view(d, detail, pxPerRad) { const k = ss(150, 1100, d), big = lerp(1, 3.1, k), few = lerp(1, 0.2, k) * (detail < 1 ? lerp(1, detail, ss(60, 300, d)) : 1), t = tree.value; t.x = big; t.y = few * 1.06; t.z = d < 200 ? 0.035 : 0; gather(d, 0.67 * big * pxPerRad * detail, few); } };
}
