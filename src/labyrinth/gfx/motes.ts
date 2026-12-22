// Everything small that moves through the air: water thrown up and shed by the stones, stone dust, the little
// sun's embers, motes that only show where light gets between the walls, and a few birds at either end of the
// day. Each speck is written once, when it is born; the graphics card works out the rest of its flight.
import * as THREE from 'three';
import type { DayLook } from '../day';
import { RINGS, TAU, clamp, lerp, ringN, ringR, rng, smooth } from '../layout';
import type { World } from '../world';
import { COMMON, DOME } from './chunks';
import { HEAD, type U } from './core';
import { ORB, SHADOW1 } from './field';
import { VIEW } from './view';

const enum Bit { Drop = 0, Mist = 1, Dust = 2, Ember = 3 }

const LIT = /* glsl */ `
uniform sampler2D uDome; uniform float uLakeLod;
float hgp(float c, float g) { return (1. - g * g) / (4. * PI * pow(1. + g * g - 2. * g * c, 1.5)); }
/** Light a speck at p sends on toward the camera; \`g\` is how much of it carries straight on. */
vec3 lightAt(vec3 p, vec3 w, float g) {
  vec3 l = textureLod(uDome, vec2(.5), uLakeLod).rgb + uKeyCol * shadow1(p) * mix(hgp(dot(w, uKeyDir), g), .08, .35);
  if (uOrbCol.r > 0.) { vec3 D = uOrb.xyz - p; float r2 = dot(D, D); l += uOrbCol * orbVis1(p) / (r2 + .2) * mix(hgp(dot(w, D) / sqrt(r2 + 1e-4), g), .08, .35); }
  return l;
}`;

const BIT_VERT = /* glsl */ `${HEAD}${COMMON}${VIEW}${SHADOW1}${ORB}${LIT}
in vec2 aQ; in vec4 aP, aV, aS; // corner; start, birth; speed, life; size, kind, seed, thickness
uniform sampler3D uNoise, uNoiseV; uniform mat4 uJitVP; uniform float uNow;
out vec2 vQ; out vec4 vC; out vec2 vN; flat out float vK; flat out vec2 vZ;
void main() {
  gl_Position = vec4(2., 2., 2., 1.); vQ = aQ; vC = vec4(0.); vN = vec2(0.); vK = aS.y; vZ = vec2(0., 1.);
  float age = uNow - aP.w, u = age / aV.w, k = aS.y; if (u < 0. || u >= 1.) return;
  float drag = k < .5 ? .35 : k < 1.5 ? 1.5 : k < 2.5 ? 2.4 : 1.1, g = k < .5 ? 9.81 : k < 1.5 ? -.03 : k < 2.5 ? .16 : -.40;
  float e = exp(-drag * age), f = (1. - e) / drag; vec3 p = aP.xyz + aV.xyz * f, v = aV.xyz * e; p.y -= g * (age - f) / drag; v.y -= g * f;
  if (k > .5) p += textureLod(uNoise, p * .15 + vec3(aS.z, uNow * .03, aS.z * 3.1), 0.).xyz * (k > 2.5 ? .34 : .22) * min(age, 2.);
  if (p.y < .004) return;
  vec3 d = p - uCam; float dist = length(d); if (dist < .3) return; vec3 w = d / dist, X, Y;
  float r = aS.x * (k < .5 ? 1. : k < 2.5 ? 1. + 2.2 * sqrt(u) : 1. - .6 * u), thin = max(1., .62 * uPxAng * dist / r); r *= thin; // never thinner than a pixel, only fainter
  if (k < .5 || k > 2.5) { vec3 a = v - w * dot(v, w); float sp = length(a); Y = sp > .02 ? a / sp : vec3(0., 1., 0.); X = normalize(cross(Y, w)); Y *= 1. + sp * .0085 / r; }
  else { X = normalize(vec3(w.z, 0., -w.x)); Y = cross(X, w); float t = aS.z * TAU + age * (fract(aS.z * 7.3) - .5) * .5, c = cos(t), s = sin(t); vec3 q = X * c + Y * s; Y = Y * c - X * s; X = q; }
  vec4 c = uJitVP * vec4(p + (X * aQ.x + Y * aQ.y) * r, 1.); gl_Position = c; vZ = vec2(dist * dot(w, normalize(uRay * vec3(.5, .5, 1.))), k < .5 || k > 2.5 ? .02 : r * .8);
  float a; vec3 L;
  if (k < .5) { a = .8 * (1. - .4 * u); L = lightAt(p, w, .72) * 2.6; }
  else if (k < 1.5) { a = aS.w * pow(1. - u, 1.4) * smoothstep(0., .14, u); L = lightAt(p, w, .55) * 1.25; }
  else if (k < 2.5) { a = aS.w * pow(1. - u, 1.3) * smoothstep(0., .05, u); L = lightAt(p, w, .4) * vec3(.74, .66, .54) * 1.6; }
  else { float q = 1. - u; a = .45 * q; L = mix(vec3(1., .17, .02), vec3(1., .60, .24), q * q) * 62. * q * q * (.6 + .4 * sin(age * (17. + 20. * fract(aS.z * 5.1)) + aS.z * 40.)); }
  if (k > .5 && k < 2.5) { a *= smoothstep(.6, 3., dist); vN = vec2(aS.z * 13.7, aS.z * 5.9); } else a *= smoothstep(.5, 1.8, dist) / thin;
  vC = vec4(L * a, a);
}`;

