// The sky: a physically based atmosphere (Hillaire 2020) for sun and moon, volumetric clouds drawn a little
// at a time and cross-faded, a ring of real mountains drawn once and relit every frame, stars and the Milky
// Way. Everything ends up in one GLSL function, skyColor(dir), used by the view, the lake and the dome map.
import * as THREE from 'three';
import { COMMON, DOME } from './chunks';
import { type Noise, Pass, type U, makeRT } from './core';
import { PANO_TOP, bakePeaks } from './peaks';
import { VIEW } from './view';

const RG = 6360, RT = 6460, ALT = 0.35; // km
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BMS = 3.996e-3 * 1.5, BMX = 4.44e-3 * 1.5, BO = [0.65e-3, 1.881e-3, 0.085e-3];
const v3 = (a: number[]) => `vec3(${a.map((x) => x.toExponential(5)).join(', ')})`;

const ATMOS = /* glsl */ `
const float RG = ${RG}., RT = ${RT}., ALT = ${ALT};
const vec3 BR = ${v3(BR)}, BO = ${v3(BO)}; const float BMS = ${BMS.toExponential(5)}, BMX = ${BMX.toExponential(5)};
void medium(float h, out vec3 sR, out float sM, out vec3 ext) {
  float dR = exp(-h / 8.), dM = exp(-h / 1.2), dO = max(0., 1. - abs(h - 25.) / 15.);
  sR = BR * dR; sM = BMS * dM; ext = sR + BMX * dM + BO * dO;
}
float toTop(float r, float mu) { return max(0., -r * mu + sqrt(max(0., r * r * (mu * mu - 1.) + RT * RT))); }
vec2 lutUv(float h, float mu) {
  float r = RG + h, H = sqrt(RT * RT - RG * RG), rho = sqrt(max(0., h * (h + 2. * RG)));
  float d = toTop(r, mu), dmin = RT - r, dmax = rho + H;
  return vec2((d - dmin) / (dmax - dmin), rho / H);
}
float phR(float c) { return 3. / (16. * PI) * (1. + c * c); }
float phM(float c) { const float g = .8; return 3. / (8. * PI) * (1. - g * g) * (1. + c * c) / ((2. + g * g) * pow(1. + g * g - 2. * g * c, 1.5)); }
// 1 when the planet does not hide a light this low
float overHorizon(float h, float mu) { float dip = -sqrt(max(0., 1. - sq(RG / (RG + h)))); return smoothstep(dip - .0046, dip + .0046, mu); }
`;

const TRANS = /* glsl */ `${COMMON}${ATMOS}
in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = (vUv * vec2(256., 64.) - .5) / vec2(255., 63.);
  float H = sqrt(RT * RT - RG * RG), rho = H * uv.y, r = sqrt(rho * rho + RG * RG), dmin = RT - r, dmax = rho + H, d = dmin + uv.x * (dmax - dmin);
  float mu = d <= 0. ? 1. : clamp((H * H - rho * rho - d * d) / (2. * r * d), -1., 1.);
  float L = toTop(r, mu); vec3 od = vec3(0.);
  for (int i = 0; i < 48; i++) { float t = (float(i) + .5) / 48. * L, h = max(0., sqrt(r * r + t * t + 2. * r * mu * t) - RG); vec3 sR, e; float sM; medium(h, sR, sM, e); od += e * L / 48.; }
  o = vec4(exp(-od), 1.);
}`;

const LUTS = /* glsl */ `
uniform sampler2D uTrans;
vec3 trans(float h, float mu) { vec2 uv = lutUv(h, mu); return texture(uTrans, (uv * vec2(255., 63.) + .5) / vec2(256., 64.)).rgb * overHorizon(h, mu); }
`;

