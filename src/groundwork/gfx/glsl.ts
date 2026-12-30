// Shared shader code: the stack of paper sheets, the light, and the paper itself.
import { TOWNS } from './uniforms';

export const HEAD = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
uniform sampler2D uF, uMac, uLamp, uAux; uniform sampler2DShadow uSh; uniform mat4 uShM; uniform vec4 uShK;
// Direct3D takes no lookup in a loop that needs to know how the place changes from pixel to pixel, and Firefox turns textureLod into one of those
#ifdef DIRECT3D
#define SHADED(p) textureGrad(uSh, p, vec2(0.), vec2(0.))
#else
#define SHADED(p) textureLod(uSh, p, 0.)
#endif
uniform float uVy, uTime, uGrow, uNow, uNight, uPen, uPx, uOpen; uniform float uPxA; uniform vec3 uCam, uSun, uSunC, uSkyC, uGndC, uFogC; uniform vec4 uFogK; uniform vec4 uCl[8]; uniform vec4 uTB[${TOWNS}]; uniform float uClK, uDusk;
const vec2 MAP = vec2(1024., 768.), FS = vec2(1312., 1056.); const float FAN = .5, THICK = .26;
vec4 fld(vec2 p, float lod) { vec4 t = textureLod(uF, p / FS + .5, lod); return vec4(t.x + t.w, t.yz, 0.); } // whole levels and the rest are kept apart, or flat ground would come out in steps
vec2 muv(vec2 p) { return p / MAP + .5; }
float Yc(float L) { return L * (.95 + .045 * L); }
// the opening: sheets drop into place from the sea bed up. born says when each one starts, gap how far it still has to go
float born(int i) { return i < 0 ? .0275 * max(float(i + 8), 0.) : .22 + .44 * pow(min(float(i) / 48., 1.), .7); }
float gap(int i) { return uOpen < 1. && i > -8 ? 1. - clamp((uOpen - born(i)) / .34, 0., 1.) : 0.; }
float top0(int i) { return uVy * (i >= 0 ? Yc(float(i + 1) / 3.) : -.28 - .5 * float(-i - 1)); }
float top(int i) { float q = gap(i); return top0(i) + 95. * q * q; }
float thr0(int i) { if (i < 0) return float(i); int L = i / 3; return float(L) + float(i - L * 3) * (FAN / 3.); }
float thr(int i) { float q = gap(i); return thr0(i) + 30. * q * q * q; }
int sheetOf(float f) { if (f < 0.) return int(floor(f)); float L = floor(f); return int(L) * 3 + min(2, int((f - L) * (3. / FAN))); }
int below(float y) { y /= uVy; if (y < -.28) return -1 - int(ceil((-.28 - y) / .5 - .001)); return int(floor(3. * (-.95 + sqrt(.9025 + .18 * max(y, 0.))) / .09 + .001)) - 1; }
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
#ifdef FAST
uniform sampler2D uNz; float vn(vec2 p) { return textureLod(uNz, p / 64., 0.).r; }
#define HITS 2
#define CUT .14
#else
#define HITS 4
#define CUT .03
float vn(vec2 p) { vec2 i = floor(p), f = p - i, j; f = f * f * (3. - 2. * f); i = mod(i, 64.); j = mod(i + 1., 64.); return mix(mix(h1(i), h1(vec2(j.x, i.y)), f.x), mix(h1(vec2(i.x, j.y)), h1(j), f.x), f.y); } // repeats like the tile weak chips use
#endif
// how much of the sun reaches a point past the sheets above it; edges are exact, softness grows with distance
float sunOn(vec2 p, float y, int i, float px, float lod) {
  vec2 dir = uSun.xz / uSun.y; float v = 1.;
  for (int n = 0; n < SUNS; n++) { int j = i + (n < 4 ? n + 1 : n == 4 ? 6 : n == 5 ? 9 : 14); float dy = top(j) - y; if (dy <= .02) continue; vec2 q = p + dir * dy; vec4 s = fld(q, lod); float g = max(length(s.yz), .02), e = (s.x - thr(j)) / g, r = dy * uPen + px * .6; v = min(v, 1. - smoothstep(-r, r, e)); }
  return v;
}
// shade picks up colour from the paper around it instead of going grey
vec3 warmAo(float a, vec3 c) { return max(vec3(a), ((a * (2.0404 * c - .3324) + (-4.7951 * c + .6417)) * a + (2.7552 * c + .6903)) * a); }
// at dusk pale paper takes the colour of the sunset and coloured paper keeps its own, or every green would turn to mustard
vec3 sunFor(vec3 alb) { float hi = max(alb.r, max(alb.g, alb.b)), lo = min(alb.r, min(alb.g, alb.b)); return mix(uSunC, dot(uSunC, vec3(.36, .42, .22)) * vec3(1.12, .98, .9), .5 * uDusk * smoothstep(.12, .7, (hi - lo) / max(hi, .02))); }
vec2 macro(vec2 p) { return mix(vec2(1.), textureLod(uMac, p / FS + .5, 0.).xy, smoothstep(.45, 1., uOpen)); }
// things standing on a sheet pop up once it has landed
float pop(float y, float r) { if (uOpen >= 1.4) return 1.; float t = clamp((uOpen - born(below(y + .05)) - .32 - .13 * r) / .13, 0., 1.); return t * (1. + 1.1 * t * (1. - t)); }
const vec3 CB[7] = vec3[7](vec3(-.62, .04, .3), vec3(-.2, -.1, .42), vec3(.28, -.06, .4), vec3(.68, .08, .26), vec3(.02, .16, .36), vec3(-.95, .12, .16), vec3(.96, .13, .14));
// clouds hang on threads; each throws a soft shadow of its own outline. uCl: where each is, and the turn and scale that lead to its outline; every third is mirrored
float cloudSun(vec3 P) { if (uClK == 0.) return 1.;
  if (uClK < 0.) { vec2 q = P.xz / 44. + uTime * vec2(.0026, -.0014), id = floor(q), f = (q - id - .5) * 44.; float h = h1(id + .7); if (h > .62) return 1.; f = (f - (vec2(h1(id + 3.1), h1(id + 7.9)) - .5) * 13.) / (9. + h * 7.); if (dot(f, f) > 2.6) return 1.; float m = 9.; for (int k = 0; k < 7; k++) m = min(m, length(f - CB[k].xy) - CB[k].z); return 1. + uClK * smoothstep(.1, -.2, m); } // near the ground the clouds are out of sight, up behind the eye, but their soft shade still goes by
  vec2 q = P.xz + uSun.xz / uSun.y * 20.; float m = 9.; for (int n = 0; n < 8; n++) { vec2 d = q - uCl[n].xy, e = uCl[n].zw; d = vec2(d.x * e.x - d.y * e.y, d.x * e.y + d.y * e.x); if (dot(d, d) > 1.5) continue; if (n % 3 == 1) d.x = -d.x; for (int k = 0; k < 7; k++) m = min(m, length(d - CB[k].xy) - CB[k].z); } return 1. - uClK * smoothstep(.06, -.06, m); }
