// Lighting, once per pixel, from the G-buffer: sun or moon with soft contact-hardening shadows, the little
// sun with moving wall shadows, bounced light from the probes, reflections in wet stone and bronze, and the
// dancing patterns the water throws on the walls.
import * as THREE from 'three';
import { COMMON, DOME } from './chunks';
import { Pass, type U, makeRT } from './core';
import { HMAP, ORB, PROBES, RIP_TILE, SHADOW1 } from './field';
import { VIEW } from './view';

export const SIG = 'const vec3 SIG = vec3(.46, .150, .096);'; // how fast water swallows light, per metre

const AO = /* glsl */ `${COMMON}${VIEW}
uniform sampler2D uDepth, uG1; uniform float uFrame; out vec4 o;
vec3 at(ivec2 p) { p = clamp(p, ivec2(0), ivec2(uRes.xy) - 1); return viewRay((vec2(p) + .5) * uRes.zw) * min(linZ(texelFetch(uDepth, p, 0).r), 500.); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2; float d = texelFetch(uDepth, p, 0).r; if (d >= 1.) { o = vec4(1., 900., 0., 0.); return; }
  vec3 P = at(p), V = -normalize(P), N = normalize(texelFetch(uG1, p, 0).xyz * 2. - 1.); float z = linZ(d);
  const float RAD = 1.05; float pr = min(RAD / (z * uPxAng), uRes.y * .22); if (pr < 3.) { o = vec4(1., z, 0., 0.); return; }
  float n1 = ign(gl_FragCoord.xy, mod(uFrame, 64.)), n2 = fract(n1 * 7.13 + hash3(ivec3(gl_FragCoord.xy, 1)).x), vis = 0.;
  for (int s = 0; s < SLICES; s++) {
    float ph = (float(s) + n1) * PI / float(SLICES); vec2 dir = vec2(cos(ph), sin(ph)); vec3 D = normalize(uRay[0] * uRes.z * dir.x + uRay[1] * uRes.w * dir.y), oD = normalize(D - dot(D, V) * V), ax = normalize(cross(oD, V)), pN = N - ax * dot(N, ax);
    float pl = max(length(pN), 1e-4), cn = clamp(dot(pN, V) / pl, -1., 1.), n = sign(dot(oD, pN)) * acos(cn); vec2 h = vec2(cos(n + PI * .5), cos(n - PI * .5)), low = h;
    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + n2) / float(STEPS); vec2 of = dir * max(1.5, pr * t * t + float(i) + 1.);
      vec3 a = at(p + ivec2(of)) - P, b = at(p - ivec2(of)) - P; float la = length(a), lb = length(b);
      h.x = max(h.x, mix(low.x, dot(a, V) / la, sat((RAD - la) / RAD * 1.6))); h.y = max(h.y, mix(low.y, dot(b, V) / lb, sat((RAD - lb) / RAD * 1.6)));
    }
    float h0 = -acos(clamp(h.y, -1., 1.)), h1 = acos(clamp(h.x, -1., 1.)); vis += pl * .25 * ((cn + 2. * h0 * sin(n) - cos(2. * h0 - n)) + (cn + 2. * h1 * sin(n) - cos(2. * h1 - n)));
  }
  o = vec4(sat(vis / float(SLICES)), z, 0., 0.);
}`;
const AOBLUR = /* glsl */ `${COMMON}
uniform sampler2D uT; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(uT, 0) - 1; float z = texelFetch(uT, p, 0).g, s = 0., w = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 q = texelFetch(uT, clamp(p + ivec2(x, y), ivec2(0), hi), 0).rg; float k = exp(-abs(q.g - z) / (z * .02 + .02)); s += q.r * k; w += k; } o = vec4(s / max(w, 1e-4), z, 0., 0.); if (w < 1e-3) o.r = 1.; }`;