const MULTI = /* glsl */ `${COMMON}${ATMOS}${LUTS}
in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = (vUv * 32. - .5) / 31.; float mus = uv.x * 2. - 1., h = max(.01, uv.y * (RT - RG)); vec3 sun = vec3(sqrt(max(0., 1. - mus * mus)), mus, 0.);
  vec3 p0 = vec3(0., RG + h, 0.), L2 = vec3(0.), F = vec3(0.); const int N = 8;
  for (int a = 0; a < N; a++) for (int b = 0; b < N; b++) {
    float th = TAU * (float(a) + .5) / float(N), ct = 1. - 2. * (float(b) + .5) / float(N), st = sqrt(1. - ct * ct); vec3 d = vec3(cos(th) * st, ct, sin(th) * st);
    float r = p0.y, bq = r * d.y, disc = bq * bq - h * (h + 2. * RG), tg = d.y < 0. && disc > 0. ? -bq - sqrt(disc) : -1., tm = tg > 0. ? tg : toTop(r, d.y);
    vec3 T = vec3(1.), L = vec3(0.), f = vec3(0.);
    for (int i = 0; i < 20; i++) {
      float dt = tm / 20., t = (float(i) + .3) * dt; vec3 p = p0 + d * t; float rr = length(p), hh = max(0., rr - RG), ms = dot(p, sun) / rr; vec3 sR, e; float sM; medium(hh, sR, sM, e);
      vec3 sc = sR + sM, Ts = exp(-e * dt), I = (1. - Ts) / e; L += T * sc * trans(hh, ms) * I; f += T * sc * I; T *= Ts;
    }
    if (tg > 0.) { vec3 p = p0 + d * tg, n = normalize(p); L += T * trans(0., dot(n, sun)) * sat(dot(n, sun)) * .3 / PI; }
    L2 += L / float(N * N); F += f / float(N * N);
  }
  o = vec4(L2 / (4. * PI) / (1. - F) , 1.);
}`;

// The sky seen from the lake, for a light of brightness 1: across = angle from the light, up = height.
const SKYVIEW = /* glsl */ `${COMMON}${ATMOS}${LUTS}
uniform sampler2D uMulti; uniform vec3 uL; uniform vec2 uSize;
in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = (vUv * uSize - .5) / (uSize - 1.); float az = PI * uv.x * uv.x, el = PI * .5 * uv.y * uv.y;
  vec3 sun = vec3(sqrt(max(0., 1. - uL.y * uL.y)), uL.y, 0.), d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az)), p0 = vec3(0., RG + ALT, 0.);
  float tm = toTop(p0.y, d.y), c = dot(d, sun), pr = phR(c), pm = phM(c), t0 = 0.; vec3 L = vec3(0.), T = vec3(1.); const int N = 36;
  for (int i = 0; i < N; i++) {
    float u = (float(i) + 1.) / float(N), t1 = tm * u * u, dt = t1 - t0, t = t0 + dt * .4; t0 = t1;
    vec3 p = p0 + d * t; float r = length(p), h = max(0., r - RG), ms = dot(p, sun) / r; vec3 sR, e; float sM; medium(h, sR, sM, e);
    vec3 S = trans(h, ms) * (sR * pr + sM * pm) + texture(uMulti, (vec2(ms * .5 + .5, h / (RT - RG)) * 31. + .5) / 32.).rgb * (sR + sM);
    vec3 Ts = exp(-e * dt); L += T * (S - S * Ts) / e; T *= Ts;
  }
  o = vec4(L, luma(T));
}`;

