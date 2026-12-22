// From light to picture: temporal anti-aliasing (which also turns the grain of the soft shadows, mist and
// reflections into smooth gradients), bloom, exposure like an eye's, film-like colour.
import * as THREE from 'three';
import { COMMON } from './chunks';
import { Pass, PingPong, type U, makeRT } from './core';
import { VIEW } from './view';

/** How much the eye opens for a scene this bright. It never quite gets used to the dark: night stays darker than day. */
export const EXPOSE = /* glsl */ `
float expose(float Lm) { Lm = max(Lm, 1e-5); return .275 / Lm * pow(min(Lm / .5, 1.25), .22); }
`;

const TAA = /* glsl */ `${COMMON}${VIEW}
uniform sampler2D uCol, uHist, uVel, uDepth; uniform mat4 uPrevVP; uniform float uKeep; uniform vec2 uOut; // output size
in vec2 vUv; out vec4 o;
float X;
vec3 enc(vec3 c) { c = c / (1. + max3(c) * X); return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 dec(vec3 y) { vec3 c = vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); return max(c, 0.) / max(1e-4, 1. - max3(max(c, 0.)) * X); }
vec3 hist(vec2 uv) { // sharp (Catmull-Rom) look-up in five taps
  vec2 p = uv * uOut, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, t0 = (c - 1.) / uOut, t3 = (c + 2.) / uOut, t12 = (c + w2 / w12) / uOut;
  vec4 s = vec4(0.); 
  s += vec4(textureLod(uHist, vec2(t12.x, t0.y), 0.).rgb, 1.) * (w12.x * w0.y); s += vec4(textureLod(uHist, vec2(t0.x, t12.y), 0.).rgb, 1.) * (w0.x * w12.y); s += vec4(textureLod(uHist, t12, 0.).rgb, 1.) * (w12.x * w12.y); s += vec4(textureLod(uHist, vec2(t3.x, t12.y), 0.).rgb, 1.) * (w3.x * w12.y); s += vec4(textureLod(uHist, vec2(t12.x, t3.y), 0.).rgb, 1.) * (w12.x * w3.y);
  return max(s.rgb / s.a, 0.);
}
void main() {
  X = .5 / max(texelFetch(uMeter, ivec2(0), 0).r, 1e-5);
  vec2 rp = vUv * uRes.xy; ivec2 c = ivec2(rp), hi = ivec2(uRes.xy) - 1; vec3 m1 = vec3(0.), m2 = vec3(0.), sum = vec3(0.), lo = vec3(9.), up = vec3(-9.); float ws = 0., zb = 1e9; ivec2 best = c; vec2 jit = uJit * uRes.xy;
  float re = 0.; // how much of this spot is something small and quick that has no past worth keeping
  #ifdef LITE
  const float NT = 5.; for (int i = 0; i < 5; i++) { int x = i == 1 ? -1 : i == 2 ? 1 : 0, y = i == 3 ? -1 : i == 4 ? 1 : 0;
  #else
  const float NT = 9.; for (int i = 0; i < 9; i++) { int x = i % 3 - 1, y = i / 3 - 1;
  #endif
    ivec2 q = clamp(c + ivec2(x, y), ivec2(0), hi); vec4 tx = texelFetch(uCol, q, 0); vec3 s = enc(tx.rgb); vec2 of = vec2(q) + .5 - jit - rp; float w = exp(-dot(of, of) * uSharp); sum += s * w; ws += w; re += (1. - tx.a) * w; m1 += s; m2 += s * s; lo = min(lo, s); up = max(up, s);
    float d = texelFetch(uDepth, q, 0).r; if (d < zb) { zb = d; best = q; }
  }
  vec3 cur = sum / max(ws, 1e-4);
  // where was this spot a frame ago?
  vec2 v; float z = zb < 1. ? linZ(zb) : 1e6; vec3 ray = viewRay(vUv + uJit), P; float zw = ray.y < 0. ? -uCam.y / ray.y : 1e6;
  if (zb < 1. && z < zw * 1.002) v = texelFetch(uVel, best, 0).xy; else { P = zw < 1e5 ? uCam + ray * zw : uCam + ray * 5e4; vec4 a = uPrevVP * vec4(P, 1.); v = vUv - (a.xy / a.w * .5 + .5); }
  vec2 pv = vUv - v; float keep = uKeep; if (pv.x < 0. || pv.y < 0. || pv.x > 1. || pv.y > 1.) keep = 0.;
  vec3 mean = m1 / NT, sd = sqrt(max(vec3(0.), m2 / NT - mean * mean)); float g = mix(1.35, .85, sat(length(v * uOut) * .12)); vec3 a = max(lo, mean - sd * g), b = min(up, mean + sd * g);
  vec3 h = enc(hist(pv)), ce = (a + b) * .5, ex = (b - a) * .5 + 1e-4, dl = h - ce, q3 = abs(dl / ex); float k = max(q3.x, max(q3.y, q3.z)); if (k > 1.) h = ce + dl / k;
  keep *= (1. - .25 * sat(length(v * uOut) * .04)) * (1. - .93 * sat(1.5 * re / max(ws, 1e-4))); float cw = ws / (ws + .6) ; float al = (1. - keep) * mix(.55, 1.25, cw); 
  o = vec4(dec(mix(h, cur, sat(al))), 1.); if (any(isnan(o)) || any(isinf(o))) o = vec4(0., 0., 0., 1.);
}`.replace('uniform vec2 uOut;', 'uniform vec2 uOut; uniform float uSharp; uniform sampler2D uMeter;');

