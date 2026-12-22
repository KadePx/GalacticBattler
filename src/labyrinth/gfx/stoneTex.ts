// The stone itself, drawn once at load by the graphics card: two tiling surfaces (a hewn side and a honed
// top, both travertine-like limestone) and the carved key-pattern band. No image files.
import * as THREE from 'three';
import { COMMON } from './chunks';
import { Pass, makeRT } from './core';

const NOISE2 = /* glsl */ `
ivec2 wrap(ivec2 p, ivec2 n) { return ivec2(p.x - n.x * int(floor(float(p.x) / float(n.x))), p.y - n.y * int(floor(float(p.y) / float(n.y)))); }
vec2 grad2(ivec2 p, int s) { float a = hash3(ivec3(p, s)).x * TAU; return vec2(cos(a), sin(a)); }
float gn(vec2 p, ivec2 per, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = dot(grad2(wrap(i, per), s), f), b = dot(grad2(wrap(i + ivec2(1, 0), per), s), f - vec2(1., 0.));
  float c = dot(grad2(wrap(i + ivec2(0, 1), per), s), f - vec2(0., 1.)), d = dot(grad2(wrap(i + ivec2(1, 1), per), s), f - vec2(1., 1.));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.5;
}
float fbm(vec2 uv, ivec2 per, int oct, int s) { float a = .5, v = 0.; for (int o = 0; o < oct; o++) { v += a * gn(uv * vec2(per), per, s + o); per *= 2; a *= .5; } return v; }
// nearest and second nearest cell point (in cell units), and the nearest cell's random numbers
vec2 wor(vec2 uv, ivec2 per, int s, out vec3 id, out vec2 to) {
  vec2 p = uv * vec2(per); ivec2 i = ivec2(floor(p)); vec2 f = fract(p); vec2 d = vec2(9.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 o = ivec2(x, y); vec3 h = hash3(ivec3(wrap(i + o, per), s)); vec2 r = vec2(o) + .1 + .8 * h.xy - f; float q = length(r);
    if (q < d.x) { d.y = d.x; d.x = q; id = fract(h * vec3(7.13, 13.7, 1.)); to = r; } else if (q < d.y) d.y = q;
  }
  return d;
}
// scattered holes: a cell is a hole if its number says so
float holes(vec2 uv, ivec2 per, int s, float density, float size) {
  vec3 id; vec2 to; float d = wor(uv, per, s, id, to).x;
  float r = size * (.35 + .65 * id.y);
  return id.z < density ? 1. - smoothstep(r * .45, r, d) : 0.;
}
`;

// height in millimetres (r), pits (g), cracks (b), tint noise (a)
const SURFACE = (honed: boolean) => /* glsl */ `
${COMMON}${NOISE2}
in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = vUv;
  vec2 warp = vec2(fbm(uv, ivec2(5), 4, 3), fbm(uv, ivec2(5), 4, 13));
  float lay = fbm(uv + warp * .02, ivec2(3, 17), 4, 21); // bedding: long flat layers
  float und = fbm(uv, ivec2(4), 5, 31), mid = fbm(uv, ivec2(17, 23), 4, 41), grain = fbm(uv, ivec2(150), 3, 51), dust = hash3(ivec3(gl_FragCoord.xy, 5)).x - .5;
  vec3 id; vec2 to;
  vec2 wv = uv + warp * vec2(.012, .006);
  float zone = smoothstep(-.02, .34, lay * 1.1 + .55 * fbm(uv + warp * .03, ivec2(4, 11), 3, 61)); // the porous layers
  float seam = 1. - smoothstep(.0, .035, abs(lay + .08 * mid - .06)); // open seams along the bedding
  float small = holes(wv, ivec2(96, 176), 71, .05 + .6 * zone + .3 * seam, .5);
  float medium = holes(uv + warp * vec2(.03, .014), ivec2(34, 74), 81, .012 + .3 * zone + .22 * seam, .52);
  float large = holes(uv + warp * vec2(.05, .022) + vec2(mid, -mid) * .004, ivec2(11, 27), 91, .004 + .13 * zone, .46);
  float pits = max(small * .55, max(medium * .85, large));
  // hairline cracks along the walls of big warped cells, only here and there
  vec2 cu = uv + warp * .09 + vec2(mid) * .012; vec2 cw = wor(cu, ivec2(3, 4), 101, id, to);
  float crackHere = smoothstep(.02, .22, fbm(uv, ivec2(3), 3, 111));
  float crack = (1. - smoothstep(0., .022, cw.y - cw.x)) * crackHere;
  ${honed ? `
  // honed: nearly flat, worn a little, with the pits left open and faint swirling polish marks
  // (whole-number slopes, so the marks still meet at the tile's edges)
  vec2 d1 = vec2(uv.x * 8. + uv.y * 4., uv.y * 260. - uv.x * 130.), d2 = vec2(uv.x * 8. - uv.y * 4., uv.y * 180. + uv.x * 240.);
  float lines = smoothstep(.42, .7, gn(d1, ivec2(4, 130), 121)) + smoothstep(.45, .7, gn(d2, ivec2(4, 60), 131));
  float h = und * 2.2 + mid * .9 + grain * .35 + dust * .12 - small * 1.6 - medium * 4.2 - large * 9. - crack * 4.5 - lines * .16;
  ` : `
  // hewn: flat facets left by the dressing, faint diagonal chisel lines in patches, deeper pits
  vec2 fw = wor(uv + warp * .05, ivec2(10, 12), 141, id, to);
  float facet = (dot(to, (id.xy - .5)) * 9. + (id.z - .5) * 3.) * smoothstep(.0, .34, fw.y - fw.x);
  vec2 pw = wor(uv + warp * .03, ivec2(5, 6), 151, id, to);
  vec2 cuv = vec2(id.y < .5 ? uv.x : -uv.x, uv.y);
  float across = dot(cuv, vec2(84., 126.)), along = dot(cuv, vec2(36., -24.));
  float jit = gn(vec2(along * .6667, across * .6667), ivec2(8, 28), 161);
  float groove = sin((across + jit * .55) * TAU) * smoothstep(.0, .25, gn(vec2(along, across), ivec2(12, 42), 171) + .12);
  float tool = groove * smoothstep(.45, .75, id.z) * smoothstep(.0, .1, pw.y - pw.x);
  float h = und * 11. + mid * 4.2 + lay * 5. + facet * 1.1 + grain * .95 + dust * .3 + tool * 1.15 - small * 3. - medium * 8. - large * 19. - crack * 7.;
  `}
  float tint = .5 + .5 * (lay * 1.25 + und * .3 + mid * .4 + grain * .4) - .1 * seam;
  o = vec4(h, pits, crack, tint);
}`;