// One keyframe of cloud, drawn in small tiles. r: light scattered from the sun or moon, g: from the sky,
// b: how much shows through, a: distance (for haze).
const CLOUDS = /* glsl */ `${COMMON}${DOME}
uniform sampler3D uNoise, uNoiseV; uniform vec3 uL; uniform float uT, uCover; uniform vec2 uSize;
out vec4 o;
#define N3(p) textureLod(uNoiseV, p, 0.).r
float density(vec3 p, bool fine) { // km, p.y = height above the ground
  float hf = (p.y - 1.9) / 1.75; if (hf < 0. || hf > 1.) return 0.;
  vec3 q = p + vec3(uT * .011, 0., uT * .004);
  float w = N3(vec3(q.xz / 46., .37)) * .9 + N3(vec3(q.zx / 17., .81)) * .45; // where the weather is
  float cov = w + uCover; if (cov < -.35) return 0.;
  float base = N3(q / vec3(13., 9., 13.) + vec3(.1, .0, .6)) + .5 * N3(q / vec3(4.7, 3.8, 4.7) + .3);
  float prof = smoothstep(0., .14, hf) * (1. - smoothstep(.35 + .3 * w, 1., hf));
  float d = base * .75 + cov * 1.1 - .28 - .5 * hf; if (d * prof <= -.25) return 0.;
  float b1 = 1. - abs(N3(q / 1.9 + .17)) * 2.1; d -= (1. - b1) * .28;
  if (fine) { float b2 = abs(N3(q / .71 + vec3(0., uT * .003, 0.))), b3 = abs(N3(q / .27)); d -= (b2 * .30 + b3 * .16) * (1. - .6 * hf) ; }
  return sat(d * 2.1) * prof * 14.;
}
float hg(float c, float g) { return (1. - g * g) / (4. * PI * pow(1. + g * g - 2. * g * c, 1.5)); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize; vec2 pq = uv * 2. - 1.; o = vec4(0., 0., 1., 60.);
  if (dot(pq, pq) > 1.02) return;
  vec3 d = domeDir(uv); d.y = max(d.y, .004); d = normalize(d);
  const float R = 6360.; float b = R * d.y;
  float t0 = -b + sqrt(b * b + 1.9 * (1.9 + 2. * R)), t1 = -b + sqrt(b * b + 3.65 * (3.65 + 2. * R));
  float c = dot(d, uL), jit = ign(gl_FragCoord.xy, 0.);
  float ph = mix(hg(c, .82), hg(c, -.25), .35), ph2 = mix(hg(c, .45), hg(c, -.15), .4), ph3 = 1. / (4. * PI);
  float T = 1., S = 0., A = 0., D = 0., W = 0.;
  if (t0 < 130.) {
    float len = min(t1 - t0, 26.), dt = len / float(STEPS), t = t0 + dt * jit;
    for (int i = 0; i < STEPS; i++, t += dt) {
      vec3 p = d * t; p.y += dot(p.xz, p.xz) / (2. * R); float s = density(p, true);
      if (s > .001) {
        float od = 0., ls = .09, lt = 0.;
        for (int j = 0; j < 6; j++) { lt += ls; vec3 q = p + uL * (lt - ls * .5); od += density(q, j < 2) * ls; ls *= 1.75; }
        float hf = sat((p.y - 1.9) / 1.75), pow_ = 1. - .75 * exp(-s * .9);
        float lit = (exp(-od * .95) * ph + .42 * exp(-od * .34) * ph2 + .20 * exp(-od * .10) * ph3) * mix(1., pow_, .55);
        float a = 1. - exp(-s * dt), w = T * a; S += w * lit; A += w * (.28 + .72 * hf); D += w * t; W += w; T *= 1. - a;
        if (T < .01) { T = 0.; break; }
      }
    }
    float fade = 1. - smoothstep(70., 130., t0); S *= fade; A *= fade; T = mix(1., T, fade); W *= fade; D *= fade;
  }
  // High ice cloud: combed by the wind, very thin.
  float tc = -b + sqrt(b * b + 8.4 * (8.4 + 2. * R)); vec2 q = (d.xz * tc + vec2(uT * .02, uT * .006)); q = rot2(.5) * q;
  vec2 wq = q + 7. * vec2(N3(vec3(q / 60., .2)), N3(vec3(q / 60., .7)));
  float ci = N3(vec3(wq.x / 95., wq.y / 26., .1)) + .5 * N3(vec3(wq.x / 40., wq.y / 9., .5)) + .28 * N3(vec3(wq.x / 16., wq.y / 2.6, .8)) + .16 * N3(vec3(wq.x / 6., wq.y / 1.1, .3));
  ci = smoothstep(.02, .95, ci + uCover * .4 + .12) * .55 * (1. - smoothstep(60., 220., tc));
  float ca = ci; S += T * ca * (.8 * hg(c, .7) + .25 * hg(c, .0)); A += T * ca * .5; D += T * ca * min(tc, 80.); W += T * ca; T *= 1. - ca;
  o = vec4(S * 4. * PI, A, T, W > 1e-4 ? D / W : 60.);
}`;

