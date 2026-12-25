// The world as the shaders know it: balls that can be looked up by number, and a round room with a bowl on a column, all of it
// shapes with an exact answer. Nothing here is made of triangles.

/** The room, in bowl radii. */
export const ROOM = { lip: 0.055, wall: 0.075, col: 0.44, floor: -2.3, radius: 6.6, eye: 9, beam: 2.45 };
const f = (x: number) => x.toFixed(5);

/** Balls by number: where they are, who touches them, how much light they give off. */
export const DATA = /* glsl */ `
#define NONE 65535
uniform highp sampler2D uBall, uGlowA, uGlowB, uInfo; uniform highp usampler2D uNear;
ivec2 at(int i) { return ivec2(i & 255, i >> 8); }
vec4 ball(int i) { return texelFetch(uBall, at(i), 0); }
/** Four of the balls that touch ball i. Loops over all of them take one after the other out of these four: the compiler
    on Windows gets lost in anything that looks up "number k" of a vector or a list. */
uvec4 touching(int i, int k) { int j = i * NEARS + k; return texelFetch(uNear, ivec2(j & 1023, j >> 10), 0); }
/** The light that leaves ball i in the direction n from its middle. */
vec3 glow(int i, vec3 n) { vec4 a = texelFetch(uGlowA, at(i), 0), g = texelFetch(uGlowB, at(i), 0); return a.rgb * max(.12, 1. + dot(g.xyz, n)); }
`;