const vec2 VD[12] = vec2[12](vec2(.0, .29), vec2(-.37, -.34), vec2(.56, -.07), vec2(-.43, .51), vec2(.03, -.72), vec2(.49, .6), vec2(-.79, -.11), vec2(.74, -.46), vec2(-.21, .85), vec2(-.5, -.78), vec2(.93, .23), vec2(.36, -.89));
#ifndef JIT
#define JIT 1.4
#endif
#ifndef PIXEL
#define PIXEL vec2(0.)
#endif
float propSun(vec3 P, float bias) { vec3 q = (uShM * vec4(P, 1.)).xyz; if (uShK.y < .5 || any(lessThan(q.xy, vec2(.002))) || any(greaterThan(q.xy, vec2(.998)))) return 1.; float s = 0.;
#if TAPS < 6
  const mat2 T = mat2(1.);
#else
  float a = (fract(52.9829189 * fract(dot(floor(PIXEL), vec2(.06711056, .00583715)))) - .5) * JIT; mat2 T = mat2(cos(a), sin(a), -sin(a), cos(a));
#endif
  for (int n = 0; n < TAPS; n++) s += SHADED(vec3(q.xy + T * VD[n] * uShK.x, q.z - bias * uShK.z)); return s / float(TAPS); }
vec3 lampC(float x) { return vec3(1., .5, .16) * x + vec3(.35, .42, .3) * x * x; }
float lampAt(vec2 p) { if (uNight < .01) return 0.; vec2 m = muv(p); vec4 t = textureLod(uLamp, m, 0.); int k = int(texelFetch(uAux, clamp(ivec2((p + MAP * .5) * 2.), ivec2(0), ivec2(MAP * 2.) - 1), 0).g * 255. + .5) - 1; float y = k < 0 ? uGrow : uTB[k].w, v = mix(t.x, t.y, y) * (2.4 - 1.05 * uPx); if (uPx < .99) { vec4 x = textureLod(uAux, m, 0.); float d = (mix(x.a, x.b, smoothstep(.04, .9, y)) * 255. - 128.) / 127.; v += (1. - uPx) * (.75 * smoothstep(.98, .1, d) + .5 * smoothstep(.3, -.5, d)); } return v * uNight; }
vec3 pk(vec3 c) { c = max(c, vec3(0.)); return c / (1. + max(c.r, max(c.g, c.b))); } // squeezed below one, so smoothed edges stay smooth where paper is bright
vec3 fog(vec3 c, vec3 P) { float d = length(P - uCam); float f = 1. - exp(-pow(max(0., d - uFogK.x) / uFogK.y, 1.5)); return mix(c, uFogC, f * uFogK.z); }
vec3 haze(vec3 c, vec3 P) { return pk(fog(c, P)); }
`;
