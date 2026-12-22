// Everything worked out on a map of the maze seen from above, once a frame:
//   heights   the top of every stone (drawn from the same blocks as the picture)
//   waves     a wave equation on the lake that the moving stones, the little sun and touches push around
//   ripples   a small tile of wind ripples, and the light patterns (caustics) they make
//   horizon   for the little sun: how high the walls stand in every direction, at every distance
//   probes    a grid of points that remember the light arriving from all sides (bounced light)
import * as THREE from 'three';
import { FLOOR_Y, TERRACE_R, rng } from '../layout';
import { COMMON, DOME } from './chunks';
import { HEAD, Pass, PingPong, type U, makeRT } from './core';

export const SPAN = 80; // metres across the map
const f1 = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** Reading the map of heights. */
export const HMAP = /* glsl */ `
uniform sampler2D uHgt;
float hgt(vec2 xz) { return textureLod(uHgt, xz / ${f1(SPAN)} + .5, 0.).r; }
`;

/** Shadow of the sun (or moon) at a point: one hard tap, for things that are blurred anyway. */
export const SHADOW1 = /* glsl */ `
uniform sampler2D uShadow; uniform mat4 uSVP; uniform vec4 uSInfo; uniform vec3 uKeyDir, uKeyCol;
float shadow1(vec3 P) { vec3 s = (uSVP * vec4(P, 1.)).xyz * .5 + .5; if (s.x <= 0. || s.y <= 0. || s.x >= 1. || s.y >= 1.) return 1.; return step(s.z - .0004, textureLod(uShadow, s.xy, 0.).r); }
`;

/** Light of the little sun: brightness by distance, and how much of it gets past the walls. */
export const ORB = /* glsl */ `
uniform sampler2D uHor; uniform vec4 uOrb; uniform vec3 uOrbCol; uniform float uHorR;
float horAt(float ang, float r, float y) {
  vec2 q = textureLod(uHor, vec2(ang / TAU, pow(sat(r / uHorR), .6666667) - .002), 0.).rg;
  float pen = max(.03, uOrb.w * (r - q.y) / max(q.y, .35)), lim = uOrb.y + q.x * r;
  return smoothstep(-pen, pen, y - lim);
}
float orbVis1(vec3 P) { vec2 d = P.xz - uOrb.xz; float r = length(d); return r < .5 ? 1. : horAt(atan(d.y, d.x), r, P.y); }
float orbVis(vec3 P, float jit, int n) {
  vec2 d = P.xz - uOrb.xz; float r = length(d); if (r < .5) return 1.;
  float a = atan(d.y, d.x), u = pow(sat(r / uHorR), .6666667) - .002, ro = textureLod(uHor, vec2(a / TAU, u), 0.).g;
  float w = uOrb.w * max(0., 1. / max(ro, .6) - 1. / r), v = 0.;
  w = max(w, .0022);
  for (int i = 0; i < n; i++) { float t = (float(i) + jit) / float(n) * 2. - 1.; v += horAt(a + t * w, r, P.y); }
  return v / float(n);
}
`;

