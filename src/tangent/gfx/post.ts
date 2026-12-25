// From light to picture: temporal anti-aliasing, a lens with a shallow focus, bloom, film-like colour and grain.
import * as THREE from 'three';
import { COMMON } from '../../labyrinth/gfx/chunks';
import { Pass, PingPong, type U, makeRT } from '../../labyrinth/gfx/core';

const TAA = /* glsl */ `${COMMON}
uniform highp sampler2D uCol, uAux, uHist; uniform vec4 uRes, uLens; uniform vec2 uOut, uJit; uniform float uKeep, uSharp;
in vec2 vUv; out vec4 o;
vec3 enc(vec3 c) { c = c / (1. + max3(c)); return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 dec(vec3 y) { vec3 c = max(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0.); return c / max(1e-3, 1. - max3(c)); }
/** Is it out of focus? Kept with the colour, so that the line between sharp and soft is as smooth as every other edge. */
float soft(float z) { return uLens.y > 0. ? smoothstep(.5, 2.2, min(abs(uLens.y * (1. - uLens.x / z)), uLens.z)) : 0.; }
vec3 past(vec2 uv) { // sharp (Catmull-Rom) look-up in five taps
  vec2 p = uv * uOut, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, t0 = (c - 1.) / uOut, t3 = (c + 2.) / uOut, t12 = (c + w2 / w12) / uOut;
  vec4 s = vec4(textureLod(uHist, vec2(t12.x, t0.y), 0.).rgb, 1.) * (w12.x * w0.y) + vec4(textureLod(uHist, vec2(t0.x, t12.y), 0.).rgb, 1.) * (w0.x * w12.y) + vec4(textureLod(uHist, t12, 0.).rgb, 1.) * (w12.x * w12.y) + vec4(textureLod(uHist, vec2(t3.x, t12.y), 0.).rgb, 1.) * (w3.x * w12.y) + vec4(textureLod(uHist, vec2(t12.x, t3.y), 0.).rgb, 1.) * (w12.x * w3.y);
  return max(s.rgb / s.a, 0.);
}
void main() {
  vec2 rp = vUv * uRes.xy, jit = uJit * uRes.xy; ivec2 c = ivec2(rp), hi = ivec2(uRes.xy) - 1, best = c; vec3 m1 = vec3(0.), m2 = vec3(0.), sum = vec3(0.), lo = vec3(9.), up = vec3(-9.); float ws = 0., zb = 1e9, fs = 0., fa = 1., fb = 0.;
  for (int i = 0; i < 9; i++) { ivec2 q = clamp(c + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), hi); vec3 s = enc(texelFetch(uCol, q, 0).rgb); vec2 of = vec2(q) + .5 - jit - rp; float w = exp(-dot(of, of) * uSharp), d = texelFetch(uAux, q, 0).z, f = soft(d); sum += s * w; ws += w; fs += f * w; fa = min(fa, f); fb = max(fb, f); m1 += s; m2 += s * s; lo = min(lo, s); up = max(up, s); if (d < zb) { zb = d; best = q; } }
  vec3 cur = sum / max(ws, 1e-4), mean = m1 / 9., sd = sqrt(max(vec3(0.), m2 / 9. - mean * mean)); vec2 v = texelFetch(uAux, best, 0).xy, pv = vUv - v; float keep = uKeep, sp = length(v * uOut); if (min(pv.x, pv.y) < 0. || max(pv.x, pv.y) > 1.) keep = 0.;
  float g = mix(1.5, .9, sat(sp * .1)); vec3 a = max(lo, mean - sd * g), b = min(up, mean + sd * g), h = enc(past(pv)), ce = (a + b) * .5, ex = (b - a) * .5 + 1e-4, dl = h - ce, q3 = abs(dl / ex); float k = max(q3.x, max(q3.y, q3.z)); if (k > 1.) h = ce + dl / k;
  float cw = ws / (ws + .6), now = sat((1. - keep * (1. - .25 * sat(sp * .04))) * mix(.55, 1.25, cw)); o = vec4(dec(mix(h, cur, now)), mix(clamp(textureLod(uHist, pv, 0.).a, fa, fb), fs / max(ws, 1e-4), now)); if (any(isnan(o)) || any(isinf(o))) o = vec4(0.);
}`;