/** Out-of-focus blur, gathered in a spiral. Things in front may spread over what is behind them, not the other way round. */
const FOCUS = /* glsl */ `
uniform vec4 uLens; // focus distance, blur at infinity (px), most blur (px), spacing
float front(vec2 uv) { uv += uJit; float d = textureLod(uDepth, uv, 0.).r; vec3 ray = viewRay(uv); float z = d < 1. ? linZ(d) : 1e4; return ray.y < 0. ? min(z, -uCam.y / ray.y) : z; }
float coc(float z) { return min(uLens.z, uLens.y * abs(1. - uLens.x / z)); }
`;
const LENS = /* glsl */ `${COMMON}${VIEW}
uniform sampler2D uT, uDepth; uniform vec2 uOut; uniform float uFrame;
in vec2 vUv; out vec4 o;
${FOCUS}void main() {
  float z0 = front(vUv), c0 = coc(z0), n = 1., a = ign(gl_FragCoord.xy, mod(uFrame, 64.)) * TAU, r = uLens.w; vec3 col = textureLod(uT, vUv, 0.).rgb;
  for (int i = 0; i < TAPS; i++) { if (r > uLens.z) break; a += 2.39996323; vec2 uv = vUv + vec2(cos(a), sin(a)) * r / uOut; float z = front(uv), c = coc(z); if (z > z0) c = min(c, c0 * 2.); col += mix(col / n, min(textureLod(uT, uv, 0.).rgb, vec3(400.)), smoothstep(r - .6, r + .6, c)); n += 1.; r += uLens.w / r; }
  o = vec4(col / n, 1.);
}`;

/** The same for small machines: gathered at half size with fewer looks, then smoothed. The picture itself stays sharp
    where it is in focus; a = how much of the blur belongs here. */
const HALF = /* glsl */ `${COMMON}${VIEW}
uniform sampler2D uT, uDepth; in vec2 vUv; out vec4 o;
${FOCUS}
void main() { o = vec4(min(textureLod(uT, vUv, 0.).rgb, vec3(400.)), front(vUv)); }`;
const SOFT = /* glsl */ `${COMMON}${VIEW}
uniform sampler2D uT, uDepth; uniform vec2 uOut;
in vec2 vUv; out vec4 o;
${FOCUS}
void main() {
  vec4 t = textureLod(uT, vUv, 0.); float z0 = t.a, c0 = coc(z0), n = 1., fg = 0., a = ign(gl_FragCoord.xy, 0.) * TAU, r = uLens.w; vec3 col = t.rgb;
  for (int i = 0; i < TAPS; i++) { if (r > uLens.z) break; a += 2.39996323; t = textureLod(uT, vUv + vec2(cos(a), sin(a)) * r / uOut, 0.); float c = coc(t.a), k; if (t.a > z0) c = min(c, c0 * 2.); k = smoothstep(r - 1., r + 1., c); if (t.a < z0 * .97) fg += k; col += mix(col / n, t.rgb, k); n += 1.; r += uLens.w / r; }
  o = vec4(col / n, max(sat(c0 * .5 - .25), sat(fg / n * 1.6)));
}`;
const FILL = /* glsl */ `${COMMON}
uniform sampler2D uT; in vec2 vUv; out vec4 o;
void main() { ivec2 c = ivec2(gl_FragCoord.xy), hi = textureSize(uT, 0) - 1; vec4 s = vec4(0.); float w = 0., al = 0.; for (int i = 0; i < 9; i++) { ivec2 q = ivec2(i % 3 - 1, i / 3 - 1); vec4 t = texelFetch(uT, clamp(c + q, ivec2(0), hi), 0); float k = q.x == 0 ? 1. : .75; k *= q.y == 0 ? 1. : .75; al += t.a * k; float b = k * (.03 + t.a); s += vec4(t.rgb * b, b); w += k; } o = vec4(s.rgb / s.a, al / w); }`;