const GALAXY = /* glsl */ `${COMMON}
uniform sampler3D uNoise, uNoiseV; in vec2 vUv; out vec4 o;
#define N3(p) textureLod(uNoiseV, p, 0.).r
void main() {
  float lon = vUv.x * TAU, lat = (vUv.y - .5) * PI; vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  float core = exp(-sq(length(vec2(atan(sin(lon - 1.2), cos(lon - 1.2)), lat * 1.6)) / .55));
  float w = lat + .05 * N3(d * .7 + .3); float band = exp(-sq(w / (.13 + .12 * core))) ;
  float cl = .55 + .8 * N3(d * 1.1) + .6 * N3(d * 2.7 + .2) + .4 * N3(d * 6.1 + .5);
  float dust = smoothstep(-.05, .55, N3(d * vec3(1.3, 2.4, 1.3) + .7) + .55 * N3(d * vec3(3.1, 5., 3.1) + .1) + .3 * N3(d * 8.3) + .35 * exp(-sq(w / .05)) - .12) * exp(-sq(w / .15));
  float L = band * max(.0, cl) * (.35 + 1.5 * core) * (1. - .88 * dust);
  vec3 col = mix(vec3(.62, .74, 1.), vec3(1., .83, .62), sat(core * 1.1 + .25 * dust)) * L;
  float neb = smoothstep(.45, .8, N3(d * 3.7 + .9) + .3 * N3(d * 9. + .4)) * band; col += vec3(.9, .22, .30) * neb * .22;
  o = vec4(sqrt(sat(col * .6)), 1.);
}`;

const MOON = /* glsl */ `${COMMON}
uniform sampler3D uNoise, uNoiseV; in vec2 vUv; out vec4 o;
#define N3(p) textureLod(uNoiseV, p, 0.).r
void main() {
  vec2 p = (vUv * 2. - 1.) * 1.04; float r2 = dot(p, p); if (r2 > 1.) { o = vec4(0.); return; }
  vec3 n = vec3(p, sqrt(1. - r2)); float h = 0., al = .78;
  float maria = smoothstep(.0, .42, N3(n * .23 + vec3(.13, .52, .1)) + .3 * N3(n * .8 + .3) + .12 * N3(n * 2.1)); al -= .42 * maria;
  for (int k = 0; k < 4; k++) { float f = 3.2 * pow(2.05, float(k)); vec3 q = n * f; ivec3 c = ivec3(floor(q)); 
    for (int i = 0; i < 27; i++) { ivec3 g = c + ivec3(i % 3 - 1, (i / 3) % 3 - 1, i / 9 - 1); vec3 rn = hash3(g + k * 31), pt = normalize((vec3(g) + rn)); float rad = (.12 + .3 * rn.x) / f, d = length(n - pt) / rad;
      if (d < 2.2 && rn.y > .55) { float rim = exp(-sq((d - 1.) * 4.)), bowl = 1. - smoothstep(.6, 1., d); al += (.10 * rim - .10 * bowl + (rn.z > .93 ? .16 * exp(-d * 1.1) : 0.)) * (1. - .4 * float(k) / 4.); } } }
  al += .08 * N3(n * 3.3) + .05 * N3(n * 7.);
  o = vec4(vec3(1., .965, .91) * sat(al), 1. - smoothstep(.985, 1., r2));
}`;

