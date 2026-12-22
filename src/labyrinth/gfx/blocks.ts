// Every stone in the scene, drawn instanced. One rounded box is bent into place in the vertex shader from
// a small table of floats (a texture), so the main view, the reflection, the shadow map and the top-down
// height map all draw exactly the same stones from the same numbers.
import * as THREE from 'three';
import { type Blocks, FLOOR_Y, Kind } from '../layout';
import type { View } from './view';

/** Distances along one axis: flat part from -1 to 1, then the rounding (as an angle) past each end. */
interface Line { c: number; a: number }
function lines(n: number, bevel: number, ends: number, lowEnd = true): Line[] {
  const l: Line[] = [];
  if (lowEnd) for (let j = bevel; j >= 1; j--) l.push({ c: -1, a: (-Math.PI / 4) * (j / bevel) });
  for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1; l.push({ c: t * (1 - ends) + Math.sin((t * Math.PI) / 2) * ends, a: 0 }); }
  for (let j = 1; j <= bevel; j++) l.push({ c: 1, a: (Math.PI / 4) * (j / bevel) });
  return l;
}
/** Vertical lines crowd toward the top: the root of the stone is never seen. */
function rows(n: number, bevel: number): Line[] {
  const l: Line[] = [];
  for (let i = 0; i <= n; i++) l.push({ c: 1 - 2 * Math.pow(1 - i / n, 1.35), a: 0 });
  for (let j = 1; j <= bevel; j++) l.push({ c: 1, a: (Math.PI / 4) * (j / bevel) });
  return l;
}

function boxGeometry(nx: number, ny: number, nz: number, bevel: number, ends: number): THREE.BufferGeometry {
  const X = lines(nx, bevel, ends), Y = rows(ny, bevel), Z = lines(nz, bevel, ends);
  const C: number[] = [], N: number[] = [], I: number[] = [];
  const v = new THREE.Vector3();
  // axis: 0 x, 1 y, 2 z. Each face spans two other axes.
  const face = (axis: number, sign: number, uAxis: number, vAxis: number, Us: Line[], Vs: Line[]) => {
    const base = C.length / 3;
    for (const q of Vs) for (const p of Us) {
      const c = [0, 0, 0], n = [0, 0, 0];
      c[axis] = sign; n[axis] = sign;
      c[uAxis] = p.c; n[uAxis] = Math.tan(p.a);
      c[vAxis] = q.c; n[vAxis] = Math.tan(q.a);
      v.set(n[0], n[1], n[2]).normalize();
      C.push(c[0], c[1], c[2]); N.push(v.x, v.y, v.z);
    }
    const w = Us.length;
    const e = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    const right = e[uAxis].clone().cross(e[vAxis]).dot(e[axis]) * sign > 0;
    for (let j = 0; j < Vs.length - 1; j++) for (let i = 0; i < w - 1; i++) {
      const a = base + j * w + i, b = a + 1, d = a + w, f = d + 1;
      // Block space is mirrored when it is bent into the world, so the winding is the other way round.
      if (right) I.push(a, f, b, a, d, f); else I.push(a, b, f, a, f, d);
    }
  };
  face(2, 1, 0, 1, X, Y); face(2, -1, 0, 1, X, Y);
  face(0, 1, 2, 1, Z, Y); face(0, -1, 2, 1, Z, Y);
  face(1, 1, 0, 2, X, Z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(C), 3));
  g.setAttribute('aN', new THREE.BufferAttribute(new Float32Array(N), 3));
  g.setIndex(C.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(I), 1) : new THREE.BufferAttribute(new Uint16Array(I), 1));
  return g;
}

const SPHERE = new THREE.Sphere(new THREE.Vector3(), 1e9);

/** Draws some of the blocks with one material; which ones, and at what detail, is decided every frame. */
export class BlockDraw {
  readonly scene = new THREE.Scene();
  private meshes: { mesh: THREE.Mesh; ids: Float32Array; attr: THREE.InstancedBufferAttribute; geo: THREE.InstancedBufferGeometry }[] = [];
  counts: number[] = [];
  constructor(geos: THREE.BufferGeometry[], max: number, mats: THREE.Material[]) {
    this.scene.matrixWorldAutoUpdate = false;
    geos.forEach((g, i) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = g.index;
      geo.setAttribute('aC', g.getAttribute('aC')); geo.setAttribute('aN', g.getAttribute('aN'));
      const ids = new Float32Array(max);
      const attr = new THREE.InstancedBufferAttribute(ids, 1);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aI', attr);
      geo.boundingSphere = SPHERE; geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, mats[Math.min(i, mats.length - 1)]);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.meshes.push({ mesh, ids, attr, geo });
      this.counts.push(0);
    });
  }
  begin() { this.counts.fill(0); }
  add(lod: number, id: number) { this.meshes[lod].ids[this.counts[lod]++] = id; }
  end() {
    this.meshes.forEach((m, i) => {
      const n = this.counts[i];
      m.geo.instanceCount = n; m.mesh.visible = n > 0;
      if (n) { m.attr.clearUpdateRanges(); m.attr.addUpdateRange(0, n); m.attr.needsUpdate = true; }
    });
  }
}