const DOWN = /* glsl */ `${COMMON}
uniform sampler2D uT, uMeter; uniform float uFirst; in vec2 vUv; out vec4 o;
vec3 s(vec2 of) { vec3 c = textureLod(uT, vUv + of / vec2(textureSize(uT, 0)), 0.).rgb; return c; }
vec3 k(vec3 a, vec3 b, vec3 c, vec3 d) { if (uFirst > 0.) { vec4 w = 1. / (1. + .5 / max(texelFetch(uMeter, ivec2(0), 0).r, 1e-5) * vec4(max3(a), max3(b), max3(c), max3(d))); return (a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w); } return (a + b + c + d) * .25; }
void main() { vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), l = s(vec2(1, 1)), m = s(vec2(-1, -1)), n = s(vec2(1, -1)); o = vec4(k(j, l, m, n) * .5 + (k(a, b, d, e) + k(b, c, e, f) + k(d, e, g, h) + k(e, f, h, i)) * .125, 1.); }`;
const UP = /* glsl */ `
uniform sampler2D uT; uniform float uK; in vec2 vUv; out vec4 o;
void main() { vec2 e = 1. / vec2(textureSize(uT, 0)); vec3 s = textureLod(uT, vUv, 0.).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 a = vec2(i < 2 ? -1. : 1., (i & 1) == 0 ? -1. : 1.); s += textureLod(uT, vUv + a * e, 0.).rgb; s += 2. * textureLod(uT, vUv + (i < 2 ? vec2(a.y, 0.) : vec2(0., a.y)) * e, 0.).rgb; } o = vec4(s / 16. * uK, 1.); }`;

const METER = /* glsl */ `${COMMON}
uniform sampler2D uT, uPrev; uniform float uRate; uniform vec2 uLim; out vec4 o;
void main() { float s = 0., w = 0.; for (int y = 0; y < 12; y++) for (int x = 0; x < 16; x++) { vec2 uv = (vec2(x, y) + .5) / vec2(16., 12.); float l = luma(textureLod(uT, uv, 0.).rgb), k = exp(-dot(uv - .5, uv - .5) * 3.); s += log2(max(l, 1e-5)) * k; w += k; } float a = clamp(exp2(s / w), uLim.x, uLim.y), p = texelFetch(uPrev, ivec2(0), 0).r; o = vec4(uRate >= 1. || p <= 0. ? a : exp2(mix(log2(p), log2(a), uRate)), 0., 0., 1.); }`;