/** The runtime sky. skyDome() leaves out the sun, moon and stars (those are lights or far too small). */
export const SKY = /* glsl */ `${DOME}
uniform sampler2D uSkyS, uSkyM, uCldA, uCldB, uPanoN, uPanoC, uPanoH, uGal, uMoonT; uniform sampler3D uNoise, uNoiseV;
uniform vec3 uSunDir, uMoonDir, uSunTop, uMoonTop, uCldCol, uSunG, uMoonG, uHorizonAmb; uniform float uCldMix, uNight, uSkyT, uStarPx; uniform mat3 uStarRot;
vec3 skyLut(sampler2D L, vec3 d, vec3 s) {
  float el = asin(clamp(d.y, 0., 1.)), c = dot(d.xz, s.xz) / max(1e-5, length(d.xz) * length(s.xz)); vec2 sz = vec2(textureSize(L, 0));
  vec2 uv = vec2(sqrt(acos(clamp(c, -1., 1.)) / PI), sqrt(el / (PI * .5))); return texture(L, (uv * (sz - 1.) + .5) / sz).rgb;
}
vec3 airOnly(vec3 d) { return skyLut(uSkyS, d, uSunDir) * uSunTop + skyLut(uSkyM, d, uMoonDir) * uMoonTop + uHorizonAmb * (1.6 - .9 * sat(d.y * 3.)); }
vec3 stars(vec3 d) {
  vec3 s = uStarRot * d; vec3 c = vec3(0.);
  // Milky Way
  vec2 g = vec2(atan(s.z, s.x) / TAU, asin(clamp(s.y, -1., 1.)) / PI + .5); vec3 m = textureLod(uGal, vec2(fract(g.x), g.y), 0.).rgb; c += m * m * .0125;
  // two layers of stars on the faces of a cube
  vec3 a = abs(s); vec2 q; int f; if (a.x > a.y && a.x > a.z) { q = s.yz / a.x; f = s.x > 0. ? 0 : 1; } else if (a.y > a.z) { q = s.xz / a.y; f = s.y > 0. ? 2 : 3; } else { q = s.xy / a.z; f = s.z > 0. ? 4 : 5; }
  for (int l = 0; l < 2; l++) {
    float n = l == 0 ? 26. : 74.; vec2 p = (q * .5 + .5) * n; ivec2 id = ivec2(floor(p)); vec3 h = hash3(ivec3(id, f + l * 9)), h2 = hash3(ivec3(id, f + l * 9 + 50)); if (h2.x > (l == 0 ? .5 : .62)) continue;
    vec2 e = (fract(p) - (.2 + .6 * h.xy)) * 2. / n; e /= (1. + dot(q, q)) * .72; // roughly even angles over a face
    float mag = pow(h.z, l == 0 ? 11. : 5.) * (l == 0 ? 1.6 : .15) + (l == 0 ? .012 : .005), px = uStarPx * (.75 + .5 * sqrt(mag)), w = exp(-dot(e, e) / (px * px));
    float tw = 1. + .35 * sin(uSkyT * (5. + 9. * h2.y) + h2.z * 90.) * (1. - sat(d.y * 1.4)); vec3 tint = mix(vec3(1., .72, .48), vec3(.62, .76, 1.), smoothstep(.15, .7, h2.y));
    c += tint * mag * w * tw * .34 * (.0000012 / (px * px));
  }
  return c * smoothstep(.0, .22, d.y);
}
vec4 cloudAt(vec3 d) { vec2 uv = domeUv(d); return mix(texture(uCldA, uv), texture(uCldB, uv), uCldMix); }
float over(vec4 h, vec3 l) { // does the land round a spot hide this light?
  vec2 q = l.xz / max(1e-4, length(l.xz)), w = q * q; float t = (q.x > 0. ? h.x : h.z) * w.x + (q.y > 0. ? h.y : h.w) * w.y, s = l.y / max(1e-4, length(l.xz)); return smoothstep(-.05, .05, s - t * .9);
}
vec3 mountains(vec3 d, vec3 air, vec3 zen, inout float seen) {
  float el = asin(d.y); if (el > PANO_TOP) return vec3(0.);
  vec2 uv = vec2(atan(d.z, d.x) / TAU, (el + .004) / (PANO_TOP + .004)), gx = vec2(uPanoPx.x, 0.) * .8, gy = vec2(0., uPanoPx.y) * .8; uv.x = fract(uv.x); vec4 c = textureGrad(uPanoC, uv, gx, gy); if (c.a < .01) return vec3(0.);
  vec4 nq = textureGrad(uPanoN, uv, gx, gy) / c.a, hz = textureGrad(uPanoH, uv, gx, gy) / c.a; vec3 n = normalize(nq.xyz * 2. - 1.); float dist = c.r / c.a * 20., hgt = c.g / c.a * 2.4, tone = c.b / c.a, snow = nq.a;
  float det = textureLod(uNoiseV, vec3(uv.x * 210., el * 40., .4), 0.).r + .6 * textureLod(uNoiseV, vec3(uv.x * 570., el * 110., .7), 0.).r; n = normalize(n + .28 * vec3(det, det * .5, -det));
  vec3 rock = mix(vec3(.13, .128, .13), vec3(.30, .27, .235), sat(tone + .25 * det)), wood = mix(vec3(.022, .036, .020), vec3(.075, .085, .040), sat(.35 + .5 * det + .3 * hgt)); float up = smoothstep(.30, .62, hgt + .10 * det + (1. - n.y) * .55 - .14);
  vec3 al = mix(mix(wood, rock, up), vec3(.84, .87, .92), snow * (.92 + .08 * det)); float ao = .42 + .58 * sat(tone * 1.1);
  float low = 1. - exp(-max(0., hgt) * 1.7); vec3 sg = uSunG * mix(vec3(.72, .60, .50), vec3(1.10, 1.02, .98), low); // the tops catch a clearer light
  vec3 E = sg * sat(dot(n, uSunDir)) * over(hz, uSunDir) + uMoonG * sat(dot(n, uMoonDir)) * over(hz, uMoonDir) + (zen * (.55 + .45 * n.y) + air * .22) * PI * ao;
  float mist = exp(-max(0., el) * 95.) * (.75 + .5 * textureLod(uNoiseV, vec3(uv.x * 7. + uSkyT * .0006, el * 18., .15), 0.).r); float haze = 1. - exp(-dist / 40.) * (1. - sat(mist) * .92);
  seen = sat(c.a); return mix(al * E / PI, air, haze) * seen;
}
vec3 skyBody(vec3 d, bool small) {
  d.y = max(d.y, 1e-4); vec3 air = airOnly(d), col = air, zen = airOnly(vec3(uSunDir.x * .3, .94, uSunDir.z * .3)) * 1.15;
  vec4 cl = cloudAt(d);
  if (small) {
    if (uNight > .003) col += stars(d) * uNight;
    float cm = dot(d, uMoonDir), rm = ${Math.cos(0.0112).toFixed(8)};
    if (cm > rm && uMoonDir.y > -.05) { vec3 ux = normalize(cross(vec3(0., 1., 0.), uMoonDir)), uy = cross(uMoonDir, ux); vec2 p = vec2(dot(d, ux), dot(d, uy)) / ${Math.sin(0.0112).toFixed(8)}; vec4 t = texture(uMoonT, rot2(-.35) * p * .5 / 1.04 + .5); float r2 = dot(p, p); vec3 n = vec3(p, sqrt(max(0., 1. - r2))); float ph = smoothstep(-.03, .3, dot(n, normalize(vec3(-.55, .28, .85)))); col = mix(col, air + t.rgb * uMoonG * 26. * ph, t.a * (1. - smoothstep(.96, 1., r2))); }
    #ifndef NOSUN
    float cs = dot(d, uSunDir), a = acos(min(1., cs)) / .0062; if (a < 1.6) { float disc = 1. - smoothstep(.94, 1.06, a); col += disc * (1. - .55 * (1. - sqrt(max(0., 1. - a * a)))) * uSunG * 5200.; }
    #endif
  }
  // clouds, hazed by the air in front of them
  float hz = 1. - exp(-cl.a / 46.); vec3 cc = uCldCol * cl.r + zen * cl.g * 1.25; float op = 1. - cl.b; col = mix(col, mix(cc / max(op, .02), air, hz), op * smoothstep(0., .012, d.y));
  float seen = 0.; vec3 m = mountains(d, airOnly(vec3(d.x, max(.012, d.y * .5), d.z)), zen, seen); col = col * (1. - seen) + m;
  // thin mist lying on the far water
  return col;
}
`;
export const SKY_DEFS = { PANO_TOP };