const BIT_FRAG = /* glsl */ `${HEAD}${COMMON}${VIEW}
uniform sampler2D uDepth; uniform sampler3D uNoise, uNoiseV; uniform float uNow;
in vec2 vQ; in vec4 vC; in vec2 vN; flat in float vK; flat in vec2 vZ; out vec4 o;
void main() {
  float r2 = dot(vQ, vQ); if (r2 >= 1.) discard;
  float d = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r, z = d < 1. ? linZ(d) : 1e6, s = sat((z - vZ.x) / vZ.y); if (s <= 0.) discard;
  float a = vK > .5 && vK < 2.5 ? sq(1. - r2) * sat(.72 + 1.15 * texture(uNoiseV, vec3(vQ * .24 + vN, uNow * .04)).r) : 1. - smoothstep(.25, 1., sqrt(r2));
  o = vC * a * s;
}`;

/** Dust that is always there, in a box that follows the camera; it wraps round, so it never runs out. */
const AIR_VERT = /* glsl */ `${HEAD}${COMMON}${VIEW}${SHADOW1}${ORB}${LIT}
in vec2 aQ; uniform sampler3D uNoise, uNoiseV; uniform mat4 uJitVP; uniform float uNow, uDust;
out vec2 vQ; out vec4 vC; out vec2 vN; flat out float vK; flat out vec2 vZ;
void main() {
  vQ = aQ; vN = vec2(0.); vK = 0.; vZ = vec2(0., 1.); vC = vec4(0.); gl_Position = vec4(2., 2., 2., 1.);
  vec3 h = hash3(ivec3(gl_InstanceID, 17, 5)), L = vec3(15., 6., 15.), p = h * L; float base = max(0., uCam.y - 4.);
  p.xz += uNow * vec2(.11, .05) * (.6 + .8 * h.y); p.y += uNow * (.02 + .03 * h.x); p += textureLod(uNoise, h * 3. + uNow * .012, 0.).xyz * .7;
  p.xz = mod(p.xz - uCam.xz, L.xz) - L.xz * .5 + uCam.xz; p.y = mod(p.y - base, L.y) + base;
  vec3 d = p - uCam; float dist = length(d); if (dist < .35 || p.y < .03) return; vec3 w = d / dist;
  float r = mix(.0016, .0042, h.z * h.z), px = .7 * uPxAng * dist, k = min(1., r / px); r = max(r, px);
  vec3 X = normalize(vec3(w.z, 0., -w.x)), Y = cross(X, w); gl_Position = uJitVP * vec4(p + (X * aQ.x + Y * aQ.y) * r, 1.);
  vZ = vec2(dist * dot(w, normalize(uRay * vec3(.5, .5, 1.))), .02);
  float a = uDust * k * (1. - smoothstep(.36, .5, max(abs(d.x) / L.x, abs(d.z) / L.z))) * smoothstep(.35, 1.2, dist); vec3 l = lightAt(p, w, .8) - textureLod(uDome, vec2(.5), uLakeLod).rgb * .75; vC = vec4(max(l, 0.) * 3.2 * a, a * .35);
}`;