const FINAL = /* glsl */ `${COMMON}${EXPOSE}
#ifdef SOFT
${VIEW}
uniform sampler2D uSoft, uDepth; ${FOCUS}
#endif
uniform sampler2D uT, uBloom, uMeter; uniform vec4 uGrade; uniform vec2 uOut; uniform float uFrame, uBloomK, uFade, uKeyK, uSat, uSharpen, uMix; uniform vec3 uTint, uShade; uniform sampler2D uFrozen;
in vec2 vUv; out vec4 o;
vec3 agx(vec3 v) {
  v = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * v;
  v = (clamp(log2(max(v, 1e-10)), -12.47393, 4.026069) + 12.47393) / 16.5; vec3 x2 = v * v, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232;
}
void main() {
  vec3 c = textureLod(uT, vUv, 0.).rgb; vec2 e = 1. / uOut;
  { vec3 a = textureLod(uT, vUv + vec2(e.x, 0.), 0.).rgb, b = textureLod(uT, vUv - vec2(e.x, 0.), 0.).rgb, f = textureLod(uT, vUv + vec2(0., e.y), 0.).rgb, g = textureLod(uT, vUv - vec2(0., e.y), 0.).rgb; float lc = luma(c), l = (luma(a) + luma(b) + luma(f) + luma(g)) * .25, k = (lc - l) / max(lc, 1e-5); c *= 1. + uSharpen * clamp(k, -.22, .22); }
  #ifdef SOFT
  if (uLens.y > 0.) { vec4 b = textureLod(uSoft, vUv, 0.); c = mix(c, b.rgb, max(sat(coc(front(vUv)) * .8 - .5), smoothstep(.45, 1., b.a))); }
  #endif
  c = mix(c, textureLod(uBloom, vUv, 0.).rgb * .2146, uBloomK); // (the seven sizes of blur add up to 4.66)
  float ev = expose(texelFetch(uMeter, ivec2(0), 0).r) * uKeyK; vec2 q = vUv - .5; float vg = 1. - uGrade.x * smoothstep(.12, .78, dot(q, q) * 2.1); c *= ev * vg * uTint;
  c = agx(c); float l = luma(c); // the look: a little more contrast, warmth kept in the lights
  c = pow(max(c, 0.), vec3(uGrade.y)); l = luma(c); c = l + (c - l) * uSat; c += uShade * (1. - smoothstep(0., .45, l)) * .5;
  c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c;
  vec3 n = hash3(ivec3(ivec2(gl_FragCoord.xy), int(uFrame))); c += (n.x + n.y - 1.) * (1.2 / 255. + uGrade.z * (1. - abs(2. * sat(l) - 1.)) * .5 + uGrade.z * .25);
  c = sat(c); if (uMix > 0.) c = mix(c, textureLod(uFrozen, vUv, 0.).rgb, uMix);
  o = vec4(c * uFade, 1.);
}`;

