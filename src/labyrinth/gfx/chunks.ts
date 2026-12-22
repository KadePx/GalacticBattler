// GLSL shared by many passes.

export const COMMON = /* glsl */ `
#define PI 3.141592653589793
#define TAU 6.283185307179586
#define sat(x) clamp(x, 0., 1.)
float sq(float x) { return x * x; }
float pow5(float x) { float y = x * x; return y * y * x; }
float max3(vec3 v) { return max(v.x, max(v.y, v.z)); }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
// Interleaved gradient noise, shifted every frame so the temporal pass can average it out.
float ign(vec2 p, float f) { p += 5.588238 * f; return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
uvec3 pcg3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(ivec3 p) { return vec3(pcg3(uvec3(p + 32768))) * (1. / 4294967295.); }
vec2 vogel(float i, float n, float phi) { float r = sqrt((i + .5) / n), a = i * 2.39996323 + phi; return r * vec2(cos(a), sin(a)); }
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec2 octEnc(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); vec2 e = n.y >= 0. ? n.xz : (1. - abs(n.zx)) * vec2(n.x >= 0. ? 1. : -1., n.z >= 0. ? 1. : -1.); return e; }
`;

/** Block data (see gfx/blocks.ts) and the bend from block space to the world. */
export const BLOCK = /* glsl */ `
uniform sampler2D uBlk;
uniform sampler3D uNoise, uNoiseV;
// Chipped edges: how far the surface is worn back at local point P (top at y = 0) of a block with half
// extents E. Returned with its gradient so shading can follow the same dents the geometry has.
vec4 worn(vec3 P, vec3 E, float seed, float amp) {
  vec3 q = vec3(E.x - abs(P.x), -P.y, E.z - abs(P.z));
  vec3 a = vec3(P.x < 0. ? 1. : -1., -1., P.z < 0. ? 1. : -1.);
  // distance along the face to the nearest edge = the middle one of the three plane distances
  float lo = min(q.x, min(q.y, q.z)), hi = max(q.x, max(q.y, q.z));
  float s = q.x + q.y + q.z - lo - hi;
  vec3 ds = s == q.x ? vec3(a.x, 0., 0.) : s == q.y ? vec3(0., a.y, 0.) : vec3(0., 0., a.z);
  vec3 o = seed * vec3(37.1, 61.7, 23.3);
  vec4 n0 = textureLod(uNoise, P * .21 + o, 0.);
  vec4 n1 = textureLod(uNoise, P * .93 + o.yzx, 0.);
  float w = amp * (2.6 + 3.2 * n0.a);
  w = max(w, amp * .7);
  float k = sat(1. - s / w), k2 = k * k * (3. - 2. * k), dk = k > 0. && k < 1. ? -6. * k * (1. - k) / w : 0.;
  float m = n1.a * 1.15 + n0.a * .55, c = sat((m - .02) / .62), c2 = c * c * (3. - 2. * c), dc = c > 0. && c < 1. ? 6. * c * (1. - c) / .62 : 0.;
  float d = amp * (k2 * c2 + .1 * k2);
  vec3 g = amp * (dk * ds * (c2 + .1) + k2 * dc * (n1.xyz * .93 * 1.15 + n0.xyz * .21 * .55) * .55);
  return vec4(g, d);
}
vec3 bend(vec3 p, float theta, float R, float top, float kind, float seed, out vec3 et, out vec3 er) {
  if (kind < 3.5) {
    float a = theta + p.x / R, c = cos(a), s = sin(a), r = R + p.z;
    er = vec3(c, 0., s); et = vec3(-s, 0., c);
    return vec3(c * r, top + p.y, s * r);
  }
  float c = cos(theta), s = sin(theta);
  er = vec3(c, 0., s); et = vec3(-s, 0., c);
  float up = top + p.y;
  vec2 lean = (vec2(fract(seed * 91.7), fract(seed * 47.3)) - .5) * .09;
  float taper = 1. - .045 * max(up, 0.);
  return er * (R + p.z * taper + lean.x * up) + et * (p.x * taper + lean.y * up) + vec3(0., up, 0.);
}
`;

/** The vertex half shared by every pass that draws blocks. */
export const BLOCK_VERT = /* glsl */ `
in vec3 aC; // where on the inner box
in vec3 aN; // which way the rounding pushes out
in float aI; // block number
struct Blk { float theta, R, halfL, thick, top, H, seed, kind, pTheta, pTop, glow, age, bevel, high, group, speed; };
Blk fetchBlk() {
  int i = int(aI + .5); ivec2 b = ivec2((i & 63) * 4, i >> 6);
  vec4 q0 = texelFetch(uBlk, b, 0), q1 = texelFetch(uBlk, b + ivec2(1, 0), 0), q2 = texelFetch(uBlk, b + ivec2(2, 0), 0), q3 = texelFetch(uBlk, b + ivec2(3, 0), 0);
  return Blk(q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w, q2.x, q2.y, q2.z, q2.w, q3.x, q3.y, q3.z, q3.w);
}
vec3 blkLocal(Blk k, out vec3 E) {
  E = vec3(k.halfL, k.H * .5, k.thick);
  vec3 P = aC * (E - k.bevel) + aN * k.bevel;
  P.y -= E.y;
  return P;
}
float wearAmp(float kind) { return kind < .5 ? .05 : kind < 2.5 ? .026 : kind < 3.5 ? .034 : .2; }
`;

/** Sky directions <-> the dome texture (stereographic: finest at the horizon, where it matters). */
export const DOME = /* glsl */ `
vec2 domeUv(vec3 d) { return d.xz / (1. + abs(d.y)) * .5 + .5; }
vec3 domeDir(vec2 uv) { vec2 p = uv * 2. - 1.; float r2 = dot(p, p); return vec3(2. * p.x, abs(1. - r2), 2. * p.y) / (1. + r2); }
`;