/** Bounced light from the probe grid. */
export const PROBES = /* glsl */ `
uniform sampler2D uP0, uP1, uP2, uP3;
const float GS = 64., GY0 = .3, GDY = .75;
vec3 geo(vec3 r0, mat3 r1, vec3 n) { // r1: one column per colour
  vec3 o; for (int c = 0; c < 3; c++) { float R0 = max(r0[c], 1e-6); vec3 v = r1[c]; float l = min(.999, length(v) / R0); vec3 u = v / max(1e-6, length(v)); float q = .5 * (1. + dot(u, n)), p = 1. + 2. * l, a = (1. - l) / (1. + l); o[c] = R0 * (a + (1. - a) * (p + 1.) * pow(q, p)); }
  return o * PI;
}
vec4 probeTex(sampler2D t, vec2 g, float l0, float lf) {
  vec2 sz = vec2(GN * GL, GN); vec2 q = g + .5; vec4 a = textureLod(t, (q + vec2(l0 * GN, 0.)) / sz, 0.), b = textureLod(t, (q + vec2(min(l0 + 1., GL - 1.) * GN, 0.)) / sz, 0.); return mix(a, b, lf);
}
/** Light arriving at a surface facing N. w: r = how sure, g = how much open sky */
vec3 giAt(vec3 P, vec3 N, out vec2 w) {
  vec2 g = clamp((P.xz / GS + .5) * GN - .5, vec2(.0), vec2(GN - 1.)); float l = clamp((P.y - GY0) / GDY, 0., GL - 1.), l0 = floor(l), lf = l - l0;
  vec4 a = probeTex(uP0, g, l0, lf), b = probeTex(uP1, g, l0, lf), c = probeTex(uP2, g, l0, lf), m = probeTex(uP3, g, l0, lf); float k = 1. / max(m.r, 1e-3);
  w = vec2(m.r, m.g * k); return geo(vec3(a.x, b.x, c.x) * k, mat3(a.yzw * k, b.yzw * k, c.yzw * k), N);
}
/** The same for light on its second bounce: never more than the stones can lose again, or a corner would go on glowing by itself after dark. */
vec3 giBack(vec3 P, vec3 N, out float w) {
  vec2 g = clamp((P.xz / GS + .5) * GN - .5, vec2(.0), vec2(GN - 1.)); float l = clamp((P.y - GY0) / GDY, 0., GL - 1.), l0 = floor(l), lf = l - l0;
  vec4 a = probeTex(uP0, g, l0, lf), b = probeTex(uP1, g, l0, lf), c = probeTex(uP2, g, l0, lf); w = probeTex(uP3, g, l0, lf).r; float k = PI / max(w, 1e-3);
  vec3 r0 = vec3(a.x, b.x, c.x); return clamp(r0 + 2. * vec3(dot(a.yzw, N), dot(b.yzw, N), dot(c.yzw, N)), vec3(0.), r0 * 1.6) * k;
}
`;

const BED = /* glsl */ `${COMMON}
in vec2 vUv; out vec4 o;
void main() { float r = length(vUv - .5) * ${f1(SPAN)}; float y = r < ${f1(TERRACE_R)} ? ${FLOOR_Y} : r < ${f1(TERRACE_R + 0.75)} ? ${FLOOR_Y - 0.34} : r < ${f1(TERRACE_R + 1.55)} ? ${FLOOR_Y - 0.72} : r < ${f1(TERRACE_R + 2.45)} ? ${FLOOR_Y - 1.2} : -4.5; o = vec4(y, 0., 0., 0.); }`;