/** The fixed things: the nearest one along a ray. */
export const GEO = /* glsl */ `
#define LIP ${f(ROOM.lip)}
#define RB ${f(1 + ROOM.wall)}
#define RC ${f(ROOM.col)}
#define FLOOR ${f(ROOM.floor)}
#define RW ${f(ROOM.radius)}
uniform float uTop; // the lid over the bowl is closed up to this height (0 = it is gone)
struct Hit { float t; vec3 n; int m; }; // m: 1 bowl inside, 2 bowl outside, 3 rim, 4 lid, 5 column, 6 floor, 7 wall, 8 back of a niche, 9 side of a niche, 10 lamp
void bowl(vec3 o, vec3 d, inout Hit h) {
  float b = dot(o, d), c = dot(o, o), q = b * b - c + 1., Q = b * b - c + RB * RB, a = dot(d.xz, d.xz), B = dot(o.xz, d.xz), C = dot(o.xz, o.xz);
  if (Q <= 0. && (o.y > LIP) == (d.y > 0.)) { float z = B * B - a * (C - RB * RB); if (z <= 0.) return; }
  if (q > 0.) { float t = -b + sqrt(q); vec3 p = o + d * t; if (t > 1e-4 && t < h.t && p.y < 0.) h = Hit(t, -p, 1); }
  if (Q > 0.) { float t = -b - sqrt(Q); vec3 p = o + d * t; if (t > 1e-4 && t < h.t && p.y < 0.) h = Hit(t, p / RB, 2); }
  float z = B * B - a * (C - 1.); if (z > 0.) { float t = (-B + sqrt(z)) / a, y = o.y + d.y * t; if (t > 1e-4 && t < h.t && y >= 0. && y < LIP) h = Hit(t, -vec3(o.x + d.x * t, 0., o.z + d.z * t), 1); }
  z = B * B - a * (C - RB * RB); if (z > 0.) { float t = (-B - sqrt(z)) / a, y = o.y + d.y * t; if (t > 1e-4 && t < h.t && y >= 0. && y < LIP) h = Hit(t, vec3(o.x + d.x * t, 0., o.z + d.z * t) / RB, 2); }
  if (d.y < 0.) { float t = (LIP - o.y) / d.y; vec2 p = o.xz + d.xz * t; float r = length(p); if (t > 1e-4 && t < h.t && r >= 1. && r <= RB) { float k = (r - (1. + RB) * .5) / ((RB - 1.) * .5); h = Hit(t, normalize(vec3(p.x / r * k * 1.15, sqrt(max(.04, 1. - k * k * .96)), p.y / r * k * 1.15)), 3); } }
  if (uTop > 0.) {
    float th = .035 * smoothstep(0., .2, uTop), ri = 1. - th;
    if (q > 0.) { float t = -b - sqrt(q); vec3 p = o + d * t; if (t > 1e-4 && t < h.t && p.y >= 0. && p.y < uTop) h = Hit(t, p, 4); }
    float qi = b * b - c + ri * ri; if (qi > 0.) { float t = -b + sqrt(qi); vec3 p = o + d * t; if (t > 1e-4 && t < h.t && p.y >= 0. && p.y < uTop) h = Hit(t, -p / ri, 4); }
    float t = (uTop - o.y) / d.y; vec2 p = o.xz + d.xz * t; float r = dot(p, p), e = 1. - uTop * uTop; if (d.y < 0. && t > 1e-4 && t < h.t && r <= e && r >= e - 1. + ri * ri) h = Hit(t, vec3(0., 1., 0.), 4);
  }
}
#define NICHES 14.
#define NW .86
#define NY .55
#define LAMP vec2(RW + .24, .12)
#define LR .2
/** The lamp of the niche nearest to a spot: every other niche has one. */
vec3 lamp(float mid) { return vec3(cos(mid) * LAMP.x, LAMP.y, sin(mid) * LAMP.x); }
bool lit(float mid) { return fract(mid * NICHES / 12.5663706 + .25) < .5; }
/** Distance to the edge of the niche nearest to point p of the wall (inside is negative); uv = across and up from its spring line. */
float niche(vec3 p, out vec2 uv, out float mid) { float a = atan(p.z, p.x) * NICHES / 6.2831853, c = floor(a + .5); if (c < .5 - NICHES * .5) { a += NICHES; c += NICHES; } /* the one where the angle jumps is one niche, not two halves */ mid = c * 6.2831853 / NICHES; uv = vec2((a - c) * 6.2831853 / NICHES * RW, p.y - NY); return uv.y < 0. ? abs(uv.x) - NW : length(uv) - NW; }
bool window(vec3 P);
void room(vec3 o, vec3 d, inout Hit h) {
  float a = dot(d.xz, d.xz), B = dot(o.xz, d.xz), C = dot(o.xz, o.xz), z;
  z = B * B - a * (C - RC * RC); if (z > 0.) { float t = (-B - sqrt(z)) / a, y = o.y + d.y * t; if (t > 1e-4 && t < h.t && y < -.9 && y > FLOOR) h = Hit(t, vec3(o.x + d.x * t, 0., o.z + d.z * t) / RC, 5); }
  if (d.y < 0.) { float t = (FLOOR - o.y) / d.y; vec2 p = o.xz + d.xz * t; if (t > 0. && t < h.t && dot(p, p) < RW * RW) { h = Hit(t, vec3(0., 1., 0.), 6); return; } }
  float t = (-B + sqrt(max(0., B * B - a * (C - RW * RW)))) / a; if (t > h.t) return;
  vec3 p = o + d * t; vec2 u; float m, e = niche(p, u, m); h = Hit(t, -vec3(p.x, 0., p.z) / RW, 7);
  if (e < 0. && !window(p)) { // look into the niche (there is none where the round window is)
    float t2 = (-B + sqrt(max(0., B * B - a * (C - (RW + .5) * (RW + .5))))) / a; if (d.y < 0.) t2 = min(t2, (FLOOR - o.y) / d.y);
    if (lit(m)) { vec3 w = lamp(m) - o; float bb = dot(w, d), q = bb * bb - dot(w, w) + LR * LR; if (q > 0. && bb > 0.) { float tl = bb - sqrt(q); h = Hit(tl, (d * tl - w) / LR, 10); return; } }
    vec3 p2 = o + d * t2; vec2 v; float m2, e2 = niche(p2, v, m2);
    if (e2 < 0. && m2 == m) { h = Hit(t2, p2.y < FLOOR + .001 ? vec3(0., 1., 0.) : -vec3(p2.x, 0., p2.z) / (RW + .5), p2.y < FLOOR + .001 ? 6 : 8); }
    else { float k = clamp(e / (e - max(e2, .001)), 0., 1.); vec2 w = mix(u, v, k), g = w.y < 0. ? vec2(-sign(w.x), 0.) : -normalize(w); h = Hit(mix(t, t2, k), vec3(-sin(m) * g.x, g.y, cos(m) * g.x), 9); }
  }
}
`;