/** Fills in the sky behind the stones (and, mirrored, in the lake). */
export const SKYFILL = /* glsl */ `${COMMON}${VIEW}
uniform vec2 uPanoPx; uniform sampler2D uDepth;
${SKY}
in vec2 vUv; out vec4 o;
void main() {
  if (texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r < 1.) discard;
  vec3 d = normalize(viewRay(vUv)); if (d.y < -.004) { o = vec4(0., 0., 0., 1.); return; } o = vec4(min(skyBody(d, true), vec3(6e3)), 1.);
}`;

const DOMEPASS = /* glsl */ `${COMMON}
uniform vec2 uPanoPx;
${SKY}
in vec2 vUv; out vec4 o;
void main() { vec3 d = domeDir(vUv); vec2 p = vUv * 2. - 1.; float r2 = dot(p, p); if (r2 > 1.) { p /= r2; d = domeDir(p * .5 + .5); } o = vec4(min(skyBody(normalize(d), false), vec3(500.)), 1.); }`;

// ---------------------------------------------------------------- numbers the main thread needs too

/** Colour of sun or moon light after passing through the air (1 = none lost). */
export function airTransmittance(h: number, mu: number): [number, number, number] {
  const r = RG + h, L = Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT))), od = [0, 0, 0], N = 60;
  const dip = -Math.sqrt(Math.max(0, 1 - (RG / r) ** 2)), k = Math.min(1, Math.max(0, (mu - dip + 0.0046) / 0.0092)), vis = k * k * (3 - 2 * k);
  if (vis <= 0) return [0, 0, 0];
  let t0 = 0;
  for (let i = 1; i <= N; i++) {
    const t1 = L * (i / N) ** 2, dt = t1 - t0, t = t0 + dt / 2; t0 = t1;
    const a = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG), dR = Math.exp(-a / 8), dM = Math.exp(-a / 1.2), dO = Math.max(0, 1 - Math.abs(a - 25) / 15);
    for (let c = 0; c < 3; c++) od[c] += (BR[c] * dR + BMX * dM + BO[c] * dO) * dt;
  }
  return od.map((x) => Math.exp(-x) * vis) as [number, number, number];
}