export const PCSS = /* glsl */ `
uniform vec3 uKeyR, uKeyU;
float softShadow(vec3 P, vec3 N, float nl, float jit) {
  vec3 Q = P + N * (.014 + .035 * (1. - nl)), s = (uSVP * vec4(Q, 1.)).xyz * .5 + .5; if (s.x <= .002 || s.y <= .002 || s.x >= .998 || s.y >= .998) return 1.;
  vec2 slope = clamp(vec2(dot(N, uKeyR), dot(N, uKeyU)) / max(nl, .06), -9., 9.) / uSInfo.z; float bias = .010 / uSInfo.z, sum = 0., n = 0., ph = jit * TAU;
  for (int i = 0; i < BLOCK; i++) { vec2 of = vogel(float(i), float(BLOCK), ph) * .17; float z = textureLod(uShadow, s.xy + of * uSInfo.xy, 0.).r, rec = s.z + dot(of, slope) - bias; if (z < rec) { sum += rec - z; n += 1.; } }
  if (n < .5) return 1.;
  float pen = clamp(sum / n * uSInfo.z * uSInfo.w, .016, .34), lit = 0.;
  for (int i = 0; i < FILT; i++) { vec2 of = vogel(float(i), float(FILT), ph + 1.7) * pen; lit += step(s.z + dot(of, slope) - bias, textureLod(uShadow, s.xy + of * uSInfo.xy, 0.).r); }
  return lit / float(FILT);
}`;

