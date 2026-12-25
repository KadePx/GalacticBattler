// One frame: who is in front (as seen from the eye, and from the sun), how much light every ball gives off, then the picture.
import * as THREE from 'three';
import { COMMON } from '../../labyrinth/gfx/chunks';
import { HEAD, Pass, PingPong, type U, makeRT, noiseVolume, sendNoise } from '../../labyrinth/gfx/core';
import { VIEW, View } from '../../labyrinth/gfx/view';
import { type Fine, type Plan, made } from '../plan';
import type { Stage } from '../stage';
import { type Look, linear, pack } from './looks';
import { Post } from './post';
import { DATA, GEO, LIGHT, ROOM } from './scene';
import { SURFACE } from './surface';

export interface Tier { name: string; mp: number; taps: number; sun: number; blur: number; noise: number; bigs: number; deep: boolean; fine: Fine }
/** mp = most pixels drawn (millions) before the picture is stretched to the screen. */
export const TIERS: Record<string, Tier> = {
  ultra: { name: 'ultra', mp: 3.7, taps: 12, sun: 2048, blur: 48, noise: 64, bigs: 24, deep: true, fine: { flat: 420, deep: 45, skin: 100, near: 24 } },
  high: { name: 'high', mp: 2.1, taps: 9, sun: 2048, blur: 36, noise: 64, bigs: 24, deep: true, fine: { flat: 320, deep: 42, skin: 88, near: 24 } },
  medium: { name: 'medium', mp: 1.3, taps: 6, sun: 1024, blur: 26, noise: 64, bigs: 16, deep: true, fine: { flat: 220, deep: 34, skin: 70, near: 12 } },
  low: { name: 'low', mp: 0.8, taps: 4, sun: 1024, blur: 18, noise: 32, bigs: 12, deep: false, fine: { flat: 160, deep: 28, skin: 52, near: 8 } },
};

const BALLS = /* glsl */ `${HEAD}precision highp usampler2D;
in vec2 position; in uint aId; flat out uint vId; uniform highp sampler2D uBall; vec4 ball(int i) { return texelFetch(uBall, ivec2(i & 255, i >> 8), 0); }`;
const EYE_V = `${BALLS}
uniform mat4 uJitVP; uniform vec3 uCam; flat out vec4 vB;
void main() {
  vec4 b = ball(int(aId)); vId = aId; vec3 d = b.xyz - uCam; float l2 = dot(d, d), k = 1. - b.w * b.w / l2; vec3 z = normalize(d), x = normalize(cross(abs(z.y) < .99 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), z)), y = cross(z, x);
  gl_Position = uJitVP * vec4(uCam + d * k + (x * position.x + y * position.y) * b.w * sqrt(k), 1.); vB = vec4(d, l2 - b.w * b.w); gl_Position.z = (sqrt(vB.w) / 8. - 1.) * gl_Position.w;
}`;
const EYE_F = `${HEAD}precision highp usampler2D;${VIEW}
flat in uint vId; flat in vec4 vB; out uint o; void main() { vec3 D = viewRay(gl_FragCoord.xy * uRes.zw); float b = dot(vB.xyz, D); if (b * b < dot(D, D) * vB.w) discard; o = vId; }`;
const SUN_V = `${BALLS}
uniform vec3 uSunA, uSunB, uSunC, uSun; uniform float uSunR; out vec2 vP;
void main() { vec4 b = ball(int(aId)); vId = aId; vP = position; vec3 q = b.xyz - uSunC; gl_Position = vec4((vec2(dot(q, uSunA), dot(q, uSunB)) + position * b.w) / uSunR, -dot(q, uSun) / 9., 1.); }`;
const SUN_F = `${HEAD}precision highp usampler2D;
flat in uint vId; in vec2 vP; out uint o; void main() { if (dot(vP, vP) > 1.) discard; o = vId; }`;