/** Light: a sun that comes through a round window high up in the dome, and all that it sets aglow. */
export const LIGHT = /* glsl */ `
uniform vec3 uSun, uSunE, uSky, uZenith, uAmbUp, uAmbDn, uPatch, uPatchL, uBowlL; uniform float uSoft;
uniform highp sampler3D uNoise, uNoiseV; uniform vec4 uGlobe; // (the whole heap as one ball: middle, and how much of it is there)
uniform vec3 uLamp; uniform float uHaze, uTime; uniform vec3 uSunA, uSunB, uSunC; uniform float uSunR; uniform highp usampler2D uSunId; // the balls as the sun sees them
#define BEAM ${f(ROOM.beam)}
#define EYE ${f(ROOM.eye)}
/** How much of the view of a surface facing n is filled by a ball of radius r, d away. */
float form(vec3 n, vec3 d, float r) { float f = sat(.5 * (dot(n, d) / r + 1.) / max(1., dot(d, d) / (r * r))); return f * sqrt(f); }
/** How much of the sun a ball hides. */
float hides(vec3 d, float r) { float t = dot(d, uSun); if (t <= 0.) return 0.; float w = t * uSoft, m = sqrt(max(0., dot(d, d) - t * t)) - r; return (1. - smoothstep(-w, w, m)) * min(1., (r * r) / (w * w)); }
/** Light that reaches an open spot from the room around it. */
vec3 open_(vec3 P, vec3 n) {
  vec3 a = mix(uAmbDn, uAmbUp, n.y * .5 + .5) + uSky * form(n, uSun * EYE - P, 2.9) + uZenith * form(n, vec3(0., 8., 0.) - P, 3.4), c = uPatch - P;
  return a + uPatchL * form(n, c, 2.5) * sat((P.y - FLOOR + .1) / length(c) * 1.8);
}
/** The same for a spot that may lie in the bowl, whose walls hide part of the room and glow themselves. */
vec3 around(vec3 P, vec3 n) {
  float k = max(0., -P.y), q = 1. / sqrt(1. + k * k), U = q * q, H = .5 * (1. - k * q), o = H + .5 * U * n.y + (.5 * U - H) * n.y * n.y;
  if (dot(P.xz, P.xz) > 1.1) o = 1.; else o = mix(o, 1., smoothstep(0., .9, P.y));
  return mix(uBowlL, open_(P, n), o);
}
/** The beam from the round window. */
float beam(vec3 P) { float s = dot(P, uSun), w = uSoft * (EYE - s); return 1. - smoothstep(BEAM - w, BEAM + w, length(P - uSun * s)); }
/** Is this spot of the wall part of the round window, soft edge and all? */
bool window(vec3 P) { return dot(P, uSun) > 0. && beam(P) > 0.; }
/** Warm light of the lamps on the floor and in the niches. */
vec3 lamps(vec3 P, vec3 n) { vec2 u; float m; niche(P, u, m); if (!lit(m)) return vec3(0.); vec3 w = lamp(m) - P; return uLamp * form(n, w, LR); }
/** Sun that gets past the rim of the bowl (or the edge of the lid) to a spot inside. */
float past(vec3 P) {
  float top = max(LIP, uTop); if (P.y >= top) return 1.; float t = (top - P.y) / uSun.y, r = uTop > LIP ? sqrt(max(0., 1. - top * top)) : 1., w = t * uSoft + 1e-4; return smoothstep(-w, w, r - length(P.xz + uSun.xz * t));
}
/** Sun that gets past the bowl and its column to a spot outside of them. */
float beside(vec3 P) {
  float t = -dot(P, uSun); if (t < 0.) return 1.; vec3 q = P + uSun * t; float w = t * uSoft, x = dot(q, normalize(vec3(uSun.z, 0., -uSun.x))), y = q.y / sqrt(1. - uSun.y * uSun.y);
  float lid = uTop > 0. ? 1. : uSun.y, m = y < 0. ? length(vec2(x, y)) - RB : (length(vec2(x, (y - LIP) / lid)) - RB) * mix(1., lid, sat(y * 2.)), v = smoothstep(-w, w, m);
  float s = dot(P.xz, uSun.xz) / dot(uSun.xz, uSun.xz), h = P.y - s * uSun.y; w = max(1e-3, -s * uSoft); // the column
  if (s < 0.) v = min(v, max(smoothstep(-w, w, abs(x) - RC), smoothstep(-w, w, h + .9)));
  return v;
}
/** Sun that gets past the balls. Looks up who is in the way around this spot, then works out exactly how much each of the big
    ones hides; of those too small to matter alone it counts how often they are met. */
float through(vec3 P, int self, float phi) {
  vec3 q = P - uSunC; vec2 uv = vec2(dot(q, uSunA), dot(q, uSunB)); float c = dot(q, q), s = dot(q, uSun), far = -s + sqrt(max(0., uSunR * uSunR - c + s * s)), v = 1., few = 0., R = far * uSoft; if (max(abs(uv.x), abs(uv.y)) > uSunR + R || far <= 0.) return 1.;
  float size = float(textureSize(uSunId, 0).x); ivec4 A = ivec4(-1), B = ivec4(-1);
  for (int k = 0; k < TAPS; k++) {
    vec2 o = k == 0 ? vec2(0.) : vogel(float(k), float(TAPS), phi) * R; ivec2 e = ivec2(((uv + o) / uSunR * .5 + .5) * size); if (min(e.x, e.y) < 0 || max(e.x, e.y) >= int(size)) continue;
    int i = int(texelFetch(uSunId, e, 0).r); if (i == NONE || i == self) continue; vec4 b = ball(i); vec3 w = b.xyz - P; float t = dot(w, uSun); if (t <= 0.) continue; if (b.w < t * uSoft * 2.2) { few += 1.; continue; }
    if (any(equal(A, ivec4(i))) || any(equal(B, ivec4(i)))) continue; B = ivec4(A.w, B.xyz); A = ivec4(i, A.xyz); v *= 1. - hides(w, b.w);
  }
  return v * (1. - few / float(TAPS));
}
/** The part of a ray that lies in a round shaft along the sun's way, and of that the part behind its middle. */
vec2 shaft(vec3 o, vec3 d, float R, float T) { vec3 a = o - uSun * dot(o, uSun), b = d - uSun * dot(d, uSun); float A = dot(b, b) + 1e-6, B = dot(a, b), D = B * B - A * (dot(a, a) - R * R); if (D <= 0.) return vec2(0.); D = sqrt(D); return clamp(vec2(-B - D, -B + D) / A, 0., T); }
vec2 behind(vec3 o, vec3 d, vec2 s) { float q = dot(d, uSun), t = clamp(-dot(o, uSun) / (abs(q) < 1e-5 ? 1e-5 : q), s.x, s.y); return q > 0. ? vec2(s.x, t) : vec2(t, s.y); }
/** Sunlight caught by the dust in the air: how much of the way lies in the beam and not in the shadow of the bowl or the heap. */
vec3 haze(vec3 o, vec3 d, float T, float phi) {
  vec2 a = shaft(o, d, BEAM, T), b = behind(o, d, shaft(o, d, RB, T)), c = behind(o - uGlobe.xyz, d, shaft(o - uGlobe.xyz, d, .98, T)); float l = a.y - a.x - (b.y - b.x) - uGlobe.w * (c.y - c.x - max(0., min(b.y, c.y) - max(b.x, c.x))); if (l <= 0.) return vec3(0.);
  float s = .5 + .5 * dot(d, uSun), k = 0.; for (float i = 0.; i < 3.; i++) { vec3 p = o + d * mix(a.x, a.y, (i + phi) / 3.); k += textureLod(uNoiseV, p * vec3(.16, .11, .16) + vec3(0., -uTime * .006, uTime * .004), 0.).r; }
  return uSunE * (uHaze * l * (.55 + 2.2 * s * s * s * s) * max(.25, 1. + .5 * k));
}
/** Everything the balls that touch ball i do to a spot on it: rgb = their glow, a = how much of the view they fill; and the sun they hide. */
vec4 company(int i, vec3 P, vec3 n, inout float sun, inout vec3 lean) {
  vec4 a = vec4(0.); uvec4 T = uvec4(0u);
  for (int k = 0; k < NEARS * 4; k++) {
    if ((k & 3) == 0) T = touching(i, k >> 2); int j = int(T.x); T = T.yzwx; if (j == NONE) break;
    vec4 b = ball(j); vec3 d = b.xyz - P; float F = b.w > 0. ? form(n, d, b.w) : 0.; vec3 u = normalize(d); a += vec4(glow(j, -u) * F, F); lean -= u * F; sun *= 1. - (b.w > 0. ? hides(d, b.w) : 0.);
  }
  return a;
}
`;
