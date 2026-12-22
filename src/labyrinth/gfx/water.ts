// The lake: reflections from the mirrored view, bent by waves and ripples; the floor seen through it; sun
// glitter; foam by day and, at night, water that glows where it is stirred. Also the little sun itself.
import { COMMON, DOME } from './chunks';
import { HMAP, ORB, RIP_TILE, SHADOW1, SPAN } from './field';
import { SIG } from './light';
import { EXPOSE } from './post';
import { VIEW } from './view';

const S = SPAN.toFixed(1), T = RIP_TILE.toFixed(1);

/** What the little sun looks like along a ray: a boiling surface, and a thin corona round it. */
export const ORBLOOK = /* glsl */ `
uniform vec3 uOrbLum; uniform float uOrbT;
#ifdef BOIL
uniform sampler2D uMeter;
#endif
vec3 orbLook(vec3 ro, vec3 rd, float tmax, float blur, float cover) {
  vec3 c = uOrb.xyz - ro; float t = dot(c, rd), R = uOrb.w; if (t < 0. || t - R > tmax) return vec3(0.);
  float b = length(c - rd * t), px = max(blur * t, uPxAng * t), soft = clamp(px / R, .02, 4.); vec3 col = vec3(0.);
  float disc = blur < 0. ? 0. : (1. - smoothstep(R - px, R + px, b)) / (1. + soft * soft);
  if (disc > 0.) { vec3 n = normalize(rd * (t - sqrt(max(0., R * R - b * b))) - c); float mu = sqrt(max(0., 1. - sq(b / R))), g = 1.;
    #ifdef BOIL
    vec3 q = n * .62 + vec3(0., uOrbT * .018, 0.); vec3 wq = q + .10 * textureLod(uNoise, q * .8 + uOrbT * .021, 0.).xyz; g = .62 + .75 * abs(textureLod(uNoiseV, wq * 1.3, 0.).r) + .5 * textureLod(uNoiseV, wq * 3.1 - uOrbT * .03, 0.).r; g = clamp(g, .25, 1.8);
    // seen directly it would be a flat white disc; drawn just inside what the picture can hold, its surface shows
    col += mix(vec3(9., 3.6, .85), vec3(19., 12.6, 6.4), mu * mu) * pow(g, 1.7) / expose(texelFetch(uMeter, ivec2(0), 0).r) * disc * min(1., luma(uOrbLum) * .05);
    #else
    col += uOrbLum * mix(vec3(1.), vec3(1., .80, .52), 1. - mu) * (.42 + .58 * mu) * g * disc;
    #endif
  }
  float h = max(0., b - R * .9) / R, fade = smoothstep(-.3, .5, tmax - t) ; col += uOrbLum * vec3(1., .62, .30) * (.050 * exp(-h * 5.) + .0065 / (.35 + h * h * 1.6)) * fade * cover * exp(-h * .35);
  return col;
}`;

