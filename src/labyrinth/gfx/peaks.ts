// The mountains round the lake: a real landscape, worn by water, looked at once from the middle of the lake
// and kept as a picture of facts (which way each spot faces, how far and high it is, how high the land
// stands round it), so sun and moon can light it afresh every frame, shadows included.
import * as THREE from 'three';
import { COMMON } from './chunks';
import { type Noise, Pass, makeRT } from './core';

export const PANO_TOP = '.172';
const D0 = 3.4, D1 = 19; // km

const LAND = /* glsl */ `
const float D0 = ${D0}, D1 = ${D1}.; const float LD = ${Math.log(D1 / D0).toFixed(6)};
vec2 h22(ivec2 p) { uvec2 q = uvec2(p + 32768) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13; float a = float(n) * (TAU / 4294967295.); return vec2(cos(a), sin(a)); }
vec3 nd(vec2 x) { // gradient noise and its slope
  vec2 fi = floor(x), f = x - fi, u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.); ivec2 i = ivec2(fi);
  vec2 ga = h22(i), gb = h22(i + ivec2(1, 0)), gc = h22(i + ivec2(0, 1)), gd = h22(i + ivec2(1, 1));
  float a = dot(ga, f), b = dot(gb, f - vec2(1., 0.)), c = dot(gc, f - vec2(0., 1.)), d = dot(gd, f - 1.);
  return vec3(a + u.x * (b - a) + u.y * (c - a) + u.x * u.y * (a - b - c + d), ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * (a - b - c + d) + vec2(b, c) - a)) * 1.5;
}
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3. - 2. * t); }
float land(vec2 p, int oct) { // km
  float d = length(p), s = abs(p.y) / d; vec3 w0 = nd(p * .35 + 9.);
  float gap = ss(.20, .66, s + .08 * w0.x); // open water due east and west
  vec2 q = p + .30 * vec2(nd(p * .42 + 3.1).x, nd(p * .42 + 17.7).x);
  float sum = 0., amp = 1., f = .27, n = 0.; vec2 ds = vec2(0.); const mat2 R = mat2(.8, .6, -.6, .8); mat2 M = mat2(1.); // ridges, each carved by the slopes of the larger ones
  for (int o = 0; o < oct; o++) { vec2 z = M * (q + .11 * ds) * f + float(o) * 7.31; vec3 v = nd(z); float r = 1. - abs(v.x) * 1.25; r = max(0., r); r *= r; sum += amp * r; n += amp; ds += amp * (v.yz * -(v.x / (abs(v.x) + .06)) * r) * M; f *= 2.03; amp *= .5 * sat(sum * .95); if (o < 2) n += amp * .0; M = R * M; }
  float v = sum / 1.72;
  float near = ss(3.5, 6.2, d), far = ss(6.4, 12., d), side = .84 + .55 * nd(p * .105 + 40.).x;
  float hill = .05 + .40 * v, alp = .06 + 1.42 * pow(v, 1.45), h = gap * near * side * (hill + far * alp), k = h / (d * .162); k *= k; k *= k * k; // never higher than the picture
  return h / pow(1. + k, .16667) - (1. - near) * .05 - (1. - gap) * .03;
}
`;

const HFIELD = /* glsl */ `${COMMON}${LAND}
in vec2 vUv; out vec4 o;
void main() { float a = vUv.x * TAU, d = D0 * exp(LD * vUv.y); o = vec4(land(vec2(cos(a), sin(a)) * d, OCT), 0., 0., 1.); }`;