const BIRD_VERT = /* glsl */ `${HEAD}${COMMON}${VIEW}${DOME}
in vec3 aB; uniform sampler3D uNoise, uNoiseV; uniform sampler2D uDome; uniform mat4 uJitVP; uniform float uNow; uniform vec4 uAt; uniform vec3 uDir, uKeyCol; // where the flock is, how much of it shows; heading
out vec2 vQ; out vec4 vC; out vec2 vN; flat out float vK; flat out vec2 vZ;
void main() {
  vec3 h = hash3(ivec3(gl_InstanceID, 3, 11)), q = hash3(ivec3(gl_InstanceID, 9, 2)), F = uDir, R = normalize(vec3(-F.z, 0., F.x)), U = vec3(0., 1., 0.);
  vec3 n = textureLod(uNoise, h * 4. + uNow * vec3(.021, .013, .017), 0.).xyz, c = uAt.xyz + F * (h.x - .5) * 26. + U * (h.y - .5) * 6. + R * (h.z - .5) * 17. + n * 4.;
  F = normalize(F + n * .22);
  float beat = sin(uNow * (8.5 + 2.4 * q.x) + q.y * TAU), glide = smoothstep(-.35, .35, sin(uNow * (.55 + .3 * q.z) + q.z * TAU)), fl = mix(.22, beat, glide), s = .85 + .3 * q.x;
  vec3 P = c + (R * aB.x * .50 * (1. - .22 * abs(fl)) + F * (aB.y * .19 - abs(aB.x) * .05) + U * abs(aB.x) * (.06 + .30 * fl)) * s;
  gl_Position = uAt.w > 0. ? uJitVP * vec4(P, 1.) : vec4(2., 2., 2., 1.); vec3 d = P - uCam; float dist = length(d);
  vec3 sky = textureLod(uDome, domeUv(normalize(vec3(d.x, max(d.y, .02 * dist), d.z))), 1.).rgb; float a = min(1., .16 / (uPxAng * dist)); vC = vec4(mix(textureLod(uDome, vec2(.5), 4.).rgb * .07 + uKeyCol * .004, sky, 1. - exp(-dist / 420.)) * a, a) * uAt.w;
  vQ = vec2(0.); vN = vec2(0.); vK = 0.; vZ = vec2(gl_Position.w, .05);
}`;

const QUAD = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
const pick = (a: number, b: number) => a + (b - a) * Math.random(); // (looks only: nothing here changes what the stones do)

export class Motes {
  readonly scene = new THREE.Scene();
  private p: THREE.InstancedBufferAttribute; private v: THREE.InstancedBufferAttribute; private s: THREE.InstancedBufferAttribute;
  private head = 0; private from = 0; private wrote = 0; private cam = new THREE.OrthographicCamera();
  private now = 0; private dens: number; private wasOn = false; private ox = 0; private oy = 0; private oz = 0; private owed = 0;
  private due: { t: number; x: number; z: number }[] = [];
  private u = { uNow: { value: 0 }, uDust: { value: 0 }, uAt: { value: new THREE.Vector4() }, uDir: { value: new THREE.Vector3(1, 0, 0) } };
  private flight: { t0: number; t1: number; x: number; y: number; z: number; dir: THREE.Vector3 }[] = []; private day = -1;
  /** A small splash on the lake. */
  ripple?: (x: number, z: number, r: number, amp: number) => void;