const WORLD = COMMON + VIEW + DATA + GEO + LIGHT + SURFACE;
/** How much light each ball gives off, and to which side, so that its neighbours can be lit by it (and it by them, and so on). */
const GLOW = /* glsl */ `precision highp usampler2D;${WORLD}
uniform mat3 uSpin; uniform float uBlend; uniform int uCount; layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); int i = c.x + c.y * 256; oA = oB = vec4(0.); if (i >= uCount) return; vec4 b = ball(i); if (b.w <= 0.) return;
  int kind = int(texelFetch(uInfo, c, 0).x * 255. + .5); vec3 alb = uMat[kind * 3].rgb * .72 + uMat[kind * 3 + 1].rgb * .24, sum = vec3(0.), g = vec3(0.);
  for (int k = 0; k < 3; k++) { vec3 a = k == 0 ? uSpin[0] : k == 1 ? uSpin[1] : uSpin[2]; for (float s = -1.; s < 2.; s += 2.) { vec3 n = a * s, P = b.xyz + n * b.w, lean = vec3(0.); float sun = 1.; vec4 co = company(i, P, n, sun, lean); vec3 e = co.rgb / max(1., co.a) + around(P, normalize(n + lean * .7)) * (1. - min(co.a, 1.)); sum += e; g += n * luma(e * alb) * .5; } }
  float v = 0.; for (int k = 0; k < 3; k++) { vec3 a = k == 0 ? uSpin[0] : k == 1 ? uSpin[1] : uSpin[2], n = normalize(uSun + (a - uSun * dot(a, uSun)) * .75), P = b.xyz + n * b.w, lean; float sun = past(P) * beam(P); company(i, P, n, sun, lean); if (sun > .002) sun = min(sun, through(P, i, float(k) * 2.1)); v += sun; }
  vec3 S = uSunE * v / 3.; vec3 A = alb * (sum / 6. + S * .25); g += uSun * luma(alb * S) * .5; g /= max(luma(A), 1e-4);
  vec4 pa = texelFetch(uGlowA, c, 0), pb = texelFetch(uGlowB, c, 0); float k = pa.a > .5 ? uBlend : 1.; oA = vec4(mix(pa.rgb, A, k), 1.); oB = vec4(mix(pb.xyz, g, k), mix(pb.a, v / 3., k));
}`;
const PICTURE = /* glsl */ `precision highp usampler2D;${WORLD}
uniform highp usampler2D uIds; uniform highp sampler2D uPrev; uniform mat4 uVP, uPrevVP; layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oV;
void main() {
  int id = int(texelFetch(uIds, ivec2(gl_FragCoord.xy), 0).r); vec3 D = viewRay(gl_FragCoord.xy * uRes.zw); float dl = length(D); vec3 d = D / dl; Hit h = Hit(1e9, vec3(0.), 0); vec4 b;
  if (id != NONE) { b = ball(id); vec3 o = uCam - b.xyz; float B = dot(o, d); h.t = -B - sqrt(max(0., B * B - dot(o, o) + b.w * b.w)); }
  bowl(uCam, d, h); if (h.t > 1e8) room(uCam, d, h);
  vec3 P = uCam + d * h.t, Q = P, c; float px = uPxAng * h.t, phi = ign(gl_FragCoord.xy, mod(uFrame, 64.)) * TAU;
  if (h.m == 0) { vec4 a = texelFetch(uPrev, at(id), 0); if (a.w > 0.) Q = a.xyz + (P - b.xyz) * (a.w / b.w); c = shadeBall(id, b, P, d, px, phi); } else c = shadeFixed(h, P, d, px, phi); c += haze(uCam, d, h.t, fract(phi / TAU));
  vec4 a = uVP * vec4(P, 1.), e = uPrevVP * vec4(Q, 1.); oC = vec4(min(c, vec3(80.)), 1.); oV = vec4((a.xy / a.w - e.xy / e.w) * .5, h.t / dl, 1.); if (any(isnan(oC)) || any(isinf(oC))) oC = vec4(0., 0., 0., 1.);
}`;