export class Post {
  hist!: PingPong; private mips: THREE.WebGLRenderTarget[] = [];
  private meter = new PingPong(1, 1, { filter: THREE.NearestFilter });
  readonly met = { value: this.meter.a.texture as THREE.Texture };
  private pTaa: Pass; private pDown = new Pass(DOWN, { uT: { value: null }, uMeter: this.met, uFirst: { value: 0 } }, { name: 'bloom-down' });
  private pUp = new Pass(UP, { uT: { value: null }, uK: { value: 1 } }, { blend: 'add', name: 'bloom-up' });
  private pMeter = new Pass(METER, { uT: { value: null }, uPrev: { value: null }, uRate: { value: 1 }, uLim: { value: new THREE.Vector2(0.002, 6) } }, { name: 'meter' });
  readonly final: Pass; readonly u: U; private out = new THREE.Vector2(); private pLens?: Pass; private pHalf?: Pass; private pSoft?: Pass; private pFill?: Pass; private soft?: PingPong; private uLens = { value: new THREE.Vector4() }; private blurred?: THREE.WebGLRenderTarget; private frozen?: PingPong; private seen = false;
  /** Focus distance in metres and how wide the lens is open (0 = everything sharp). */
  readonly lens = { focus: 10, open: 0 };
  constructor(private r: THREE.WebGLRenderer, private o: { taps: number; lite: boolean; half: boolean }, view: U, col: THREE.IUniform, depth: THREE.IUniform, vel: THREE.IUniform, frame: THREE.IUniform) {
    this.pTaa = new Pass(TAA, { ...view, uCol: col, uHist: { value: null }, uVel: vel, uDepth: depth, uKeep: { value: 0.92 }, uOut: { value: this.out }, uMeter: this.met, uSharp: { value: 2.2 } }, { name: 'taa', defines: o.lite ? { LITE: 1 } : {} });
    const lens = { ...view, uT: { value: null }, uDepth: depth, uOut: { value: this.out }, uLens: this.uLens, uFrame: frame }, taps = { TAPS: Math.round(o.taps * 1.15) };
    if (o.half) { this.pHalf = new Pass(HALF, { ...lens }, { name: 'soft-half' }); this.pSoft = new Pass(SOFT, { ...lens, uT: { value: null } }, { name: 'soft', defines: taps }); this.pFill = new Pass(FILL, { uT: { value: null } }, { name: 'soft-fill' }); } else this.pLens = new Pass(LENS, lens, { name: 'lens', defines: taps });
    this.u = { uT: { value: null }, uBloom: { value: null }, uMeter: this.met, uGrade: { value: new THREE.Vector4(0.36, 1.30, 0.014, 0) }, uOut: { value: this.out }, uFrame: frame, uBloomK: { value: 0.075 }, uFade: { value: 1 }, uKeyK: { value: 1 }, uSat: { value: 1.28 }, uSharpen: { value: 0.35 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uShade: { value: new THREE.Vector3(0, 0, 0) }, uFrozen: { value: null }, uMix: { value: 0 }, ...(o.half ? { ...view, uDepth: depth, uSoft: { value: null }, uLens: this.uLens } : {}) };
    this.final = new Pass(FINAL, this.u, { name: 'final', defines: o.half ? { SOFT: 1 } : {} });
  }
  resize(w: number, h: number) {
    this.out.set(w, h);
    if (this.hist) this.hist.setSize(w, h); else this.hist = new PingPong(w, h);
    this.blurred?.setSize(w, h); this.soft?.setSize(w >> 1, h >> 1); this.frozen?.setSize(w, h); this.seen = false; this.u.uMix.value = 0;
    this.mips.forEach((m) => m.dispose()); this.mips = [];
    for (let i = 0, a = w / 2, b = h / 2; i < 7 && Math.min(a, b) > 6; i++, a /= 2, b /= 2) this.mips.push(makeRT(a, b));
  }
  /** Returns nothing: draws to the screen (or `target`). */
  render(cut: boolean, rate: number, target: THREE.WebGLRenderTarget | null, sharp: number) {
    const r = this.r, t = this.pTaa.mat.uniforms;
    t.uHist.value = this.hist.read.texture; t.uKeep.value = cut ? 0 : 0.925; t.uSharp.value = sharp;
    this.pTaa.render(r, this.hist.write); this.hist.swap();
    let src = this.hist.read.texture; const d = this.pDown.mat.uniforms;
    const most = this.out.y * 0.0125, on = this.lens.open > 0.02; this.uLens.value.set(this.lens.focus, on ? this.out.y * 0.021 * this.lens.open : 0, most, (most * most) / (2 * this.o.taps));
    if (on && this.pLens) { this.blurred ??= makeRT(this.out.x, this.out.y); this.pLens.mat.uniforms.uT.value = src; this.pLens.render(r, this.blurred); src = this.blurred.texture; }
    if (on && this.pHalf && this.pSoft && this.pFill) { const s = (this.soft ??= new PingPong(this.out.x >> 1, this.out.y >> 1)); this.pHalf.mat.uniforms.uT.value = src; this.pHalf.render(r, s.b); this.pSoft.mat.uniforms.uT.value = s.b.texture; this.pSoft.render(r, s.a); this.pFill.mat.uniforms.uT.value = s.a.texture; this.pFill.render(r, s.b); this.u.uSoft.value = s.b.texture; }
    this.u.uT.value = src;
    this.mips.forEach((m, i) => { d.uT.value = src; d.uFirst.value = i === 0 ? 1 : 0; this.pDown.render(r, m); src = m.texture; });
    const q = this.pMeter.mat.uniforms; q.uT.value = this.mips[Math.min(4, this.mips.length - 1)].texture; q.uPrev.value = this.meter.read.texture; q.uRate.value = cut ? 1 : rate; this.pMeter.render(r, this.meter.write); this.meter.swap(); this.met.value = this.meter.read.texture;
    const u = this.pUp.mat.uniforms;
    for (let i = this.mips.length - 1; i > 0; i--) { u.uT.value = this.mips[i].texture; u.uK.value = 0.86; this.pUp.render(r, this.mips[i - 1]); }
    this.u.uBloom.value = this.mips[0].texture;
    this.final.render(r, target); this.seen = true;
  }
  /** Keep the picture as it is now, to dissolve from it into the next shot. */
  freeze() {
    if (!this.seen) return false;
    this.frozen ??= new PingPong(this.out.x, this.out.y, { type: THREE.UnsignedByteType });
    this.final.render(this.r, this.frozen.write); this.frozen.swap(); this.u.uFrozen.value = this.frozen.read.texture; this.u.uMix.value = 1;
    return true;
  }
  /** Dev: the brightness the eye is set to. */
  read() { const b = new Uint16Array(4); this.r.readRenderTargetPixels(this.meter.read, 0, 0, 1, 1, b); return THREE.DataUtils.fromHalfFloat(b[0]); }
}