const LIGHT = /* glsl */ `${COMMON}${VIEW}${HMAP}${SHADOW1}${ORB}${PROBES}${PCSS}
${SIG}
${DOME}
uniform sampler2D uG0, uG1, uG2, uDepth, uAO, uDome, uCaus; uniform float uFrame, uCausK, uGlowK;
in vec2 vUv; out vec4 o;
float ggx(float a2, float nh) { float d = nh * nh * (a2 - 1.) + 1.; return a2 / (PI * d * d); }
float smith(float a2, float nl, float nv) { return .5 / max(1e-4, nl * sqrt(nv * nv * (1. - a2) + a2) + nv * sqrt(nl * nl * (1. - a2) + a2)); }
float rough(vec3 L, vec3 V, float nl, float nv, float sg) { float s = dot(L, V) - nl * nv, t = s > 0. ? max(nl, nv) : 1.; float A = 1. / (PI + .904 * sg); return A * (1. + sg * s / t); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); float d = texelFetch(uDepth, px, 0).r; vec3 ray = viewRay(vUv);
  if (d >= 1.) { o = vec4(0.); return; }
  vec4 g0 = texelFetch(uG0, px, 0), g2 = texelFetch(uG2, px, 0); vec3 alb = g0.rgb * g0.rgb, N = normalize(texelFetch(uG1, px, 0).xyz * 2. - 1.); float r = g0.a, metal = g2.g, wet = g2.b, glow = g2.a * g2.a * 4.;
  float z = linZ(d); vec3 P = uCam + ray * z, V = -normalize(ray); float nv = max(.02, dot(N, V)), jit = ign(gl_FragCoord.xy, mod(uFrame, 64.));
  float cav = g2.r, ao = 1.;
  #ifndef MIRROR
  { // ambient shading was worked out at half size: take the neighbours at the same depth
    vec2 q = gl_FragCoord.xy * .5 - .5; ivec2 b = ivec2(floor(q)); vec2 f = fract(q); float s = 0., w = 0.; for (int i = 0; i < 4; i++) { ivec2 e = ivec2(i & 1, i >> 1); vec2 t = texelFetch(uAO, min(b + e, textureSize(uAO, 0) - 1), 0).rg; float k = (e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y) * exp(-abs(t.g - z) / (z * .015 + .015)) + 1e-5; s += t.r * k; w += k; } ao = s / w; }
  #endif
  float a = r * r, a2 = a * a; vec3 F0 = mix(vec3(mix(.035, .025, wet)), alb, metal), dif = alb * (1. - metal); float sg = mix(.65, .25, wet);
  vec3 under = vec3(1.); float dep = max(0., -P.y); if (dep > 0.) under = exp(-SIG * dep * 1.25);
  vec3 col = vec3(0.);
  // ---- sun or moon
  { vec3 L = uKeyDir; float nl = dot(N, L); if (nl > 0. && uKeyCol.g > 0.) {
      #ifdef MIRROR
      float sh = shadow1(P + N * .04);
      #else
      float sh = softShadow(P, N, nl, jit);
      #endif
      if (sh > 0.) { vec3 E = uKeyCol * sh; if (dep > 0.) { float c = textureLod(uCaus, (P.xz + L.xz * dep * .7) / ${RIP_TILE.toFixed(1)}, 0.).r; E *= exp(-SIG * dep / max(.3, L.y + .35)) * mix(1., c, .8 * uCausK * sat(dep * 6.)); }
        vec3 H = normalize(L + V); float nh = sat(dot(N, H)), vh = sat(dot(V, H)); vec3 F = F0 + (1. - F0) * pow5(1. - vh);
        col += E * nl * (dif * rough(L, V, nl, nv, sg) * (1. - F) + F * ggx(max(a2, 4e-4), nh) * smith(a2, nl, nv)); } } }
  // ---- light thrown up off the water
  if (P.y > 0. && P.y < 4. && uKeyDir.y > .02 && uCausK > 0.) { vec3 D = vec3(uKeyDir.x, -uKeyDir.y, uKeyDir.z); float nl = dot(N, D); if (nl > 0.) {
      vec2 q = P.xz + uKeyDir.xz * (P.y / uKeyDir.y); if (hgt(q) < 0. && hgt(mix(P.xz + N.xz * .12, q, .5)) < P.y * .5 + .05) { float fr = .02 + .98 * pow5(1. - uKeyDir.y), dist = P.y / uKeyDir.y, soft = 1.1 + log2(1. + dist * .8); float c = textureLod(uCaus, q / ${RIP_TILE.toFixed(1)}, soft).g; col += dif / PI * uKeyCol * nl * fr * 1.15 * mix(1., c * c * .55 + .45 * c, .8 * uCausK) * shadow1(vec3(q.x, .02, q.y)); } } }
  // ---- the little sun
  if (uOrbCol.r > 0.) { vec3 D = uOrb.xyz - P; float r2 = dot(D, D), di = sqrt(r2); vec3 L = D / di; float nl = dot(N, L), wrap = sat((nl + .06) / 1.06); if (wrap > 0.) {
      #ifdef MIRROR
      float sh = orbVis1(P + N * .13);
      #else
      float sh = orbVis(P + N * .13, jit, ORBT);
      #endif
      if (sh > 0.) { vec3 E = uOrbCol / (r2 + .18) * sh * under; if (dep > 0.) E *= mix(1., textureLod(uCaus, (P.xz + L.xz * .3) / ${RIP_TILE.toFixed(1)}, 0.).r, .7);
        vec3 R = reflect(-V, N), cr = dot(D, R) * R - D, Lp = normalize(D + cr * sat(uOrb.w / max(1e-3, length(cr)))), H = normalize(Lp + V); float np = sat(dot(N, Lp)), an = sat(a + uOrb.w / (2. * di)), nrm = sq(a / max(1e-3, an)); vec3 F = F0 + (1. - F0) * pow5(1. - sat(dot(V, H)));
        col += E * (dif * wrap * rough(L, V, max(nl, 0.), nv, sg) + F * np * nrm * ggx(max(a2, 4e-4), sat(dot(N, H))) * smith(max(a2, 4e-4), max(np, .01), nv)); } } }
  // ---- everything else: bounced light and sky
  vec2 pw; vec3 amb = giAt(P + N * .34, N, pw); vec3 up = normalize(vec3(N.x, abs(N.y) * .5 + .55, N.z)); vec3 skyA = textureLod(uDome, domeUv(up), DOMELOD).rgb * PI * (.5 + .5 * N.y); float in_ = (1. - smoothstep(29.5, 31.5, max(abs(P.x), abs(P.z)))) * smoothstep(.02, .2, pw.x); amb = mix(skyA, amb, in_); float skyv = mix(.5 + .5 * N.y, pw.y, in_);
  float ac = min(ao, cav); vec3 k1 = 2.0404 * alb - .3324, k2 = -4.7951 * alb + .6417, k3 = 2.7552 * alb + .6903; vec3 mao = max(vec3(ac), ((ac * k1 + k2) * ac + k3) * ac);
  col += amb * under * dif / PI * mao;
  { vec3 R = reflect(-V, N); vec3 Fr = F0 + (max(vec3(1. - r), F0) - F0) * pow5(1. - nv); float so = sat(pow(nv + ao, exp2(-16. * a - 1.)) - 1. + ao); vec3 rad = vec3(0.); float open = 1.;
    #ifdef TRACE
    if (r < .62 && in_ > .5 && P.y > -.05) { float t = .12 + .1 * jit, st = .16; vec3 q; bool hit = false; for (int i = 0; i < TRACE; i++) { q = P + N * .06 + R * t; if (q.y > 3.7 && R.y > 0.) break; if (q.y < 0.) { hit = true; break; } if (q.y < hgt(q.xz)) { hit = true; break; } t += st; st *= 1.32; }
      if (hit) { vec2 w2; vec3 back = q - R * min(t, .3); rad = vec3(.42, .37, .30) / PI * (giAt(back, -R, w2) + uKeyCol * shadow1(back) * .35 * sat(-dot(R, uKeyDir) + .3)); open = 0.; } }
    else open = sat(skyv * 1.3);
    #else
    open = sat(skyv * 1.3);
    #endif
    if (R.y < 0.) R.y = -R.y * .5; vec3 env = textureLod(uDome, domeUv(normalize(R)), sqrt(r) * DOMELOD).rgb; if (open > 0.) rad = mix(amb / PI * .7, env, open);
    col += rad * Fr * so * under; }
  // ---- locked rings
  col += mix(vec3(1., .44, .11), vec3(1., .66, .30), sat(glow * 1.6)) * glow * uGlowK;
  o = vec4(min(col, vec3(4e3)), 1.);
}`;