const LOOK = /* glsl */ `${COMMON}${LAND}
uniform sampler2D uH; uniform vec2 uSize; uniform sampler3D uNoiseV;
in vec2 vUv; layout(location = 0) out vec4 A; layout(location = 1) out vec4 B; layout(location = 2) out vec4 C;
float hgt(vec2 p) { float d = length(p); return textureLod(uH, vec2(atan(p.y, p.x) / TAU, log(d / D0) / LD), 0.).r; }
float ang(float u, float v, out float d) { d = D0 * exp(LD * v); return (textureLod(uH, vec2(u, v), 0.).r - d * d / 12720. - .006) / d; }
void main() {
  A = B = C = vec4(0.); vec4 sa = vec4(0.), sb = vec4(0.), sc = vec4(0.);
  for (int s = 0; s < SS; s++) {
    vec2 of = SS == 1 ? vec2(0.) : vec2(float(s & 1) - .5, float(s >> 1) - .5) * .5, uv = vUv + of / uSize; float t = tan(uv.y * (${PANO_TOP} + .004) - .004), v0 = 0., a0 = -1., hit = -1., d;
    float v1 = 0., an = uv.x * TAU; vec2 dir = vec2(cos(an), sin(an));
    for (int i = 0; i < MARCH; i++) { float v = (float(i) + .5) / float(MARCH), a = ang(uv.x, v, d); if (a >= t) { hit = v; v1 = v; break; } v0 = v; a0 = a; }
    if (hit < 0.) continue;
    v0 = max(0., v0 - 1. / float(MARCH)); // (the drawn map is a little smoother than the land itself)
    for (int i = 0; i < REFINE; i++) { float v = (v0 + v1) * .5; d = D0 * exp(LD * v); float a = (land(dir * d, OCT) - d * d / 12720. - .006) / d; if (a >= t) v1 = v; else v0 = v; }
    d = D0 * exp(LD * (REFINE > 0 ? (v0 + v1) * .5 : hit)); vec2 p = dir * d; float e = max(.006, d * TAU / uSize.x * .8);
    float h = land(p, OCT), hx = land(p + vec2(e, 0.), OCT) - land(p - vec2(e, 0.), OCT), hz = land(p + vec2(0., e), OCT) - land(p - vec2(0., e), OCT); vec3 n = normalize(vec3(-hx, 2. * e, -hz));
    float wide = 0.; for (int k = 0; k < 6; k++) { float b = float(k) * 1.0472; wide += hgt(p + vec2(cos(b), sin(b)) * .28); } float hollow = sat(.5 + (h - wide / 6.) * 3.2);
    float t1 = textureLod(uNoiseV, vec3(p * 1.7, h * 3.), 0.).r, t2 = textureLod(uNoiseV, vec3(p * .45, (h + dot(p, vec2(.10, .06))) * 5.), 0.).r;
    float snow = ss(.74, .98, h + .20 * t1 + .16 * hollow - .10 * n.z) * ss(.50, .72, n.y + .10 * t1); // lies where it can, longer on the shaded side
    vec4 hz4; for (int q = 0; q < 4; q++) { vec2 g = q == 0 ? vec2(1., 0.) : q == 1 ? vec2(0., 1.) : q == 2 ? vec2(-1., 0.) : vec2(0., -1.); float m = 0., st = .05; for (int j = 0; j < SHAD; j++) { m = max(m, (hgt(p + g * st) - h - .012) / st); st *= ${'SHADG'}; } hz4[q] = sat(m / .9); }
    sa += vec4(n * .5 + .5, snow); sb += vec4(d / 20., sat(h / 2.4), sat(.5 + .30 * t2 + .30 * t1), 1.); sc += hz4; sb.z += (hollow - .5) * .6;
  }
  A = sa / float(SS); B = clamp(sb / float(SS), 0., 1.); C = sc / float(SS);
}`;

/** Draws the three pictures: [facing + snow], [distance, height, tone, cover], [land around: E, S, W, N]. */
export function bakePeaks(r: THREE.WebGLRenderer, noise: Noise, w: number, h: number, na: number, nd: number, fine: boolean) {
  const full = r.extensions.has('EXT_color_buffer_float'), hf = makeRT(na, nd, { type: full ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RedFormat, filter: !full || r.extensions.has('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter });
  hf.texture.wrapS = THREE.RepeatWrapping;
  const pano = makeRT(w, h, { type: THREE.UnsignedByteType, count: 3, mips: true });
  pano.textures.forEach((t) => { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; });
  const oct = fine ? 11 : 9, a = new Pass(HFIELD, {}, { defines: { OCT: oct } });
  const b = new Pass(LOOK, { uH: { value: hf.texture }, uNoiseV: { value: noise.v }, uSize: { value: new THREE.Vector2(w, h) } }, { defines: { OCT: oct, SS: fine ? 4 : 1, MARCH: nd, REFINE: fine ? 7 : 4, SHAD: fine ? 22 : 12, SHADG: fine ? '1.24' : '1.5' } });
  a.render(r, hf); b.render(r, pano); hf.dispose(); a.mat.dispose(); b.mat.dispose();
  return pano;
}