const luma = (v: THREE.Vector3) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Renderer {
  readonly r: THREE.WebGLRenderer; readonly gl: WebGL2RenderingContext; readonly view = new View(false); readonly post: Post; readonly u: U;
  private quad = new THREE.InstancedBufferGeometry(); private ids!: THREE.InstancedBufferAttribute; private eyeS = new THREE.Scene(); private sunS = new THREE.Scene(); private eyeMat: THREE.RawShaderMaterial; private sunMat: THREE.RawShaderMaterial; private cam = new THREE.Camera();
  private idRT: THREE.WebGLRenderTarget; private sunRT: THREE.WebGLRenderTarget; private pic: THREE.WebGLRenderTarget; private glow?: PingPong; private pGlow: Pass; private pPic: Pass;
  private tex: THREE.DataTexture[] = []; private col = { value: null as THREE.Texture | null }; private aux = { value: null as THREE.Texture | null };
  private frame = { value: 0 }; private n = 0; private spin = new THREE.Matrix3(); w = 1; h = 1; private outW = 0; private outH = 0; look!: Look; cutNext = true;
  constructor(canvas: HTMLCanvasElement, readonly tier: Tier) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })); this.gl = r.getContext() as WebGL2RenderingContext;
    r.autoClear = false; r.info.autoReset = true; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.setPixelRatio(1); r.debug.checkShaderErrors = location.hostname === 'localhost'; // (elsewhere `warm` asks once, at the end)
    const noise = noiseVolume(tier.noise); sendNoise(r, noise); const v = () => ({ value: new THREE.Vector3() }), f = (x = 0) => ({ value: x });
    this.u = { ...this.view.u, uBall: { value: null }, uPrev: { value: null }, uGlowA: { value: null }, uGlowB: { value: null }, uInfo: { value: null }, uNear: { value: null }, uIds: { value: null }, uSunId: { value: null }, uNoise: { value: noise.all }, uNoiseV: { value: noise.v },
      uLamp: v(), uHaze: f(0.0042), uTime: f(), uTop: f(), uSun: v(), uSunE: v(), uSky: v(), uZenith: v(), uAmbUp: v(), uAmbDn: v(), uPatch: v(), uPatchL: v(), uBowlL: v(), uSoft: f(0.045), uSunA: v(), uSunB: v(), uSunC: v(), uSunR: f(1.1), uMat: { value: [] }, uWallC: v(), uFloorC: v(), uBowlC: v(), uBowlD: v(), uBowlF: v(), uColC: v(), uFrame: this.frame, uBig: { value: new Int32Array(24).fill(-1) }, uGlobe: { value: new THREE.Vector4() }, uSpin: { value: this.spin }, uBlend: f(0.1), uCount: { value: 0 } };
    const defs = { NEARS: tier.fine.near / 4, TAPS: tier.taps, BIGS: tier.bigs, ...(tier.deep ? { DEEP: 1 } : {}) };
    const q = this.quad; q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2)); q.setIndex([0, 1, 2, 2, 1, 3]);
    const mat = (name: string, vertexShader: string, fragmentShader: string) => new THREE.RawShaderMaterial({ name, glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: this.u, side: THREE.DoubleSide, blending: THREE.NoBlending, depthTest: true, depthWrite: true });
    this.eyeMat = mat('eye', EYE_V, EYE_F); this.sunMat = mat('sun', SUN_V, SUN_F); for (const [s, m] of [[this.eyeS, this.eyeMat], [this.sunS, this.sunMat]] as const) { const o = new THREE.Mesh(q, m); o.frustumCulled = false; s.add(o); s.matrixWorldAutoUpdate = false; }
    const uint = (w: number, h: number) => { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedShortType, format: THREE.RedIntegerFormat, internalFormat: 'R16UI', magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: true, stencilBuffer: false, generateMipmaps: false }); return t; };
    this.idRT = uint(4, 4); this.sunRT = uint(tier.sun, tier.sun); this.pic = makeRT(4, 4, { count: 2, filter: THREE.NearestFilter }); this.u.uIds.value = this.idRT.texture; this.u.uSunId.value = this.sunRT.texture; this.col.value = this.pic.textures[0]; this.aux.value = this.pic.textures[1];
    this.pGlow = new Pass(GLOW, this.u, { name: 'glow', defines: defs }); this.pPic = new Pass(PICTURE, this.u, { name: 'picture', defines: defs });
    this.post = new Post(r, tier.blur, this.col, this.aux, this.view.u.uRes, this.view.u.uJit, this.frame);
  }
  /** Build all the shaders before the first picture, side by side where the browser can. Throws if this device cannot. */
  async warm(on: (done: number) => void) {
    const all = [[this.eyeS, this.cam], [this.sunS, this.cam], ...[...Pass.made].map((p) => [p.scene, this.cam])] as [THREE.Scene, THREE.Camera][]; let n = 0; await Promise.all(all.map(([s, c]) => this.r.compileAsync(s, c).then(() => on(++n / all.length))));
    for (const p of this.r.info.programs ?? []) { const g = (p as unknown as { program: WebGLProgram }).program; if (!this.gl.getProgramParameter(g, this.gl.LINK_STATUS)) throw new Error(`shader "${p.name}": ${this.gl.getProgramInfoLog(g)}`); }
  }
  /** Dev: every shader as text. */
  sources() { return [this.eyeMat, this.sunMat, ...[...Pass.made].map((p) => p.mat)].map((m) => { const d = '#version 300 es\n' + Object.entries(m.defines ?? {}).map(([k, v]) => `#define ${k} ${v}\n`).join(''); return { n: m.name, v: d + m.vertexShader, f: d + m.fragmentShader }; }); }
  /** The balls of a round: what does not change while they move. */
  load(p: Plan) {
    const n = (this.n = p.n), rows = Math.ceil(n / 256), data = (a: Float32Array | Uint8Array | Uint16Array, w: number, h: number, f: THREE.PixelFormat, t: THREE.TextureDataType, i?: string) => { const x = new THREE.DataTexture(a as Float32Array<ArrayBuffer>, w, h, f, t); x.magFilter = x.minFilter = THREE.NearestFilter; x.generateMipmaps = false; x.unpackAlignment = 1; if (i) x.internalFormat = i as THREE.PixelFormatGPU; x.needsUpdate = true; return x; };
    for (const t of this.tex) t.dispose(); (this.u.uInfo.value as THREE.Texture | null)?.dispose(); (this.u.uNear.value as THREE.Texture | null)?.dispose();
    this.tex = [0, 1].map(() => data(new Float32Array(256 * rows * 4), 256, rows, THREE.RGBAFormat, THREE.FloatType, 'RGBA32F'));
    const info = new Uint8Array(256 * rows * 4); for (let i = 0; i < n; i++) { const s = p.seed[i] * 255.999; info[i * 4] = made(p, i); info[i * 4 + 1] = s; info[i * 4 + 2] = (s % 1) * 256; } this.u.uInfo.value = data(info, 256, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
    const k = p.nearN / 4, h = Math.ceil((n * k) / 1024), near = new Uint16Array(1024 * h * 4).fill(65535); near.set(p.near); this.u.uNear.value = data(near, 1024, h, THREE.RGBAIntegerFormat, THREE.UnsignedShortType, 'RGBA16UI');
    const o = { count: 2, filter: THREE.NearestFilter }, old = this.glow; this.glow = new PingPong(256, rows, o); for (const g of [this.glow.a, this.glow.b]) { this.r.setRenderTarget(g); this.r.setClearColor(0, 0); this.r.clear(true, false, false); }
    if (old) { this.copy(old, this.glow.a); old.dispose(); }
    if (this.ids?.count !== n) { this.ids = new THREE.InstancedBufferAttribute(new Uint16Array(n), 1); this.ids.gpuType = THREE.IntType; this.ids.setUsage(THREE.DynamicDrawUsage); this.quad.deleteAttribute('aId'); this.quad.setAttribute('aId', this.ids); } this.u.uCount.value = n;
  }
  private pCopy?: Pass; private copy(from: PingPong, to: THREE.WebGLRenderTarget) {
    this.pCopy ??= new Pass('uniform highp sampler2D uA, uB; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; void main() { ivec2 c = ivec2(gl_FragCoord.xy); bool y = c.y < textureSize(uA, 0).y; a = y ? texelFetch(uA, c, 0) : vec4(0.); b = y ? texelFetch(uB, c, 0) : vec4(0.); }', { uA: { value: null }, uB: { value: null } }, { name: 'copy' });
    this.pCopy.mat.uniforms.uA.value = from.read.textures[0]; this.pCopy.mat.uniforms.uB.value = from.read.textures[1]; this.pCopy.render(this.r, to);
  }
  /** Colours of a round, and the light that follows from them. */
  dress(l: Look) { this.look = l; this.u.uMat.value = pack(l); }
  /** Where the sun stands (degrees), and all that follows from it. dusk: 0 = day, 1 = the last light. */
  private dusk = 0; sun(elev: number, az: number, dusk: number) {
    this.dusk = dusk;
    const l = this.look, u = this.u, c = (k: string, h: string, m = 1) => (u[k].value as THREE.Vector3).copy(linear(h)).multiplyScalar(m), e = (elev * Math.PI) / 180, a = (az * Math.PI) / 180, s = (u.uSun.value as THREE.Vector3).set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
    (u.uSunA.value as THREE.Vector3).set(0, 1, 0).cross(s).normalize(); (u.uSunB.value as THREE.Vector3).copy(s).cross(u.uSunA.value as THREE.Vector3);
    const E = c('uSunE', l.sun, l.sunK), S = c('uSky', l.sky, l.skyK), Z = c('uZenith', l.sky, l.skyK * 0.42), L = c('uLamp', l.lamp, 1.1 + 2.6 * dusk); E.lerp(this.tmp.copy(linear(l.dusk)).multiplyScalar(l.sunK * 0.92), dusk * 0.8); S.multiplyScalar(1 - 0.3 * dusk); Z.multiplyScalar(1 - 0.45 * dusk); const W = c('uWallC', l.wall), F = c('uFloorC', l.floor), B = c('uBowlC', l.bowl); c('uBowlD', l.bowl2); c('uBowlF', l.fleck); c('uColC', l.column);
    const patch = F.clone().multiply(E).multiplyScalar(s.y); (u.uPatch.value as THREE.Vector3).set((s.x * ROOM.floor) / s.y, ROOM.floor, (s.z * ROOM.floor) / s.y); (u.uPatchL.value as THREE.Vector3).copy(patch).multiplyScalar(0.62);
    // what bounces around the room for good: some of the patch, some of the sky, tinted by the walls
    const amb = patch.clone().multiplyScalar(0.10).add(S.clone().multiplyScalar(0.05)).add(Z.clone().multiplyScalar(0.08)).add(L.clone().multiplyScalar(0.012)), grey = new THREE.Vector3(1, 1, 1), tint = W.clone().multiplyScalar(0.75).addScalar(0.25); amb.multiplyScalar(l.ambK / (1 - 0.75 * luma(W))); (u.uAmbUp.value as THREE.Vector3).copy(amb).multiply(tint.clone().lerp(grey, 0.35)).multiplyScalar(1.5); (u.uAmbDn.value as THREE.Vector3).copy(amb).multiply(tint).multiplyScalar(0.9);
    const open = (u.uAmbUp.value as THREE.Vector3).clone().add(S.clone().multiplyScalar(0.07)); this.bowlFull = B.clone().multiply(E.clone().multiplyScalar(0.5 * s.y).add(open.clone().multiplyScalar(0.5))).divide(grey.clone().sub(B.clone().multiplyScalar(0.5))); this.bowlEmpty = this.bowlFull.clone(); this.bowlFull.copy(B).multiply(open).multiplyScalar(0.35);
  }
  private tmp = new THREE.Vector3(); private bowlEmpty = new THREE.Vector3(); private bowlFull = new THREE.Vector3();
  resize(cssW: number, cssH: number, dpr: number, scale: number) {
    // drawn at the size the budget allows, rebuilt at the size of the screen
    const full = Math.min(dpr, 2.5), k = Math.min(1, Math.sqrt((this.tier.mp * 1.6e6) / (cssW * cssH * full * full))), W = Math.max(16, Math.round(cssW * full * k)), H = Math.max(16, Math.round(cssH * full * k)), s = Math.min(1, Math.sqrt((this.tier.mp * 1e6) / (W * H))) * scale;
    const w = (this.w = Math.max(16, Math.round((W * s) / 2) * 2)), h = (this.h = Math.max(16, Math.round((H * s) / 2) * 2)); this.idRT.setSize(w, h); this.pic.setSize(w, h); if (W !== this.outW || H !== this.outH) { this.outW = W; this.outH = H; this.r.setSize(W, H, false); this.post.resize(W, H); } this.cutNext = true;
  }
  render(o: { cam: THREE.PerspectiveCamera; stage: Stage; cut: boolean; jump?: boolean }) {
    const { r, gl, u } = this, s = o.stage, f = ++this.frame.value, cut = o.cut || this.cutNext; this.cutNext = false;
    const i = (f % 32) + 1; this.view.set(o.cam, this.w, this.h, halton(i, 2) - 0.5, halton(i, 3) - 0.5, cut); const c = this.view.pos; s.sort(c.x, c.y, c.z);
    // hand over the balls: this frame's go in the texture that held the last but one
    this.tex.reverse(); const t = this.tex[0]; (t.image.data as Float32Array).set(s.pos); t.needsUpdate = true; u.uBall.value = t; u.uPrev.value = this.tex[1];
    (this.ids.array as Uint16Array).set(s.list.subarray(0, s.count)); this.ids.clearUpdateRanges(); this.ids.addUpdateRange(0, s.count); this.ids.needsUpdate = true; this.quad.instanceCount = s.count;
    u.uTop.value = s.top; u.uTime.value = s.t; u.uHaze.value = 0.0038 * (1 - 0.4 * this.dusk); (u.uSunC.value as THREE.Vector3).set(0, s.y, 0); u.uSunR.value = 1.12; (u.uBig.value as Int32Array).set(s.big); (u.uGlobe.value as THREE.Vector4).set(0, s.y, 0, s.y > 0.3 ? 1 : s.fill * 0.8); (u.uBowlL.value as THREE.Vector3).copy(this.bowlEmpty).multiplyScalar(1 - s.top).lerp(this.bowlFull, Math.max(s.fill, s.shade));
    const draw = (rt: THREE.WebGLRenderTarget, scene: THREE.Scene) => { r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); gl.clearBufferuiv(gl.COLOR, 0, [65535, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]); if (s.count) r.render(scene, this.cam); };
    draw(this.idRT, this.eyeS); draw(this.sunRT, this.sunS);
    { const a = f * 2.39996, b = Math.acos(1 - 2 * ((f * 0.618034) % 1)), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, b, a * 1.7)); this.spin.setFromMatrix4(m); }
    const g = this.glow!, rounds = o.jump ? 10 : 1; for (let k = 0; k < rounds; k++) { u.uBlend.value = o.jump ? 1 / (k + 1.5) : 0.1; u.uGlowA.value = g.read.textures[0]; u.uGlowB.value = g.read.textures[1]; this.pGlow.render(r, g.write); g.swap(); } u.uGlowA.value = g.read.textures[0]; u.uGlowB.value = g.read.textures[1];
    this.pPic.render(r, this.pic); this.post.render(cut, null, 2.2);
  }
}