export interface LightOpts { shadow: number; block: number; filt: number; orbTaps: number; trace: number; slices: number; steps: number; domeLod: number }

export class Light {
  readonly shadow: THREE.WebGLRenderTarget;
  readonly shadowVP = { value: new THREE.Matrix4() };
  readonly u = {
    uShadow: { value: null as THREE.Texture | null }, uSVP: this.shadowVP, uSInfo: { value: new THREE.Vector4() }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Vector3() },
    uKeyR: { value: new THREE.Vector3() }, uKeyU: { value: new THREE.Vector3() }, uOrb: { value: new THREE.Vector4(0, 1, 0, 0.42) }, uOrbCol: { value: new THREE.Vector3() }, uGlowK: { value: 1 }, uCausK: { value: 1 },
  };
  constructor(private r: THREE.WebGLRenderer, readonly o: LightOpts) {
    this.shadow = makeRT(o.shadow, o.shadow, { depth: 'tex', format: THREE.RedFormat, type: THREE.UnsignedByteType, filter: THREE.NearestFilter });
    this.u.uShadow.value = this.shadow.depthTexture;
  }
  /** Fit the shadow map round the maze as seen from the light. */
  aim(dir: THREE.Vector3, col: THREE.Vector3, angle: number) {
    const u = this.u, L = u.uKeyDir.value.copy(dir), R = u.uKeyR.value.set(dir.z, 0, -dir.x), h = R.length() || 1; R.divideScalar(h); const Up = u.uKeyU.value.crossVectors(L, R);
    u.uKeyCol.value.copy(col);
    const rad = 33.2, flat = Math.hypot(Up.x, Up.z), lo = -rad * flat - 1.6 * Up.y, hi = rad * flat + 3.7 * Up.y, near = -96, far = 44, w = 2 * rad;
    const sx = 2 / w, sy = 2 / (hi - lo), my = (hi + lo) / 2, sz = 2 / (far - near), mz = (far + near) / 2;
    // clip depth runs away from the light
    this.shadowVP.value.set(R.x * sx, R.y * sx, R.z * sx, 0, Up.x * sy, Up.y * sy, Up.z * sy, -my * sy, -L.x * sz, -L.y * sz, -L.z * sz, -mz * sz, 0, 0, 0, 1);
    u.uSInfo.value.set(1 / w, 1 / (hi - lo), far - near, Math.tan(angle));
  }
  drawShadow(scene: THREE.Scene, cam: THREE.Camera) { const r = this.r; r.setRenderTarget(this.shadow); r.clear(false, true, false); if (this.u.uKeyCol.value.y > 0) r.render(scene, cam); }
  aoPasses(view: U, g: U, frame: THREE.IUniform, t: { value: THREE.Texture | null }) {
    return { ao: new Pass(AO, { ...view, ...g, uFrame: frame }, { defines: { SLICES: this.o.slices, STEPS: this.o.steps }, name: 'ao' }), blur: new Pass(AOBLUR, { uT: t }, { name: 'ao-blur' }) };
  }
  pass(mirror: boolean, u: U, probeDefs: Record<string, string>) {
    const o = this.o, defines: Record<string, string | number> = { ...probeDefs, BLOCK: o.block, FILT: o.filt, ORBT: o.orbTaps, DOMELOD: o.domeLod.toFixed(1) };
    if (mirror) defines.MIRROR = 1; else if (o.trace) defines.TRACE = o.trace;
    return new Pass(LIGHT, u, { defines, name: mirror ? 'light-mirror' : 'light' });
  }
}