export interface SkyOpts { dome: number; clouds: number; steps: number; pano: [number, number]; mesh: [number, number]; tiles: number }

export class Sky {
  readonly u: U;
  readonly dome: THREE.WebGLRenderTarget;
  private trans = makeRT(256, 64); private multi = makeRT(32, 32);
  private vS = makeRT(192, 108); private vM = makeRT(96, 54);
  private cl: THREE.WebGLRenderTarget[]; private pSky: Pass; private pCloud: Pass; private pDome: Pass;
  private pano: THREE.WebGLRenderTarget; private gal: THREE.WebGLRenderTarget; private moonT: THREE.WebGLRenderTarget;
  private tile = 0; private keyT = -1e9; private span = 5;
  readonly sunG = new THREE.Vector3(); readonly moonG = new THREE.Vector3();
  constructor(private r: THREE.WebGLRenderer, noise: Noise, private o: SkyOpts) {
    this.dome = makeRT(o.dome, o.dome, { mips: true });
    this.cl = [0, 1, 2].map(() => makeRT(o.clouds, o.clouds));
    this.pano = bakePeaks(r, noise, o.pano[0], o.pano[1], o.mesh[0], o.mesh[1], o.pano[0] > 4096);
    this.gal = makeRT(1024, 512, { type: THREE.UnsignedByteType }); this.moonT = makeRT(256, 256, { type: THREE.UnsignedByteType, mips: true });
    const n = { value: noise.v }, tr = { value: this.trans.texture };
    new Pass(TRANS, {}).render(r, this.trans);
    new Pass(MULTI, { uTrans: tr }).render(r, this.multi);
    new Pass(GALAXY, { uNoiseV: n }).render(r, this.gal);
    new Pass(MOON, { uNoiseV: n }).render(r, this.moonT);
    this.pSky = new Pass(SKYVIEW, { uTrans: tr, uMulti: { value: this.multi.texture }, uL: { value: new THREE.Vector3(1, 0, 0) }, uSize: { value: new THREE.Vector2() } }, { name: 'sky-lut' });
    this.pCloud = new Pass(CLOUDS, { uNoiseV: n, uL: { value: new THREE.Vector3(0, 1, 0) }, uT: { value: 0 }, uCover: { value: -0.12 }, uSize: { value: new THREE.Vector2(o.clouds, o.clouds) } }, { defines: { STEPS: o.steps }, name: 'clouds' });
    this.u = {
      uNoiseV: n, uSkyS: { value: this.vS.texture }, uSkyM: { value: this.vM.texture }, uCldA: { value: this.cl[0].texture }, uCldB: { value: this.cl[1].texture }, uCldMix: { value: 0 },
      uPanoN: { value: this.pano.textures[0] }, uPanoC: { value: this.pano.textures[1] }, uPanoH: { value: this.pano.textures[2] }, uGal: { value: this.gal.texture }, uMoonT: { value: this.moonT.texture },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uMoonDir: { value: new THREE.Vector3(-1, 0, 0) }, uSunTop: { value: new THREE.Vector3() }, uMoonTop: { value: new THREE.Vector3() },
      uCldCol: { value: new THREE.Vector3() }, uSunG: { value: this.sunG }, uMoonG: { value: this.moonG }, uHorizonAmb: { value: new THREE.Vector3(0.00035, 0.00055, 0.00105) },
      uNight: { value: 0 }, uSkyT: { value: 0 }, uStarRot: { value: new THREE.Matrix3() }, uDome: { value: this.dome.texture },
    };
    this.pDome = new Pass(DOMEPASS, { ...this.u, uStarPx: { value: 0.002 }, uPanoPx: { value: new THREE.Vector2(1 / 400, 1 / 40) } }, { defines: SKY_DEFS, name: 'dome' });
  }
  /** Where the sun and moon will be `dt` seconds from now (clouds are drawn ahead of time). */
  ahead: (dt: number, sun: THREE.Vector3, moon: THREE.Vector3) => void = (_dt, s, m) => { s.copy(this.u.uSunDir.value); m.copy(this.u.uMoonDir.value); };
  private s2 = new THREE.Vector3(); private m2 = new THREE.Vector3();
  /** Time has jumped: draw the clouds afresh. */
  jump() { this.keyT = -1e9; }
  private drawTiles(target: THREE.WebGLRenderTarget, from: number, to: number) {
    const r = this.r, n = this.o.tiles, w = this.o.clouds / n;
    target.scissorTest = true; target.viewport.set(0, 0, this.o.clouds, this.o.clouds);
    for (let k = from; k < to; k++) { target.scissor.set((k % n) * w, Math.floor(k / n) * w, w, w); this.pCloud.render(r, target); }
    target.scissorTest = false;
  }
  /** Fill both cloud keyframes at once (start, or a jump in time). */
  restart(t: number) {
    const n = this.o.tiles * this.o.tiles;
    this.setCloudLight(t, t); this.drawTiles(this.cl[0], 0, n);
    this.setCloudLight(t + this.span, t); this.drawTiles(this.cl[1], 0, n);
    this.keyT = t; this.tile = 0; this.setCloudLight(t + this.span * 2, t);
  }
  private setCloudLight(at: number, now: number) {
    const u = this.pCloud.mat.uniforms; u.uT.value = at; this.ahead(at - now, this.s2, this.m2);
    (u.uL.value as THREE.Vector3).copy(this.s2.y > -0.065 ? this.s2 : this.m2);
  }
  /** `t` is a clock that never jumps. Sun and moon brightness are given above the air. */
  update(t: number, sun: THREE.Vector3, moon: THREE.Vector3, sunE: number, moonE: THREE.Vector3, dayFrac: number) {
    const u = this.u, r = this.r;
    u.uSunDir.value.copy(sun); u.uMoonDir.value.copy(moon); u.uSkyT.value = t;
    const tw = Math.min(1, Math.max(0, (0.035 - sun.y) / 0.1)); // after sunset the air turns blue rather than mauve
    u.uSunTop.value.set(1 - 0.30 * tw, 1 + 0.02 * tw, 1 + 0.26 * tw).multiplyScalar(sunE); u.uMoonTop.value.copy(moonE);
    const s = airTransmittance(ALT, sun.y), m = airTransmittance(ALT, moon.y); this.sunG.set(s[0], s[1], s[2]).multiplyScalar(sunE); this.moonG.set(m[0], m[1], m[2]).multiply(moonE);
    const sunLit = sun.y > -0.065, c = airTransmittance(4.5, (sunLit ? sun : moon).y + 0.012); u.uCldCol.value.set(c[0], c[1], c[2]).multiply(sunLit ? u.uSunTop.value : moonE).multiplyScalar(1 / (4 * Math.PI) * 1.15);
    u.uNight.value = 1 - Math.min(1, Math.max(0, (sun.y + 0.2) / 0.14));
    const a = -dayFrac * 0.35 + 0.9, tilt = 0.95; // the stars wheel slowly about a tilted pole
    (u.uStarRot.value as THREE.Matrix3).setFromMatrix4(new THREE.Matrix4().makeRotationX(tilt).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 0.64, -0.77), a)));
    const lut = (rt: THREE.WebGLRenderTarget, l: THREE.Vector3) => { const p = this.pSky.mat.uniforms; p.uL.value.copy(l); p.uSize.value.set(rt.width, rt.height); this.pSky.render(r, rt); };
    lut(this.vS, sun); lut(this.vM, moon);
    // clouds: the next keyframe a few tiles at a time
    const total = this.o.tiles * this.o.tiles, f = (t - this.keyT) / this.span;
    if (f < 0 || f > 2.5) this.restart(t);
    else {
      const want = Math.min(total, Math.ceil(f * total * 1.04));
      if (this.tile < want) { this.drawTiles(this.cl[2], this.tile, want); this.tile = want; }
      if (f >= 1 && this.tile >= total) { this.cl.push(this.cl.shift()!); this.keyT += this.span; this.tile = 0; this.setCloudLight(this.keyT + this.span * 2, t); }
    }
    u.uCldA.value = this.cl[0].texture; u.uCldB.value = this.cl[1].texture; u.uCldMix.value = Math.min(1, Math.max(0, (t - this.keyT) / this.span));
    this.pDome.render(r, this.dome);
  }
}