export const WATER = /* glsl */ `${COMMON}${VIEW}${DOME}${HMAP}${SHADOW1}${ORB}
${SIG}
uniform sampler3D uNoise, uNoiseV; uniform sampler2D uLit, uDepth, uMir, uMirD, uWave, uRip, uDome;
uniform mat4 uVP, uMirVP; uniform float uTime, uFrame, uWaveMix, uWind, uBio, uLakeLod; uniform vec3 uDeep;
${ORBLOOK}
in vec2 vUv; out vec4 o;
float simH(vec2 xz) { vec4 s = textureLod(uWave, xz / ${S} + .5, 0.); return mix(s.g, s.r, uWaveMix); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); float d = texelFetch(uDepth, px, 0).r; vec3 ray = viewRay(vUv), base = texelFetch(uLit, px, 0).rgb; float len = length(ray); vec3 rd = ray / len;
  float zs = d < 1. ? linZ(d) : 1e7; o = vec4(base, 1.);
  if (ray.y > -1e-5) return;
  float zw = -uCam.y / ray.y; if (zw - .35 / -ray.y > zs) return;
  // where the ray meets the moving surface
  vec2 xz = uCam.xz + ray.xz * zw; bool near = max(abs(xz.x), abs(xz.y)) < ${(SPAN / 2 - 0.5).toFixed(1)}; float h = 0.;
  if (near) { h = simH(xz); zw = -(uCam.y - h) / ray.y; xz = uCam.xz + ray.xz * zw; h = simH(xz); zw = -(uCam.y - h) / ray.y; }
  if (zw >= zs) return;
  vec3 P = uCam + ray * zw; float dist = zw * len;
  // slope: the simulated waves, plus wind ripples (stronger in drifting patches, weak between the walls)
  vec2 g = vec2(0.); vec4 sim = vec4(0.); float inside = 0.;
  if (near) { const float e = ${S} / float(MAPN); g = vec2(simH(P.xz - vec2(e, 0.)) - simH(P.xz + vec2(e, 0.)), simH(P.xz - vec2(0., e)) - simH(P.xz + vec2(0., e))) / (2. * e); sim = textureLod(uWave, P.xz / ${S} + .5, 0.); inside = 1. - smoothstep(26., 34., length(P.xz)); }
  float paws = textureLod(uNoiseV, vec3(P.xz / 260. + uTime * .0012, .3), 0.).r + .6 * textureLod(uNoiseV, vec3(P.zx / 74. - uTime * .003, .6), 0.).r; float wind = uWind * (.45 + .75 * smoothstep(-.35, .55, paws)) * mix(1., .5, inside);
  vec2 u1 = P.xz / ${T}, u2 = mat2(.83, .56, -.56, .83) * P.xz / ${(RIP_TILE * 2.63).toFixed(3)} + .37; vec4 r1 = texture(uRip, u1), r2 = texture(uRip, u2); vec2 s2 = r2.gb * mat2(.83, .56, -.56, .83);
  g -= (r1.gb * .62 + s2 * .95) * wind; float var = (max(0., r1.a - dot(r1.gb, r1.gb)) * .38 + max(0., r2.a - dot(r2.gb, r2.gb)) * .9) * wind * wind + 2e-7;
  float jit = ign(gl_FragCoord.xy, mod(uFrame, 64.)), j2 = fract(jit * 7.31 + .37); vec3 N = normalize(vec3(g.x, 1., g.y)); float nv = max(.01, dot(N, -rd));
  float glz = max(nv, .01); if (dot(N, -rd) < .02) { N = normalize(N - rd * (.02 - dot(N, -rd))); }
  float F = .02 + .98 * pow5(1. - max(nv, sqrt(var) * .8)); F /= 1. + 6. * var * 10.;
  // reflection: two taps with the ripples too small to see spread at random, evened out over time
  vec3 refl = vec3(0.); vec4 m0 = uMirVP * vec4(P.x, 0., P.z, 1.); float zr = linZ(textureLod(uMirD, m0.xy / m0.w * .5 + .5, 0.).r), far = zr > 850. ? 400. : max(.05, (zr - zw) * len), sg = sqrt(var); vec3 R0 = reflect(rd, N); R0.y = max(R0.y, .004);
  for (int i = 0; i < REFL; i++) {
    float a = (float(i) + jit) / float(REFL) * TAU, rr = sg * sqrt(-2. * log(max(1e-3, fract(j2 + float(i) * .618)))); vec3 n = normalize(N + vec3(cos(a), 0., sin(a)) * min(rr, .25)), R = reflect(rd, n); R.y = max(R.y, .004);
    vec3 Q = P + normalize(R) * far; vec4 c = uMirVP * vec4(Q, 1.); vec2 uv = c.xy / c.w * .5 + .5, m = abs(uv - .5) * 2.; float edge = c.w < 0. ? 1. : smoothstep(.93, .998, max(m.x, m.y)); vec3 s = textureLod(uMir, clamp(uv, .002, .998), 0.).rgb;
    if (edge > 0.) s = mix(s, textureLod(uDome, domeUv(normalize(vec3(R.x, max(R.y, .05), R.z))), 2.).rgb * (far < 100. ? .35 : 1.), edge);
    refl += s;
  }
  refl /= float(REFL);
  // light on the surface itself
  float sh = near ? shadow1(vec3(P.x, .03, P.z) + vec3(uKeyDir.x, 0., uKeyDir.z) * (jit - .5) * .10) : 1.;
  if (uKeyCol.g > 0. && uSunSpec > 0.) { vec3 H = normalize(uKeyDir - rd); float nh = dot(N, H), a2 = max(2. * var, 9e-6), t = (1. - nh * nh) / (nh * nh); vec2 sl = -H.xz / H.y - g; float D = exp(-dot(sl, sl) / a2) / (PI * a2) / pow(H.y, 4.); float vh = max(dot(H, -rd), .02); refl += min(uKeyCol * sh * uSunSpec * D * (.02 + .98 * pow5(1. - vh)) / max(.02, 4. * nv) / max(F, .02), vec3(2600.)); }
  vec3 orb = vec3(0.); float ov = 0.;
  if (uOrbCol.r > 0.) { ov = orbVis1(vec3(P.x, .04, P.z)); if (ov > 0.) { // in the water it is a path of light broken up by the ripples, not a second disc
      vec3 D = uOrb.xyz - P; float od = length(D), sn = max(.07, -rd.y), rs = .5 * uOrb.w / od; vec3 H = normalize(D / od - rd); vec2 sl = -H.xz / max(H.y, .05) - g + r1.gb * .42 + s2 * .30, w = normalize(rd.xz + 1e-5); float sv = dot(sl, w), sh2 = dot(sl, vec2(-w.y, w.x)), av = 2. * var + rs * rs + .0016, ah = 2. * var + sq(rs / sn) * .55 + .0009;
      float k = min(1., 1.25 * rs * rs / sn / sqrt(av * ah)); orb = uOrbLum * mix(vec3(1., .74, .46), vec3(1.), k) * (k * exp(-sv * sv / av - sh2 * sh2 / ah) + .16 * k * exp(-sv * sv / (av * 7.) - sh2 * sh2 / (ah * 3.))) * ov + orbLook(P, R0, 1e5, -1., .8) * ov; refl += orb; } }
  // through the surface
  vec3 amb = textureLod(uDome, vec2(.5), uLakeLod).rgb, up = uKeyCol * max(0., uKeyDir.y) * sh * .32 + amb * 2.2; if (ov > 0.) { vec3 D = uOrb.xyz - P; float r2 = dot(D, D); up += uOrbCol * ov / (r2 + .3) * .32 * D.y / sqrt(r2 + .01); }
  float wl = max(0., zs - zw) * len; vec3 Rr = refract(rd, N, .75); vec3 body = base; float path = wl;
  if (d < 1.) { float deep = max(0., -(uCam.y + ray.y * zs)); vec3 Q = P + Rr * min(min(deep / max(.15, -Rr.y), wl), 2.5); vec4 c = uVP * vec4(Q, 1.); vec2 uv = c.xy / c.w * .5 + .5, ed = min(vUv, 1. - vUv); uv = mix(vUv, uv, smoothstep(0., .10, min(ed.x, ed.y))); ivec2 q = ivec2(clamp(uv, 0., .9999) * uRes.xy); float dq = texelFetch(uDepth, q, 0).r; float zq = linZ(dq); vec3 rq = viewRay((vec2(q) + .5) * uRes.zw); if (dq < 1. && uCam.y + rq.y * zq < .015 && zq > zw) { body = texelFetch(uLit, q, 0).rgb; path = max(0., zq - zw) * len; } }
  else body = vec3(0.);
  vec3 tr = exp(-SIG * path * 1.15), scat = uDeep * up * (1. - exp(-(SIG + .55) * path));
  vec3 col = (body * tr + scat) * (1. - F) + refl * F;
  if (near) {
    // foam and bubbles where stones have churned the water
    float nl = log2(dist * uPxAng * 64. / sqrt(max(nv, .1))), n1 = textureLod(uNoiseV, vec3(P.xz * .55, uTime * .03), nl - .86).r, n2 = textureLod(uNoiseV, vec3(mat2(.80, .60, -.60, .80) * P.xz * 1.35 + .3, uTime * .05), nl + .43).r, n3 = textureLod(uNoiseV, vec3(mat2(.47, .883, -.883, .47) * P.xz * 3.7, uTime * .06), nl + 1.89).r;
    // thick foam covers everything; as it thins it opens into lace, then threads
    float fa = sat(sim.a), web = abs(n1 * .5 + n2 * .8 + n3 * .45), th0 = fa * (.07 + .60 * fa), fo = (1. - smoothstep(th0 - .05, th0 + .05, web)) * sat(fa * 3.2);
    vec3 fl = (up * 1.4 + uKeyCol * sh * .06) * (1. + n3 * .5); col = mix(col, .80 * mix(vec3(luma(fl)), fl, .5), fo * mix(.42, .82, sat(fa * 1.5 - web * 1.6)));
    // stirred water glows at night
    if (uBio > 0.) { float e = sim.b, w = sat(length(g) * 7.), cell = 38.; vec2 gp = P.xz * cell, gi = floor(gp); vec3 hh = hash3(ivec3(ivec2(gi), 5));
      vec2 wp = P.xz + vec2(n1, n2) * .22; float th = abs(textureLod(uNoiseV, vec3(wp * .85, uTime * .035), nl - .7).r + .45 * textureLod(uNoiseV, vec3(wp * 2.7, uTime * .06 + .5), nl + .9).r); th = pow(1. - sat(th * 2.1), 6.); // fine threads, as if stirred with a stick
      float sp = smoothstep(.93, 1., hh.x) * (1. - smoothstep(.06, .34, length(gp - gi - .25 - .5 * hh.yz))) * (.4 + .6 * sin(uTime * (3. + 5. * hh.y) + hh.z * 40.));
      float gl = e * sqrt(e) * (.05 + .55 * th + .40 * w * w) + max(0., sp) * e * 2.6; col += uBio * gl * mix(vec3(.012, .26, .60), vec3(.13, .86, .80), sat(e * th * 1.4 + .2 * w)); }
  }
  // far water fades into the air above the horizon
  float hz = 1. - exp(-max(0., dist - 60.) / 2600.); vec3 hd = normalize(vec3(rd.x, .012, rd.z)); col = mix(col, textureLod(uDome, domeUv(hd), 1.).rgb, hz);
  o = vec4(min(col, vec3(4e3)), 1.);
}`.replace('uniform vec3 uDeep;', 'uniform vec3 uDeep; uniform float uSunSpec;');