/** Out-of-focus blur, worked out at half size: first every spot with how far out of focus it is (minus = in front), then a gather
    in a spiral. Things in front may spread over what is behind them, not the other way round. */
const FOCUS = /* glsl */ `uniform highp sampler2D uAux; uniform vec2 uJit, uOut; uniform vec4 uLens; // focus distance, blur far away (px), most blur (px), spacing
float off(vec2 uv) { return clamp(uLens.y * (1. - uLens.x / textureLod(uAux, uv + uJit, 0.).z), -uLens.z, uLens.z); }
`;
const HALF = /* glsl */ `${COMMON}${FOCUS}
uniform sampler2D uT; in vec2 vUv; out vec4 o;
void main() { vec3 s = vec3(0.); float w = 0., d = 99.; for (int i = 0; i < 4; i++) { vec2 uv = vUv + (vec2(i & 1, i >> 1) - .5) / uOut; vec3 c = min(textureLod(uT, uv, 0.).rgb, vec3(60.)); float k = 1. / (1. + max3(c)); s += c * k; w += k; d = min(d, off(uv)); } o = vec4(s / w, d); }`;
const LENS = /* glsl */ `${COMMON}
uniform vec2 uOut; uniform vec4 uLens; uniform sampler2D uT; uniform float uFrame; in vec2 vUv; out vec4 o;
void main() {
  vec4 m = textureLod(uT, vUv, 0.); float c0 = abs(m.a), n = 1., fg = 0., a = ign(gl_FragCoord.xy, mod(uFrame, 64.)) * TAU, r = uLens.w; vec3 col = m.rgb;
  for (int i = 0; i < BLUR; i++) { if (r > uLens.z) break; a += 2.39996323; vec4 t = textureLod(uT, vUv + vec2(cos(a), sin(a)) * r / uOut, 0.); float c = abs(t.a), k; if (t.a > m.a) c = min(c, c0 * 2.); k = smoothstep(r - 1., r + 1., c); if (t.a < m.a - .4) fg += k; col += mix(col / n, t.rgb, k); n += 1.; r += uLens.w / r; }
  o = vec4(col / n, sat(fg / n * 3.));
}`;
/** The spiral is turned by a pattern that evens out over three by three pixels. */
const FILL = /* glsl */ `
uniform sampler2D uT; in vec2 vUv; out vec4 o;
void main() { ivec2 c = ivec2(gl_FragCoord.xy), hi = textureSize(uT, 0) - 1; vec4 s = vec4(0.); for (int i = 0; i < 9; i++) s += texelFetch(uT, clamp(c + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), hi), 0); o = s / 9.; }`;
const DOWN = /* glsl */ `${COMMON}
uniform sampler2D uT; uniform float uFirst; in vec2 vUv; out vec4 o;
vec3 s(vec2 of) { return textureLod(uT, vUv + of / vec2(textureSize(uT, 0)), 0.).rgb; }
vec3 k(vec3 a, vec3 b, vec3 c, vec3 d) { if (uFirst > 0.) { vec4 w = 1. / (1. + vec4(max3(a), max3(b), max3(c), max3(d))); return (a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w); } return (a + b + c + d) * .25; }
void main() { vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), l = s(vec2(1, 1)), m = s(vec2(-1, -1)), n = s(vec2(1, -1)); o = vec4(k(j, l, m, n) * .5 + (k(a, b, d, e) + k(b, c, e, f) + k(d, e, g, h) + k(e, f, h, i)) * .125, 1.); }`;
const UP = /* glsl */ `
uniform sampler2D uT; in vec2 vUv; out vec4 o;
void main() { vec2 e = 1. / vec2(textureSize(uT, 0)); vec3 s = textureLod(uT, vUv, 0.).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 a = vec2(i < 2 ? -1. : 1., (i & 1) == 0 ? -1. : 1.); s += textureLod(uT, vUv + a * e, 0.).rgb; s += 2. * textureLod(uT, vUv + (i < 2 ? vec2(a.y, 0.) : vec2(0., a.y)) * e, 0.).rgb; } o = vec4(s / 16. * .86, 1.); }`;
const FINAL = /* glsl */ `${COMMON}uniform vec2 uOut; uniform vec4 uLens;
uniform sampler2D uT, uBlur, uBloom, uFrozen; uniform float uFrame, uExp, uBloomK, uSat, uCon, uGrain, uVig, uSharpen, uMix;
in vec2 vUv; out vec4 o;
vec3 agx(vec3 v) {
  v = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * v;
  v = (clamp(log2(max(v, 1e-10)), -12.47393, 4.026069) + 12.47393) / 16.5; vec3 x2 = v * v, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232;
}
void main() {
  vec4 T = textureLod(uT, vUv, 0.); vec3 c = T.rgb; vec2 e = 1. / uOut;
  { float lc = luma(c), l = (luma(textureLod(uT, vUv + vec2(e.x, 0.), 0.).rgb) + luma(textureLod(uT, vUv - vec2(e.x, 0.), 0.).rgb) + luma(textureLod(uT, vUv + vec2(0., e.y), 0.).rgb) + luma(textureLod(uT, vUv - vec2(0., e.y), 0.).rgb)) * .25; c *= 1. + uSharpen * clamp((lc - l) / max(lc, 1e-5), -.22, .22); }
  if (uLens.y > 0.) { vec4 b = textureLod(uBlur, vUv, 0.); c = mix(c, b.rgb, max(T.a, b.a)); }
  c = mix(c, textureLod(uBloom, vUv, 0.).rgb * .2146, uBloomK); vec2 q = vUv - .5; c *= uExp * (1. - uVig * smoothstep(.1, .8, dot(q, q) * 2.1));
  c = pow(max(agx(c), 0.), vec3(uCon)); float l = luma(c); c = l + (c - l) * uSat;
  c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c;
  vec3 n = hash3(ivec3(ivec2(gl_FragCoord.xy), int(uFrame))); c += (n.x + n.y - 1.) * (1.2 / 255. + uGrain * (1.2 - abs(2. * sat(l) - 1.)));
  c = sat(c); if (uMix > 0.) c = mix(c, textureLod(uFrozen, vUv, 0.).rgb, uMix); o = vec4(c, 1.);
}`;