export interface BlockState {
  top: Float32Array; theta: Float32Array; pTop: Float32Array; pTheta: Float32Array;
  glow: Float32Array; age: Float32Array; speed: Float32Array;
}

export class BlockField {
  readonly tex: THREE.DataTexture;
  readonly geos: { hi: THREE.BufferGeometry; mid: THREE.BufferGeometry; low: THREE.BufferGeometry; tiny: THREE.BufferGeometry };
  private data: Float32Array;
  private keys: Uint32Array;
  constructor(readonly B: Blocks, lite: boolean) {
    const h = Math.ceil(B.n / 64);
    this.data = new Float32Array(256 * h * 4);
    this.keys = new Uint32Array(B.n);
    for (let i = 0; i < B.n; i++) {
      const o = i * 16, d = this.data;
      d[o] = B.theta[i]; d[o + 1] = B.R[i]; d[o + 2] = B.half[i]; d[o + 3] = B.thick[i];
      d[o + 4] = B.low[i]; d[o + 5] = B.H[i]; d[o + 6] = B.seed[i]; d[o + 7] = B.kind[i];
      d[o + 8] = B.theta[i]; d[o + 9] = B.low[i]; d[o + 11] = 1000;
      d[o + 12] = B.bevel[i]; d[o + 13] = B.high[i]; d[o + 14] = B.group[i];
    }
    this.tex = new THREE.DataTexture(this.data, 256, h, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
    this.geos = lite
      ? { hi: boxGeometry(18, 12, 7, 2, 0.6), mid: boxGeometry(10, 6, 4, 1, 0.5), low: boxGeometry(5, 2, 2, 1, 0.2), tiny: boxGeometry(4, 1, 1, 1, 0) }
      : { hi: boxGeometry(44, 34, 16, 3, 0.72), mid: boxGeometry(20, 14, 8, 2, 0.6), low: boxGeometry(8, 4, 3, 1, 0.4), tiny: boxGeometry(5, 1, 1, 1, 0) };
  }
  upload(s: BlockState) {
    const d = this.data, n = this.B.dyn;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      d[o] = s.theta[i]; d[o + 4] = s.top[i]; d[o + 8] = s.pTheta[i]; d[o + 9] = s.pTop[i]; d[o + 10] = s.glow[i]; d[o + 11] = s.age[i]; d[o + 15] = s.speed[i];
    }
    this.tex.needsUpdate = true;
  }

  private fr = new THREE.Frustum();
  private sp = new THREE.Sphere();
  /** Pick the blocks a camera sees, near ones first, each at the detail its size on screen deserves. */
  cull(draw: BlockDraw, view: View, s: BlockState, cuts: number[], aboveWater: boolean) {
    const B = this.B, at = view.pos;
    this.fr.setFromProjectionMatrix(view.cullVP);
    const f = 1 / view.u.uPxAng.value;
    let m = 0;
    for (let i = 0; i < B.n; i++) {
      const top = i < B.dyn ? s.top[i] : B.low[i], th = i < B.dyn ? s.theta[i] : B.theta[i];
      if (aboveWater && top < 0.01) continue;
      const low = Math.min(FLOOR_Y - 0.1, top - 0.2), h = (top - low) / 2;
      this.sp.center.set(Math.cos(th) * B.R[i], top - h, Math.sin(th) * B.R[i]);
      this.sp.radius = Math.sqrt(B.half[i] ** 2 + B.thick[i] ** 2 + h * h) + 0.05;
      if (!this.fr.intersectsSphere(this.sp)) continue;
      const dist = Math.max(0.05, this.sp.center.distanceTo(at) - this.sp.radius);
      this.keys[m++] = (Math.min(0x1fffff, dist * 4096) << 11 >>> 0) | i;
    }
    const k = this.keys.subarray(0, m).sort();
    draw.begin();
    for (let q = 0; q < m; q++) {
      const i = k[q] & 2047, dist = (k[q] >>> 11) / 4096;
      const flat = B.kind[i] === Kind.Slab && i < B.dyn && s.top[i] < 0 ? 0.4 : B.kind[i] === Kind.Stone ? 1.8 : 1;
      const px = (2.4 * f * flat) / Math.max(0.3, dist);
      let lod = cuts.length;
      for (let c = 0; c < cuts.length; c++) if (px > cuts[c]) { lod = c; break; }
      draw.add(lod, i);
    }
    draw.end();
  }
  /** Everything standing proud of the floor (shadow casters, height map). */
  raised(draw: BlockDraw, s: BlockState, from: number) {
    const B = this.B;
    draw.begin();
    for (let i = 0; i < B.n; i++) if ((i < B.dyn ? s.top[i] : B.low[i]) > from) draw.add(0, i);
    draw.end();
  }
}