// r height now, g height one step ago, b disturbance (glows at night, foams by day), a foam
const WAVE = /* glsl */ `${COMMON}
uniform sampler2D uW, uH, uHp; uniform sampler3D uNoiseV; uniform float uC2d, uC2s, uSeed, uDx, uNightW; uniform vec4 uOrbW, uOrbV; uniform vec4 uDrops[8];
out vec4 o;
// slow eddies that carry foam (and at night the glow) along, so it never keeps the outline of the stone that made it
vec2 eddy(vec2 x, float t) {
  return vec2(-.47, .88) * cos(dot(x, vec2(1.7, .9)) + t * .7) + vec2(-.90, -.43) * cos(dot(x, vec2(-1.1, 2.3)) - t * .9 + 1.) + .8 * vec2(.49, .87) * cos(dot(x, vec2(3.9, -2.2)) + t * 1.3 + 2.) + .7 * vec2(-.86, .51) * cos(dot(x, vec2(2.6, 4.4)) - t * 1.6 + 4.) + .6 * vec2(-.52, -.85) * cos(dot(x, vec2(-6.1, 3.7)) + t * 2.1 + 5.);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), sz = textureSize(uW, 0), hi = sz - 1; vec4 s = texelFetch(uW, p, 0); vec4 H = texelFetch(uH, p, 0); float bed = H.r, was = texelFetch(uHp, p, 0).r;
  vec2 xz = ((vec2(p) + .5) / vec2(sz) - .5) * ${f1(SPAN)};
  bool solid = bed > .0;
  float sum = 0., push = 0., run = 0., ew = 0., fw = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue; ivec2 q = clamp(p + ivec2(x, y), ivec2(0), hi); float w = x == 0 || y == 0 ? 4. : 1.; vec4 n = texelFetch(uW, q, 0), hn = texelFetch(uH, q, 0); bool sn = hn.r > 0.;
    sum += w * (sn ? s.r : n.r); ew += w * (sn ? s.b : n.b); fw += w * (sn ? s.a : n.a); if (sn) { run += w * hn.g; push += w * (texelFetch(uHp, q, 0).r > 0. ? 0. : 1.); }
  }
  float c2 = bed > -1.5 ? uC2s : uC2d, lap = (sum - 20. * s.r) / 6.;
  float edge = smoothstep(.40, .5, length(xz) / ${f1(SPAN)});
  float damp = .012 + .18 * edge, h = s.r + (s.r - s.g) * (1. - damp) + c2 * lap; h *= .9985;
  float kick = 0.;
  if (!solid) {
    if (was > 0.) { h = -.03; s.r = h; }                     // the stone has just left this spot
    kick += clamp(min(bed, 0.) - min(was, 0.), -.06, .06) * .55;     // bed pushing the water up or letting it down
    kick += push * .0024;                                                 // a stone arriving next to it
    vec3 rn = hash3(ivec3(p, int(uSeed)));
    if (run > .02 && rn.x < run * .014) kick -= .010 + .034 * rn.y;       // water pouring back off a wall
  }
  vec2 od = xz - uOrbW.xy; float o2 = dot(od, od); kick -= uOrbW.z * exp(-o2 / .22);
  for (int i = 0; i < 8; i++) { vec2 d = xz - uDrops[i].xy; float r2 = dot(d, d) / (uDrops[i].z * uDrops[i].z); if (r2 < 6.) kick += uDrops[i].w * (1. - r2) * exp(-r2); }
  h += kick; h = h < -.06 ? -.06 - .06 * (1. - exp((h + .06) / .06)) : h > .10 ? .10 + .10 * (1. - exp((.10 - h) / .10)) : h; // it may dip, but never so far that the bed runs dry
  float mv = abs(h - s.r);
  float tm = uSeed / 60., age = sat(s.b * 1.6); vec4 ad = textureLod(uW, (vec2(p) + .5 - eddy(xz, tm) * (.05 + .40 * age) / (60. * uDx)) / vec2(sz), 0.);
  float e = mix(ad.b, ew / 20., .10) * .984; e = max(e, min(1., mv * 20.)); e = max(e, .85 * uOrbW.w * exp(-o2 / .30));
  float pt = smoothstep(-.30, .26, textureLod(uNoiseV, vec3(xz * .62, tm * .10), 0.).r); // churned in clumps, most where the water closes over
  float f = max(mix(ad.a, fw / 20., .06) * .9885, solid ? 0. : sat(abs(kick) * 30. - .04) * pt + sat(abs(lap) * 7. - .30) * (.35 + .65 * pt) + sat(run * .034)); f = min(f, 1.); // foam drifts, spreads and dies away
  o = solid ? vec4(0., 0., e * .9, fw / 20. * .97) : vec4(h, s.r, e, f);
}`;