/** Mist and dust in the air, lit by whatever gets between the walls. Half size; rgb = light, a = what shows through. */
export const FOG = /* glsl */ `${COMMON}${VIEW}${DOME}${SHADOW1}${ORB}
uniform sampler3D uNoise, uNoiseV; uniform sampler2D uDepth, uDome; uniform float uFrame, uTime, uLakeLod; uniform vec4 uMist; // low mist, its height, haze, patchiness
in vec2 vUv; out vec4 o;
float hg(float c, float g) { return (1. - g * g) / (4. * PI * pow(1. + g * g - 2. * g * c, 1.5)); }
float dens(vec3 p) {
  float y = max(p.y, 0.), low = exp(-y / uMist.y), r = length(p.xz);
  if (low > .02) { float n = textureLod(uNoiseV, vec3(p.x * .034 + uTime * .0045, p.y * .10 - uTime * .004, p.z * .034), 0.).r + .5 * textureLod(uNoiseV, vec3(p.x * .11 - uTime * .006, p.y * .22, p.z * .11 + uTime * .008), 0.).r; low *= max(0., 1. + uMist.w * n * 1.7); }
  return uMist.x * low * (.55 + .45 * smoothstep(14., 40., r)) + uMist.z * exp(-y / 22.);
}
void main() {
  ivec2 p = min(ivec2(gl_FragCoord.xy * uFogK), ivec2(uRes.xy) - 1); float d = texelFetch(uDepth, p, 0).r; vec2 uv = (vec2(p) + .5) * uRes.zw; vec3 ray = viewRay(uv); float len = length(ray); vec3 rd = ray / len;
  float z = d < 1. ? linZ(d) : 1e6; if (ray.y < 0.) z = min(z, -uCam.y / ray.y); float tm = min(z * len, 170.), jit = ign(gl_FragCoord.xy, mod(uFrame, 64.));
  vec3 L = vec3(0.); float T = 1., t0 = 0., c = dot(rd, uKeyDir), ph = mix(hg(c, .76), hg(c, .12), .42); vec3 amb = textureLod(uDome, vec2(.5), uLakeLod).rgb * .55 + textureLod(uDome, domeUv(normalize(vec3(rd.x, .25, rd.z))), uLakeLod - 1.).rgb * .45;
  for (int i = 0; i < FOGN; i++) { float u = (float(i) + 1.) / float(FOGN), t1 = tm * u * sqrt(u), dt = t1 - t0, t = t0 + dt * jit; t0 = t1; vec3 q = uCam + rd * t; float s = dens(q); if (s < 1e-5) continue; float a = exp(-s * dt), sh = shadow1(q); L += T * (1. - a) * (uKeyCol * ph * sh + amb); T *= a; }
  if (uOrbCol.r > 0.) { // samples crowd round the little sun, wherever it is along the ray
    vec3 c0 = uOrb.xyz - uCam; float b = dot(c0, rd), D = sqrt(max(.02, dot(c0, c0) - b * b)), a0 = atan(-b, D), a1 = atan(tm - b, D); vec3 S = vec3(0.);
    for (int i = 0; i < FOGO; i++) { float an = mix(a0, a1, (float(i) + fract(jit * 3.7 + .2)) / float(FOGO)), t = b + D * tan(an); vec3 q = uCam + rd * t; float r2 = D * D + sq(t - b), s = dens(q) + .0022; float cs = dot(normalize(uOrb.xyz - q), rd); S += uOrbCol * s * mix(hg(cs, .45), 1. / (4. * PI), .5) * orbVis1(q) * (r2 / (r2 + .12)) * exp(-(uMist.x * .25 + uMist.z) * t); }
    L += S * (a1 - a0) / D / float(FOGO); }
  o = vec4(L, T);
}`;