  constructor(readonly cap: number, air: number, shared: U) {
    this.dens = cap / 9000; this.scene.matrixWorldAutoUpdate = false;
    const at = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.p = at(4); this.v = at(4); this.s = at(4); (this.p.array as Float32Array).fill(-1e6);
    const uniforms = { ...shared, ...this.u };
    const mat = (name: string, vertexShader: string) => new THREE.RawShaderMaterial({
      name, glslVersion: THREE.GLSL3, vertexShader, fragmentShader: BIT_FRAG.replace('r2 >= 1.', name === 'birds' ? 'false' : 'r2 >= 1.'), uniforms, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, toneMapped: false,
      // Colour is laid over what is there; the alpha left behind tells the smoothing pass how new this spot is.
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('aQ', new THREE.BufferAttribute(QUAD, 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    const add = (g: THREE.InstancedBufferGeometry, n: number, m: THREE.Material, order: number) => { g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = order; this.scene.add(q); return q; };
    const b = new THREE.InstancedBufferGeometry(); // two wings and a body
    b.setAttribute('aB', new THREE.BufferAttribute(new Float32Array([0, 0.45, 0, 0, -0.35, 0, 1, -0.25, 1, 0, 0.45, 0, -1, -0.25, 1, 0, -0.35, 0, 0, 1, 0, 0.09, 0, 0, -0.09, 0, 0, 0.09, 0, 0, 0, -1, 0, -0.09, 0, 0]), 3));
    this.birds = add(b, 34, mat('birds', BIRD_VERT), 0);
    const g = quad(); g.setAttribute('aP', this.p); g.setAttribute('aV', this.v); g.setAttribute('aS', this.s);
    add(g, cap, mat('bits', BIT_VERT), 2); this.air = add(quad(), air, mat('air-dust', AIR_VERT), 1);
  }
  private birds: THREE.Mesh; private air: THREE.Mesh;

  private put(k: Bit, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, thick = 0) {
    const i = this.head * 4, P = this.p.array as Float32Array, V = this.v.array as Float32Array, S = this.s.array as Float32Array;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = this.now; V[i] = vx; V[i + 1] = vy; V[i + 2] = vz; V[i + 3] = life; S[i] = size; S[i + 1] = k; S[i + 2] = Math.random(); S[i + 3] = thick;
    this.head = (this.head + 1) % this.cap; this.wrote++;
  }

  /** `clock` runs on until clear(); `near` is where the camera is. */
  update(W: World, near: THREE.Vector3, clock: number, dt: number, look: DayLook, cut: boolean) {
    this.now = clock; this.u.uNow.value = clock; this.from = this.head; this.wrote = 0;
    if (W.index !== this.day) this.plan(W);
    this.u.uDust.value = 0.10 + 0.16 * look.night + 0.10 * smooth(0.0012, 0.0024, look.haze); this.air.visible = near.y < 9;
    if (dt > 0 && !cut) { this.stones(W, near, dt); this.sun(W, dt); }
    this.fly(W);
    for (let i = this.due.length - 1; i >= 0; i--) if (this.due[i].t <= clock) { const q = this.due[i]; this.ripple?.(q.x, q.z, pick(0.10, 0.17), pick(0.010, 0.022)); this.due.splice(i, 1); }
    for (const a of [this.p, this.v, this.s]) {
      a.clearUpdateRanges(); if (!this.wrote) continue;
      const n = Math.min(this.wrote, this.cap), first = Math.min(n, this.cap - this.from);
      a.addUpdateRange(this.from * 4, first * 4); if (n > first) a.addUpdateRange(0, (n - first) * 4); a.needsUpdate = true;
    }
  }

  private stones(W: World, near: THREE.Vector3, dt: number) {
    const B = W.B, D = this.dens;
    for (let b = 0; b < B.dyn; b++) {
      const top = W.top[b], was = W.pTop[b], sp = W.speed[b], up = top > 0 && was <= 0, down = top <= 0 && was > 0, age = W.age[b];
      const pour = top > 0.02 && sp > 0.15 && age < 6, drip = age > 1.2 && age < 11 && top > 0.8;
      if (!(up || down || pour || drip)) continue;
      const th = W.theta[b], R = B.R[b], c = Math.cos(th), s = Math.sin(th), dist = Math.hypot(c * R - near.x, s * R - near.z, top - near.y), wall = B.group[b] < RINGS, m = wall ? 1 : 0.5;
      const lod = clamp(17 / dist, 0.1, 1) * D * m, H = B.half[b], T = B.thick[b];
      const edge = (inset: number) => { // somewhere round the rim: where, and which way is out
        const end = Math.random() < T / (T + H) * 0.6, side = Math.random() < 0.5 ? -1 : 1, x = end ? side * (H - inset) : pick(-H, H), z = end ? pick(-T, T) : side * (T - inset), a = th + x / R, ca = Math.cos(a), sa = Math.sin(a), r = R + z;
        return end ? { x: ca * r, z: sa * r, nx: -sa * side, nz: ca * side } : { x: ca * r, z: sa * r, nx: ca * side, nz: sa * side };
      };
      if (up || down) {
        const v = clamp(Math.abs(sp), 0.25, 2.2) / 1.2, n = Math.round((down ? 130 : 96) * lod * (0.5 + 0.5 * v));
        for (let i = 0; i < n; i++) { const e = edge(down ? T * Math.random() * 0.8 : -0.02), q = Math.random() ** 2, vy = lerp(0.7, down ? 3.5 : 2.5, q) * (0.55 + 0.45 * v), o = (down ? pick(-0.3, 0.55) : pick(0.15, 0.95)) * (0.5 + 0.5 * v); this.put(Bit.Drop, e.x, 0.02, e.z, e.nx * o + pick(-0.25, 0.25), vy, e.nz * o + pick(-0.25, 0.25), (2 * vy) / 9 + 0.1, 0.0055 + 0.0135 * Math.random() ** 2); }
        const k = Math.random() < lod * 3 ? (down ? 4 : 3) : 1;
        for (let i = 0; i < k; i++) { const e = edge(down ? T * 0.6 : 0); this.put(Bit.Mist, e.x, 0.12, e.z, e.nx * 0.35 + pick(-0.1, 0.1), pick(0.25, 0.7), e.nz * 0.35 + pick(-0.1, 0.1), pick(1.5, 2.9), pick(0.3, 0.6) * (0.6 + 0.4 * m), pick(0.12, 0.24) * (down ? 1.3 : 1)); }
      }
      if (pour && dist < 34) { // what was standing on the stone runs off its edges
        let n = 190 * lod * Math.exp(-age * 0.8) * dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
        for (let i = 0; i < n; i++) { const e = edge(-0.01), o = pick(0.08, 0.4); this.put(Bit.Drop, e.x, top - pick(0.01, 0.09), e.z, e.nx * o, sp * 0.8 + pick(-0.3, 0.05), e.nz * o, 1.1, pick(0.005, 0.0125)); }
      }
      if (drip && dist < 22 && Math.random() < dt * 2.6 * Math.exp(-(age - 1.2) * 0.32) * m) { const e = edge(-0.012); this.put(Bit.Drop, e.x, top - 0.05, e.z, 0, 0, 0, 1.2, pick(0.006, 0.0095)); if (this.due.length < 24) this.due.push({ t: W.clock + Math.sqrt((2 * top) / 9.4), x: e.x, z: e.z }); }
    }
    for (const e of W.fired) {
      if (e.type === 'lock' || e.type === 'stop' || (e.type === 'ring' && e.id < RINGS)) { // a whole ring lurches: grit shaken from its joints
        if (e.id >= RINGS) continue;
        const n = ringN(e.id), R = ringR(e.id), lock = e.type === 'lock', k = Math.round((lock ? 1 : 0.4) * n * clamp(D * 1.4, 0.3, 1));
        for (let i = 0; i < k; i++) {
          const a = W.theta[B.ringStart[e.id] + Math.floor(Math.random() * n)] + Math.PI / n, y = pick(0.5, 2.1), side = Math.random() < 0.5 ? -1 : 1, r = R + side * 0.46, c = Math.cos(a), s = Math.sin(a);
          this.put(Bit.Dust, c * r, y, s * r, c * side * pick(0.15, 0.5), pick(-0.25, 0.1), s * side * pick(0.15, 0.5), pick(1.6, 3.4), pick(0.12, 0.26), pick(0.05, 0.12) * (lock ? 1.2 : 0.7));
        }
        if (lock) for (let i = 0; i < 34 * D + 12; i++) { const a = Math.random() * TAU, r = R + pick(-0.03, 0.03), g = e.id * 1.0; this.put(Bit.Ember, Math.cos(a) * r, (B.high[B.ringStart[e.id]] || 2.2) + 0.02, Math.sin(a) * r, pick(-0.25, 0.25), pick(0.4, 1.5) + g * 0.03, pick(-0.25, 0.25), pick(0.7, 1.9), pick(0.005, 0.010)); }
      }
      if (e.type === 'arrive' || e.type === 'release') { const o = W.orb, n = Math.round((e.type === 'release' ? 230 : 70) * clamp(D, 0.35, 1)); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, h = pick(-1, 1), q = Math.sqrt(1 - h * h), v = pick(0.8, e.type === 'release' ? 5 : 2.2); this.put(Bit.Ember, o.x + Math.cos(a) * q * 0.4, o.y + h * 0.4, o.z + Math.sin(a) * q * 0.4, Math.cos(a) * q * v, h * v * 0.7 + 0.3, Math.sin(a) * q * v, pick(0.9, 2.6), pick(0.005, 0.012)); } }
    }
  }

  /** Embers in the little sun's wake. */
  private sun(W: World, dt: number) {
    const o = W.orb, near = o.on && Math.abs(o.x) < 95, jump = Math.hypot(o.x - this.ox, o.z - this.oz) > 30;
    if (near && this.wasOn && !jump) {
      const run = Math.hypot(o.x - this.ox, o.z - this.oz); this.owed += (dt * (15 + 9 * o.power) + run * 5) * clamp(this.dens * 1.3, 0.35, 1);
      const n = Math.floor(this.owed); this.owed -= n;
      for (let i = 0; i < n; i++) { const f = Math.random(), a = Math.random() * TAU, h = pick(-1, 1), q = Math.sqrt(1 - h * h) * 0.40; this.put(Bit.Ember, lerp(this.ox, o.x, f) + Math.cos(a) * q, lerp(this.oy, o.y, f) + h * 0.40, lerp(this.oz, o.z, f) + Math.sin(a) * q, clamp(o.vx * 0.22, -3, 3) + Math.cos(a) * pick(0.05, 0.35), pick(0.0, 0.5), clamp(o.vz * 0.22, -3, 3) + Math.sin(a) * pick(0.05, 0.35), pick(0.8, 2.9), pick(0.0035, 0.0085)); }
    }
    this.wasOn = near; this.ox = o.x; this.oy = o.y; this.oz = o.z;
  }

  /** One flock comes in with the light and one leaves with it. */
  private plan(W: World) {
    this.day = W.index; const R = rng((W.seed * 31 + W.index * 977) >>> 0), p = W.cycle.ph, d = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize(), s = R.f() < 0.5 ? 1 : -1;
    this.flight = [
      { t0: 0.6, t1: p.rise + 17, x: -78, y: R.range(13, 18), z: s * R.range(24, 62), dir: d(1, 0.012, -s * R.range(0.05, 0.4)) },
      { t0: p.dayCEnd - 5, t1: p.sunset + 6, x: 92, y: R.range(17, 24), z: s * R.range(20, 52), dir: d(-1, 0.006, -s * R.range(0.15, 0.5)) },
    ];
  }
  private fly(W: World) {
    const f = this.flight.find((q) => W.t > q.t0 && W.t < q.t1); this.birds.visible = !!f; if (!f) return;
    const q = W.t - f.t0; this.u.uDir.value.copy(f.dir); this.u.uAt.value.set(f.x + f.dir.x * q * 9.2, f.y + f.dir.y * q * 9.2 + Math.sin(q * 0.35) * 1.2, f.z + f.dir.z * q * 9.2, smooth(f.t0, f.t0 + 1.5, W.t) * (1 - smooth(f.t1 - 1.5, f.t1, W.t)));
  }

  /** Nothing in the air (after a jump in time). */
  clear() { (this.p.array as Float32Array).fill(-1e6); this.p.clearUpdateRanges(); this.p.needsUpdate = true; this.wasOn = false; this.due = []; this.wrote = 0; }
  draw(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) { r.setRenderTarget(target); r.render(this.scene, this.cam); }
}