// Greek key, one repeat, 8 x 9 cells: raised lines on a sunk ground, with a border above and below.
const KEY = /* glsl */ `
${COMMON}
in vec2 vUv; out vec4 o;
int rowOf(int y) {
  if (y == 0 || y == 8) return 255;
  if (y == 7) return 0;
  if (y == 6) return 127; if (y == 5) return 65; if (y == 4) return 93; if (y == 3) return 69; if (y == 2) return 125; if (y == 1) return 1;
  return 0;
}
float cell(ivec2 c) { c.x = c.x & 7; if (c.y < 0 || c.y > 8) return 1.; return (rowOf(c.y) >> c.x & 1) == 1 ? 1. : 0.; }
void main() {
  vec2 p = vUv * vec2(8., 9.); float s = 0., w = 0.;
  for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) { vec2 q = vec2(x, y) * .055; float g = exp(-dot(q, q) * 26.); s += g * cell(ivec2(floor(p + q))); w += g; }
  s /= w;
  vec3 n = hash3(ivec3(gl_FragCoord.xy, 9));
  o = vec4(smoothstep(.12, .88, s) * 13. + (n.x - .5) * .25, 0., 0., .5);
}`;

// height -> normal, shading of the hollows, tint, roughness; packed small
const PACK = /* glsl */ `
${COMMON}
uniform sampler2D uH; uniform vec2 uSizeMm; uniform float uAo;
in vec2 vUv; layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oN;
void main() {
  ivec2 sz = textureSize(uH, 0); vec2 px = 1. / vec2(sz);
  vec4 c = texture(uH, vUv);
  #define HH(x, y) textureLod(uH, vUv + vec2(x, y) * px, 0.).r
  vec2 mm = uSizeMm * px;
  vec2 g = vec2((HH(1, 0) - HH(-1, 0)) * 2. + HH(1, 1) + HH(1, -1) - HH(-1, 1) - HH(-1, -1), (HH(0, 1) - HH(0, -1)) * 2. + HH(1, 1) + HH(-1, 1) - HH(1, -1) - HH(-1, -1)) / (8. * mm);
  float occ = 0.; const int R = 5; const int D = 12; float phi = hash3(ivec3(gl_FragCoord.xy, 3)).x;
  for (int d = 0; d < D; d++) {
    float a = (float(d) + phi) / float(D) * TAU; vec2 dir = vec2(cos(a), sin(a)); float hor = 0.;
    for (int r = 0; r < R; r++) { float dist = 1.6 * pow(2.1, float(r)); vec2 q = vUv + dir * dist * px; hor = max(hor, (textureLod(uH, q, 0.).r - c.r) / (dist * mm.x) * (1. - float(r) / float(R + 2))); }
    occ += hor / sqrt(1. + hor * hor);
  }
  float ao = sat(1. - uAo * occ / float(D));
  float fine = c.r - textureLod(uH, vUv, 5.).r;
  oA = vec4(sat(c.a), sat(c.b * .8 + c.g * .35), sat(.5 + fine * .03), ao);
  oN = vec4(sat(-g * .42 + .5), sat(.5 + .3 * (c.a - .5) - .22 * c.g), c.g);
}`;

export interface StoneTextures { side: THREE.Texture[]; top: THREE.Texture[]; key: THREE.Texture[]; targets: THREE.WebGLRenderTarget[] }

export const SIDE_M = 2.6, TOP_M = 2.2; // metres per tile

export function bakeStone(r: THREE.WebGLRenderer, size: number, aniso: number): StoneTextures {
  const targets: THREE.WebGLRenderTarget[] = [];
  const make = (frag: string, w: number, h: number, mm: [number, number], ao: number) => {
    const height = makeRT(w, h, { wrap: THREE.RepeatWrapping, mips: true });
    const draw = new Pass(frag, {}, { name: 'bake' });
    draw.render(r, height);
    const out = makeRT(w, h, { wrap: THREE.RepeatWrapping, mips: true, type: THREE.UnsignedByteType, count: 2, aniso });
    const pack = new Pass(PACK, { uH: { value: height.texture }, uSizeMm: { value: new THREE.Vector2(...mm) }, uAo: { value: ao } }, { name: 'pack' });
    pack.render(r, out);
    height.dispose(); draw.mat.dispose(); pack.mat.dispose();
    targets.push(out);
    return out.textures;
  };
  const side = make(SURFACE(false), size, size, [SIDE_M * 1000, SIDE_M * 1000], 1.15);
  const top = make(SURFACE(true), size, size, [TOP_M * 1000, TOP_M * 1000], 1.2);
  const key = make(KEY, 256, 288, [280, 315], 0.9);
  r.setRenderTarget(null);
  return { side, top, key, targets };
}