const NW = 44;
// r height (m), g/b slope, a slope squared (its average in the mips tells how rough far water looks)
const RIPPLE = /* glsl */ `${COMMON}
uniform vec4 uWv[${NW}]; in vec2 vUv; out vec4 o;
void main() { vec3 s = vec3(0.); for (int i = 0; i < ${NW}; i++) { vec4 w = uWv[i]; float a = dot(vUv, w.xy) * TAU + w.z, c = cos(a); s += vec3(w.w * sin(a), w.xy * (w.w * c)); } s.yz *= TAU / TILE; o = vec4(s, dot(s.yz, s.yz)); }`;

const CAUS_V = /* glsl */ `${HEAD}
uniform sampler2D uRip; uniform float uThrow; in vec3 position; out vec2 vA, vB;
void main() { vec2 uv = position.xy; vec2 g = textureLod(uRip, uv, 0.).gb; vA = uv; vB = uv + g * uThrow; gl_Position = vec4(vB * 2. - 1., 0., 1.); }`;
const CAUS_F = /* glsl */ `${HEAD}
uniform vec4 uMask; in vec2 vA, vB; out vec4 o;
float cr(vec2 a, vec2 b) { return abs(a.x * b.y - a.y * b.x); }
void main() { float a = cr(dFdx(vA), dFdy(vA)), b = cr(dFdx(vB), dFdy(vB)); o = uMask * min(9., a / max(b, 1e-9)); }`;

const HOR0 = /* glsl */ `${COMMON}${HMAP}
uniform vec4 uOrb; uniform float uHorR; in vec2 vUv; out vec4 o;
void main() { float a = vUv.x * TAU, r = uHorR * pow(vUv.y, 1.5); vec2 q = uOrb.xz + r * vec2(cos(a), sin(a)); float h = max(abs(q.x), abs(q.y)) < ${f1(SPAN / 2 - 0.1)} ? hgt(q) : -4.; o = r < .45 ? vec4(-9., .5, 0., 1.) : vec4((h - uOrb.y) / r, r, 0., 1.); }`;
const HOR1 = /* glsl */ `
uniform sampler2D uT; uniform int uStep; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uT, p, 0); if (p.y >= uStep) { vec4 b = texelFetch(uT, p - ivec2(0, uStep), 0); if (b.x > a.x) a = b; } o = a; }`;