/** Lays the mist over the picture and puts the little sun in it. */
export const AIR = /* glsl */ `${COMMON}${VIEW}${EXPOSE}
uniform vec4 uOrb; uniform vec3 uOrbCol; uniform sampler3D uNoise, uNoiseV; uniform sampler2D uCol, uDepth, uFog; uniform float uFrame;
#define BOIL
${ORBLOOK}
in vec2 vUv; out vec4 o;
float front(ivec2 p) { float d = texelFetch(uDepth, p, 0).r; vec3 ray = viewRay((vec2(p) + .5) * uRes.zw); float z = d < 1. ? linZ(d) : 900.; if (ray.y < 0.) z = min(z, -uCam.y / ray.y); return min(z, 900.); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); vec3 col = texelFetch(uCol, px, 0).rgb; float z = front(px), fr = mod(uFrame, 64.); vec2 q = gl_FragCoord.xy / uFogK - .5 + (vec2(ign(gl_FragCoord.xy, fr), ign(gl_FragCoord.yx + 23.7, fr)) - .5) * .95; ivec2 b = ivec2(floor(q)), hi = textureSize(uFog, 0) - 1; vec2 f = fract(q); vec4 fg = vec4(0.); float w = 0.;
  for (int i = 0; i < 4; i++) { ivec2 e = ivec2(i & 1, i >> 1), t = clamp(b + e, ivec2(0), hi); float zz = front(min(ivec2((vec2(t) + .5) * uFogK), ivec2(uRes.xy) - 1)), k = (e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y) * exp(-abs(zz - z) / (z * .06 + .05)) + 1e-5; fg += texelFetch(uFog, t, 0) * k; w += k; }
  fg /= w; vec3 ray = viewRay(vUv); float len = length(ray); if (uOrbCol.r > 0.) col += orbLook(uCam, ray / len, z * len, uPxAng, 1.);
  o = vec4(min(col * fg.a + fg.rgb, vec3(6e3)), 1.);
}`;