export class Post {
  private hist?: PingPong; private mips: THREE.WebGLRenderTarget[] = []; private halves: THREE.WebGLRenderTarget[] = []; private frozen?: PingPong; private seen = false;
  private out = new THREE.Vector2(); private uLens = { value: new THREE.Vector4() }; private taa: Pass; private half: Pass; private lensP: Pass; private fill = new Pass(FILL, { uT: { value: null } }, { name: 'lens-fill' }); private down = new Pass(DOWN, { uT: { value: null }, uFirst: { value: 0 } }, { name: 'bloom-down' }); private up = new Pass(UP, { uT: { value: null } }, { blend: 'add', name: 'bloom-up' }); private final: Pass;
  readonly u: U; /** Focus distance and how wide the lens is open (0 = everything sharp). */ readonly lens = { focus: 4, open: 0.55 };
  constructor(private r: THREE.WebGLRenderer, private taps: number, col: THREE.IUniform, aux: THREE.IUniform, res: THREE.IUniform, jit: THREE.IUniform, frame: THREE.IUniform) {
    const out = { value: this.out }; this.taa = new Pass(TAA, { uCol: col, uAux: aux, uRes: res, uJit: jit, uOut: out, uHist: { value: null }, uLens: this.uLens, uKeep: { value: 0.92 }, uSharp: { value: 2.2 } }, { name: 'taa' });
    this.half = new Pass(HALF, { uAux: aux, uJit: jit, uOut: out, uLens: this.uLens, uT: { value: null } }, { name: 'half' }); this.lensP = new Pass(LENS, { uOut: out, uLens: this.uLens, uFrame: frame, uT: { value: null } }, { name: 'lens', defines: { BLUR: Math.round(taps * 1.15) } });
    this.u = { uLens: this.uLens, uBlur: { value: null }, uT: { value: null }, uBloom: { value: null }, uFrozen: { value: null }, uOut: out, uFrame: frame, uExp: { value: 0.62 }, uBloomK: { value: 0.07 }, uSat: { value: 1.22 }, uCon: { value: 1.18 }, uGrain: { value: 0.012 }, uVig: { value: 0.3 }, uSharpen: { value: 0.7 }, uMix: { value: 0 } };
    this.final = new Pass(FINAL, this.u, { name: 'final' });
  }
  resize(w: number, h: number) {
    this.out.set(w, h); if (this.hist) this.hist.setSize(w, h); else this.hist = new PingPong(w, h); this.frozen?.setSize(w, h); this.seen = false; this.u.uMix.value = 0;
    const a2 = Math.ceil(w / 2), b2 = Math.ceil(h / 2); if (this.halves.length) for (const x of this.halves) x.setSize(a2, b2); else this.halves = [makeRT(a2, b2, { filter: THREE.NearestFilter }), makeRT(a2, b2), makeRT(a2, b2)];
    this.mips.forEach((m) => m.dispose()); this.mips = []; for (let i = 0, a = w / 4, b = h / 4; i < 7 && Math.min(a, b) > 6; i++, a /= 2, b /= 2) this.mips.push(makeRT(a, b));
  }
  render(cut: boolean, target: THREE.WebGLRenderTarget | null, sharp: number, keep = 0.925) {
    const most = this.out.y * 0.017, on = this.lens.open > 0.02; this.uLens.value.set(this.lens.focus, on ? this.out.y * 0.03 * this.lens.open : 0, most, (most * most) / (2 * this.taps));
    const r = this.r, t = this.taa.mat.uniforms, h = this.hist!; t.uHist.value = h.read.texture; t.uKeep.value = cut ? 0 : keep; t.uSharp.value = sharp; this.taa.render(r, h.write); h.swap(); let src = h.read.texture;
    this.u.uT.value = src; const [x, y, z] = this.halves; this.half.mat.uniforms.uT.value = src; this.half.render(r, x); src = x.texture;
    if (on) { this.lensP.mat.uniforms.uT.value = src; this.lensP.render(r, y); this.fill.mat.uniforms.uT.value = y.texture; this.fill.render(r, z); src = this.u.uBlur.value = z.texture; }
    const d = this.down.mat.uniforms; this.mips.forEach((m, i) => { d.uT.value = src; d.uFirst.value = i === 0 ? 1 : 0; this.down.render(r, m); src = m.texture; });
    for (let i = this.mips.length - 1; i > 0; i--) { this.up.mat.uniforms.uT.value = this.mips[i].texture; this.up.render(r, this.mips[i - 1]); }
    this.u.uBloom.value = this.mips[0].texture; this.final.render(r, target); this.seen = true;
  }
  /** Keep the picture as it is now, to dissolve from it into what comes next. */
  freeze() { if (!this.seen) return false; this.frozen ??= new PingPong(this.out.x, this.out.y, { type: THREE.UnsignedByteType }); this.final.render(this.r, this.frozen.write); this.frozen.swap(); this.u.uFrozen.value = this.frozen.read.texture; this.u.uMix.value = 1; return true; }
}