const PROBE = /* glsl */ `${COMMON}${DOME}${HMAP}${SHADOW1}${ORB}${PROBES}
uniform sampler2D uDome; uniform float uFrm, uBlend; uniform vec3 uFarAmb;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3;
vec3 sunIn(vec3 p, vec3 n) { float nl = dot(n, uKeyDir); return nl > 0. ? uKeyCol * nl * shadow1(p + n * .06) : vec3(0.); }
vec3 orbIn(vec3 p, vec3 n) { vec3 d = uOrb.xyz - p; float r2 = dot(d, d); float nl = dot(n, d) / sqrt(r2); return nl > 0. && uOrbCol.r > 0. ? uOrbCol * nl / (r2 + .18) * orbVis1(p + n * .12) : vec3(0.); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); int GNi = int(GN); ivec2 g = ivec2(px.x % GNi, px.y); float lay = float(px.x / GNi);
  vec3 P = vec3(((vec2(g) + .5) / GN - .5) * GS, GY0 + lay * GDY).xzy;
  vec4 a = texelFetch(uP0, px, 0), b = texelFetch(uP1, px, 0), c = texelFetch(uP2, px, 0), m = texelFetch(uP3, px, 0);
  if (hgt(P.xz) > P.y - .02) { o0 = o1 = o2 = o3 = vec4(0.); return; }
  vec3 S0 = vec3(0.); vec3 Sx = vec3(0.), Sy = vec3(0.), Sz = vec3(0.); float sky = 0.;
  vec3 rn = hash3(ivec3(px, int(uFrm))); float ph = rn.x * TAU;
  for (int i = 0; i < RAYS; i++) {
    float z = 1. - 2. * (float(i) + rn.y) / float(RAYS), s = sqrt(max(0., 1. - z * z)), t0 = float(i) * 2.39996323 + ph; vec3 d = vec3(cos(t0) * s, z, sin(t0) * s), L = vec3(0.);
    float t = .16 + .2 * rn.z, st = .30; bool hit = false; vec3 q = P;
    float tw = d.y < -.001 ? P.y / -d.y : 1e9;
    for (int k = 0; k < 15; k++) { q = P + d * t; if (q.y > 4.4 && d.y > 0.) break; if (t > tw) { hit = true; q = P + d * tw; break; } if (q.y < hgt(q.xz)) { hit = true; break; } t += st; st *= 1.24; }
    if (hit) {
      vec3 n, al = vec3(.50, .445, .365);
      if (t > tw) { n = vec3(0., 1., 0.); al = vec3(.17, .165, .135); }
      else { t = max(.05, t - st * .4); q = P + d * t; const float e = .16; vec2 gr = vec2(hgt(q.xz - vec2(e, 0.)) - hgt(q.xz + vec2(e, 0.)), hgt(q.xz - vec2(0., e)) - hgt(q.xz + vec2(0., e))); n = dot(gr, gr) > .02 ? vec3(normalize(gr), 0.).xzy : vec3(0., 1., 0.); if (dot(n, d) > 0.) n = -d; }
      float w; vec3 E = sunIn(q, n) + orbIn(q, n), back = giBack(q + n * .25, n, w); if (w > .05) E += min(back, vec3(200.));
      L = al / PI * E;
    } else { L = textureLod(uDome, domeUv(vec3(d.x, abs(d.y), d.z)), 5.).rgb * (d.y < 0. ? .25 : 1.); sky += d.y > 0. ? 2. : 0.; }
    S0 += L; Sx += L * d.x; Sy += L * d.y; Sz += L * d.z;
  }
  float k = 1. / float(RAYS); S0 *= k; Sx *= k; Sy *= k; Sz *= k; sky *= k;
  bool fresh = m.r < .01; float al = fresh ? 1. : max(uBlend, .5 * (1. - m.r)), w = fresh ? .25 : min(1., m.r + .12), iw = fresh ? 0. : 1. / m.r;
  o0 = mix(a * iw, vec4(S0.r, Sx.r, Sy.r, Sz.r), al) * w; o1 = mix(b * iw, vec4(S0.g, Sx.g, Sy.g, Sz.g), al) * w; o2 = mix(c * iw, vec4(S0.b, Sx.b, Sy.b, Sz.b), al) * w;
  o3 = vec4(w, mix(m.g * iw, sky, al) * w, 0., w);
}`;

export interface FieldOpts { map: number; ripple: number; hor: [number, number]; probes: [number, number]; rays: number }
export const RIP_TILE = 5.2; // metres

export class Field {
  readonly hgt: PingPong; readonly wave: PingPong; readonly hor: PingPong; readonly probes: PingPong;
  readonly rip: THREE.WebGLRenderTarget; readonly caus: THREE.WebGLRenderTarget;
  readonly mapVP = { value: new THREE.Matrix4().set(2 / SPAN, 0, 0, 0, 0, 0, 2 / SPAN, 0, 0, -1 / 7, 0, 1.5 / 7, 0, 0, 0, 1) };
  readonly defs: Record<string, string>;
  readonly u: U;
  readonly drops = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0));
  private pBed = new Pass(BED, {}); private pWave: Pass; private pRip: Pass; private pH0: Pass; private pH1: Pass; private pProbe: Pass;
  private caScene = new THREE.Scene(); private caMat: THREE.RawShaderMaterial;
  private waves: { x: number; y: number; w: number; p: number; a: number }[] = [];
  private acc = 0; private seed = 0; private frame = 0; private cleared = false;
  lerp = 1;
  constructor(private r: THREE.WebGLRenderer, o: FieldOpts, light: U, dome: THREE.IUniform) {
    const N = o.map;
    this.hgt = new PingPong(N, N, { depth: true }); this.wave = new PingPong(N, N); this.hor = new PingPong(o.hor[0], o.hor[1], { format: THREE.RGFormat });
    this.hor.a.texture.wrapS = this.hor.b.texture.wrapS = THREE.RepeatWrapping;
    const [gn, gl] = o.probes; this.probes = new PingPong(gn * gl, gn, { count: 4 });
    this.rip = makeRT(o.ripple, o.ripple, { mips: true, wrap: THREE.RepeatWrapping, aniso: 8 });
    this.caus = makeRT(o.ripple * 2, o.ripple * 2, { mips: true, wrap: THREE.RepeatWrapping, format: THREE.RGFormat });
    this.defs = { GN: gn.toFixed(1), GL: gl.toFixed(1), RAYS: String(o.rays) };
    this.u = {
      ...light, uHgt: { value: this.hgt.a.texture }, uWave: { value: this.wave.a.texture }, uWaveMix: { value: 1 }, uRip: { value: this.rip.texture }, uCaus: { value: this.caus.texture }, uHor: { value: this.hor.a.texture }, uHorR: { value: 40 },
      uP0: { value: null }, uP1: { value: null }, uP2: { value: null }, uP3: { value: null },
    };
    const dx = SPAN / N, dt = 1 / 60;
    this.pWave = new Pass(WAVE, {
      uW: { value: null }, uH: { value: null }, uHp: { value: null }, uC2d: { value: (2.3 * dt / dx) ** 2 }, uC2s: { value: (1.45 * dt / dx) ** 2 }, uSeed: { value: 0 }, uDx: { value: dx }, uNightW: { value: 0 }, uNoiseV: light.uNoiseV,
      uOrbW: { value: new THREE.Vector4() }, uOrbV: { value: new THREE.Vector4() }, uDrops: { value: this.drops },
    }, { name: 'waves' });
    const R = rng(4242), wv: THREE.Vector4[] = [];
    // Whole numbers of waves across the tile, longer ones taller, mostly running with a light westerly.
    for (let i = 0; i < NW; i++) {
      const k = 2 + 46 * Math.pow(i / (NW - 1), 1.7), a = 0.5 + (R.f() + R.f() + R.f() - 1.5) * (i % 5 === 0 ? 3 : 1.25), x = Math.round(k * Math.cos(a)), y = Math.round(k * Math.sin(a)) || 1, m = Math.hypot(x, y), kk = (m * 2 * Math.PI) / RIP_TILE;
      this.waves.push({ x, y, w: Math.sqrt(9.8 * kk + 7.4e-5 * kk ** 3), p: R.f() * 6.283, a: (0.0135 / Math.pow(m, 1.28)) * (0.6 + 0.8 * R.f()) }); wv.push(new THREE.Vector4());
    }
    this.pRip = new Pass(RIPPLE, { uWv: { value: wv } }, { defines: { TILE: f1(RIP_TILE) }, name: 'ripples' });
    this.caMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: CAUS_V, fragmentShader: CAUS_F, uniforms: { uRip: { value: this.rip.texture }, uThrow: { value: 0.1 }, uMask: { value: new THREE.Vector4() } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false, name: 'caustics' });
    const g = new THREE.PlaneGeometry(1.3, 1.3, o.ripple, o.ripple); g.translate(0.5, 0.5, 0); g.deleteAttribute('normal'); g.deleteAttribute('uv');
    const m = new THREE.Mesh(g, this.caMat); m.frustumCulled = false; this.caScene.add(m);
    this.pH0 = new Pass(HOR0, this.u, { name: 'horizon' }); this.pH1 = new Pass(HOR1, { uT: { value: null }, uStep: { value: 1 } }, { name: 'horizon-max' });
    this.pProbe = new Pass(PROBE, { ...this.u, uDome: dome, uFrm: { value: 0 }, uBlend: { value: 0.07 }, uFarAmb: { value: new THREE.Vector3() } }, { defines: this.defs, name: 'probes' });
  }

  /** Heights: the ground, then every raised stone. */
  heights(draw: THREE.Scene, cam: THREE.Camera) {
    const r = this.r; this.hgt.swap();
    r.setRenderTarget(this.hgt.a); r.clear(false, true, false); this.pBed.render(r, this.hgt.a); r.render(draw, cam);
    if (!this.cleared) { this.cleared = true; r.setRenderTarget(this.hgt.b); r.clear(false, true, false); this.pBed.render(r, this.hgt.b); r.render(draw, cam); for (const t of [this.wave.a, this.wave.b, this.probes.a, this.probes.b]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(true, false, false); } }
    this.u.uHgt.value = this.hgt.a.texture;
  }
  forget() { this.cleared = false; }

  /** `press` = how hard the little sun leans on the water, `lit` = how much its wake glows. */
  water(dt: number, clock: number, orb: { x: number; z: number }, press: number, lit: number) {
    const r = this.r, w = this.pWave.mat.uniforms; this.acc = Math.min(this.acc + dt, 0.07);
    const step = 1 / 60; let first = true;
    while (this.acc >= step) {
      this.acc -= step; w.uW.value = this.wave.a.texture; w.uH.value = this.hgt.a.texture; w.uHp.value = first ? this.hgt.b.texture : this.hgt.a.texture; w.uSeed.value = ++this.seed; w.uOrbW.value.set(orb.x, orb.z, press * 0.011, lit);
      this.pWave.render(r, this.wave.b); this.wave.swap(); for (const d of this.drops) d.w = 0; first = false;
    }
    if (first) { // no step this frame: keep the older height map so nothing is missed
      const t = this.hgt.a; this.hgt.a = this.hgt.b; this.hgt.b = t; }
    this.u.uWave.value = this.wave.a.texture; this.u.uWaveMix.value = this.acc / step;
    const wv = this.pRip.mat.uniforms.uWv.value as THREE.Vector4[];
    this.waves.forEach((q, i) => wv[i].set(q.x, q.y, (q.p - q.w * clock * 0.8) % (Math.PI * 2), q.a));
    this.pRip.render(r, this.rip);
    r.setRenderTarget(this.caus); r.setClearColor(0, 0); r.clear(true, false, false); r.autoClear = false;
    const c = this.caMat.uniforms;
    this.caus.texture.generateMipmaps = false; c.uThrow.value = -0.9 / RIP_TILE; c.uMask.value.set(1, 0, 0, 0); r.render(this.caScene, cam0);
    this.caus.texture.generateMipmaps = true; c.uThrow.value = 2.7 / RIP_TILE; c.uMask.value.set(0, 1, 0, 0); r.render(this.caScene, cam0);
  }
  splash(x: number, z: number, radius: number, amp: number) { let b = this.drops[0]; for (const d of this.drops) if (Math.abs(d.w) < Math.abs(b.w)) b = d; if (Math.abs(b.w) < Math.abs(amp)) b.set(x, z, radius, amp); }

  horizon(orb: THREE.Vector4) {
    const r = this.r; this.u.uHorR.value = Math.max(38, Math.hypot(orb.x, orb.z) + 36);
    this.pH0.render(r, this.hor.a); const u = this.pH1.mat.uniforms;
    for (let s = 1; s < this.hor.a.height; s *= 2) { u.uT.value = this.hor.a.texture; u.uStep.value = s; this.pH1.render(r, this.hor.b); this.hor.swap(); }
    this.u.uHor.value = this.hor.a.texture;
  }
  light(blend: number) {
    const u = this.pProbe.mat.uniforms; const bind = () => this.probes.a.textures.forEach((t, i) => { this.u[`uP${i}`].value = t; });
    bind(); u.uFrm.value = ++this.frame % 4096; u.uBlend.value = blend; this.pProbe.render(this.r, this.probes.b); this.probes.swap(); bind();
  }
}
const cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
