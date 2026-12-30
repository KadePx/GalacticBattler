// The land: every pixel looks down through a stack of thin sheets, each cut along a height line.
import * as THREE from 'three';
import { linear, vec as lin } from '../colour';
import { FH, FW } from '../paper';
import { HEAD } from './glsl';
import { TOWNS, type Uniforms } from './uniforms';

export type Defines = Record<string, string | number>;
const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const flatV = 'out vec2 vU; void main(){ vU = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }';
/** Draws one shader over a whole target. */
export class Pass {
  readonly mat: THREE.ShaderMaterial; readonly scene = new THREE.Scene(); readonly cam = new THREE.Camera();
  constructor(frag: string, uniforms: Record<string, THREE.IUniform>, defines: Defines = {}) { this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: flatV, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false }); const m = new THREE.Mesh(tri, this.mat); m.frustumCulled = false; this.scene.add(m); }
  to(R: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void { R.setRenderTarget(target); R.render(this.scene, this.cam); }
}

/** Something that wears a paint, to have its shader built before the real things are there. */
export const stand = (m: THREE.Material): THREE.Mesh => new THREE.Mesh(tri, m);

/** Smooths the coarse height field with curves instead of straight lines, and keeps its slope beside it. */
export function makeField(): { pass: Pass; bake(R: THREE.WebGLRenderer, F: Float32Array<ArrayBuffer>): THREE.Texture } {
  const s: { value: THREE.Texture | null } = { value: null }, pass = new Pass(`precision highp float; precision highp sampler2D; uniform sampler2D s; in vec2 vU; out vec4 o;
    vec4 B(float t){ float u=1.-t; return vec4(u*u*u, 3.*t*t*t-6.*t*t+4., -3.*t*t*t+3.*t*t+3.*t+1., t*t*t)/6.; }
    vec4 D(float t){ float u=1.-t; return vec4(-3.*u*u, 9.*t*t-12.*t, -9.*t*t+6.*t+3., 3.*t*t)/6.; }
    void main(){ ivec2 n=ivec2(${FW},${FH}); vec2 g=vU*vec2(n)-.5, b=floor(g), f=g-b; vec4 ax=B(f.x), ay=B(f.y), dx=D(f.x), dy=D(f.y); float h=0., gx=0., gy=0.;
      for(int j=0;j<4;j++) for(int i=0;i<4;i++){ float v=texelFetch(s, clamp(ivec2(b)+ivec2(i-1,j-1), ivec2(0), n-1), 0).r; h+=v*ax[i]*ay[j]; gx+=v*dx[i]*ay[j]; gy+=v*ax[i]*dy[j]; }
      float hi=floor(h+.3); o=vec4(hi, gx, gy, h-hi); }`, { s });
  return { pass, bake(R, F) {
    const src = new THREE.DataTexture(F, FW, FH, THREE.RedFormat, THREE.FloatType), rt = new THREE.WebGLRenderTarget(FW * 2, FH * 2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    src.needsUpdate = true; s.value = src; pass.to(R, rt); R.setRenderTarget(null); s.value = null; src.dispose(); pass.mat.dispose(); return rt.texture;
  } };
}

/** Wide shadows and sky light for hills, worked out once per change of sun. */
export function makeMacro(U: Uniforms): { tex: THREE.Texture; pass: Pass; draw(R: THREE.WebGLRenderer): void } {
  const rt = new THREE.WebGLRenderTarget(FW / 2, FH / 2, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const p = new Pass(HEAD + `in vec2 vU; out vec4 o; float hv(vec2 q, float l){ float f=fld(q,l).x; return uVy*(f>0. ? Yc(f+.45) : -.28+.5*f); }
    void main(){ vec2 p=(vU-.5)*FS; float y=hv(p,1.), occ=0., te=uSun.y/length(uSun.xz); vec2 d=normalize(uSun.xz);
      float s=2.5; for(int n=0;n<26;n++){ float h=hv(p+d*s, clamp(log2(s*.12),0.,5.)); occ=max(occ, smoothstep(-1.,1.,(h-y-s*te-.35*uVy)/(s*uPen*1.3+.3))); s*=1.17; }
      float sky=0.; for(int a=0;a<14;a++){ float t=float(a)*.4488; vec2 e=vec2(cos(t),sin(t)); float m=0., r=2.5; for(int n=0;n<7;n++){ m=max(m,(hv(p+e*r, clamp(log2(r*.3),0.,5.))-y)/r); r*=1.75; } sky+=1.-m/sqrt(1.+m*m); }
      o=vec4(1.-occ*.82, sky/14., 0., 1.); }`, U, { SUNS: 7, TAPS: 12 });
  return { tex: rt.texture, pass: p, draw: (R) => p.to(R, rt) };
}

/** A loose cover over the land that tells each pixel where to start looking: how high, and how far away. Whoever stands under it sees its inside, and starts at the eye. full: whether this device can draw into full floats; half ones will do. */
export function makeCover(U: Uniforms, full: boolean): { rt: THREE.WebGLRenderTarget; scene: THREE.Scene; fill(cover: { position: Float32Array; index: Uint32Array }): void } {
  const g = new THREE.BufferGeometry(), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uVy: U.uVy, uCam: U.uCam }, side: THREE.DoubleSide, vertexShader: 'uniform float uVy; out vec3 vP; void main(){ vP=position; vP.y*=uVy; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }', fragmentShader: 'precision highp float; uniform vec3 uCam; in vec3 vP; out vec4 o; void main(){ o=gl_FrontFacing?vec4(vP.y,length(vP-uCam),0.,1.):vec4(1e4,0.,0.,1.); }' })); m.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(m); return { rt: new THREE.WebGLRenderTarget(4, 4, { type: full ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), scene, fill(c) { g.setAttribute('position', new THREE.BufferAttribute(c.position, 3)); g.setIndex(new THREE.BufferAttribute(c.index, 1)); } };
}

// climates: colour of the sheet, and which sheet lies on top where two meet
const CL: [colour: string, rank: number][] = [['#ffffff', 0], ['#e9f1f7', 9], ['#c0c8a6', 4], ['#4b8d78', 8], ['#cdc793', 3], ['#7dab6b', 7], ['#478f72', 8.5], ['#b6c67e', 5], ['#dccb86', 3.5], ['#e8b48c', 2], ['#d99f6e', 2.5], ['#97b968', 6.5], ['#eabf64', 3], ['#f4b387', 1], ['#5fa56d', 7.5], ['#3f9a72', 9], ['#90c0a5', 1.5], ['#b0a0a0', 8.8], ['#fff', 0]];
export const climates = (): { pal: THREE.Vector3[]; rank: number[] } => ({ pal: CL.map(([c]) => new THREE.Vector3(...linear(c))), rank: CL.map((c) => c[1]) });

// AFAR leaves out what cannot be seen from high up: streets, flowers, foam near by, the banks of rivers. That version is built many times quicker, so the page can begin with it.
export const LAND = /* glsl */ `
in vec3 vDir; layout(location=0) out vec4 oC;
uniform sampler2D uStart, uB0, uB1, uI0, uI1, uWet, uP; uniform vec3 uPal[19]; uniform float uRank[19]; uniform mat4 uVP; uniform vec3 uSky0, uSkyM, uSky1; uniform vec2 uTurn; uniform vec3 uRose; uniform vec4 uTA[TOWNS]; uniform sampler2D uBl; uniform float uFine, uPeak; uniform sampler2D uTop;
const vec3 SEA[8] = vec3[8](${['#86d2c4', '#49b2b0', '#2b98a3', '#1d8092', '#166c82', '#125b72', '#104d64', '#0e4157'].map(lin).join(',')});
const vec3 SAND = ${lin('#f7e6c4')}, CORE = ${lin('#fff8ea')}, YARD = ${lin('#f6e3c3')}, YARD0 = ${lin('#ecd09a')}, RIV = ${lin('#3a98a2')}, FOAM = ${lin('#eefbf5')};
void pick(vec2 p, out int a, out int b, out float d) {
  p += (vec2(vn(p * .42 + 3.), vn(p * .42 + 47.)) - .5) * 2. + (vec2(vn(p * 1.4 + 11.), vn(p * 1.4 + 71.)) - .5) * .3; // borders wander
  vec2 uv = muv(p); vec4 u = textureLod(uB0, uv, 0.), v = textureLod(uB1, uv, 0.); float m1 = -1., m2 = -1.; int c1 = 0, c2 = 0;
  for (int k = 0; k < 8; k++) { float w = k < 4 ? u[k] : v[k - 4]; if (w > m1) { m2 = m1; c2 = c1; m1 = w; c1 = k; } else if (w > m2) { m2 = w; c2 = k; } }
  ivec2 t = clamp(ivec2(p + MAP * .5), ivec2(0), ivec2(MAP) - 1); vec4 iu = texelFetch(uI0, t, 0), iv = texelFetch(uI1, t, 0);
  a = int((c1 < 4 ? iu[c1] : iv[c1 - 4]) * 255. + .5); b = int((c2 < 4 ? iu[c2] : iv[c2 - 4]) * 255. + .5); d = (m1 - m2) * 2.; if (b == 0 || b == a) d = 9.;
}
// paper tooth: about the same size on screen at any distance
vec4 tooth(vec2 p, float px) { float l = log2(max(px, .003) * 700.), a = floor(l), f = l - a, s = exp2(-a); return mix(textureLod(uP, p * s, .4), textureLod(uP, p * s * .5 + .37, 0.), f); }
vec3 li3(vec3 c) { return c * c * (c * .305 + .695); }
float fat(float px) { return clamp(px * 1.5 - .34, 0., .95); } // from far away rivers are drawn a little wider, so they stay whole lines
float wetAt(vec2 p) { return (textureLod(uWet, muv(p), 0.).r * 255. - 128.) / 127. * 3.; }
vec3 tone(int id, int i) { int L = i / 3, k = i - L * 3; vec3 c = uPal[id]; c *= mix(vec3(.9, .965, .985), vec3(1.08, 1.05, .98), clamp(float(L) / 7., 0., 1.)); c = mix(c, k == 0 ? c * vec3(.77, .87, .9) : k == 1 ? c * vec3(.9, .94, .92) : c, uPx); return c * (.95 + .09 * h1(vec2(float(i) * 1.7, float(id)))); }

vec3 light(vec3 alb, vec3 N, float sun, float sky, vec2 p, float lamp) { float nl = max(dot(N, uSun), 0.); return alb * (sunFor(alb) * sun * nl + mix(uGndC, uSkyC, N.y * .5 + .5) * warmAo(clamp(sky, 0., 1.), alb) * max(sky, 1.) + lampC(lamp) * (.35 + .65 * sky)); }
// the last of the sea runs up the beach in scalloped sheets
float surf(vec2 p, float off, float px) { float r = 0.;
  #ifndef FAST
  if (off > 3.4) return 0.;
  if (px < .16) { float L = .42 + .14 * sin(uTime * .6), m = off - L; vec2 g = floor(p / .92); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 id = g + vec2(x, y), c = (id + .5 + (vec2(h1(id + 3.3), h1(id + 8.1)) - .5) * .5) * .92; vec4 s = fld(c, 0.); vec2 mv = s.yz * (-L / 3.5 - s.x) / max(dot(s.yz, s.yz), 1e-4); if (dot(mv, mv) > .9) continue; m = min(m, length(p - c - mv) - .36 - .2 * h1(id + 5.7)); }
    float thin = off - L - 1.05 - .22 * sin(vn(p * .62) * 11.); float cy = fract(uTime * .11), b = abs(off - mix(3.1, L + .7, cy) + .16 * sin(vn(p * .8) * 9.)) - .055 * sin(cy * 3.1416); return max(max(clamp(-m / px + .5, 0., 1.), .36 * clamp(-thin / px + .5, 0., 1.)), .8 * clamp(-b / px + .5, 0., 1.) * sin(cy * 3.1416)); }
  #endif
  for (int n = 0; n < 2; n++) { float ph = uTime * .35 + float(n) * .5, cy = fract(ph), sc = (n == 0 ? .34 : .22) * abs(sin(dot(p, vec2(2.1, 1.5)) * (1. + float(n) * .3) + vn(p * .7 + float(n) * 9.) * 3.)), w = n == 0 ? off - .4 - .16 * sin(uTime * .7 + vn(p * .3) * 6.) - sc : abs(off - mix(2.4, .8, cy) - sc * .8) - .06 * sin(cy * 3.1416); r = max(r, clamp(-w / px + .5, 0., 1.) * (n == 0 ? 1. : .8 * sin(cy * 3.1416))); if (n == 0) r = max(r, .36 * clamp((.55 - w) / px + .5, 0., 1.)); } return r; }

// a town lies on a sheet of its own. x: how much of this pixel it covers, y: which town, z: distance to its edge
float aux3(float t) { return (t * 255. - 128.) / 127.; }
vec3 paved(int i, vec2 p, float px) {
  int t = int(texelFetch(uAux, clamp(ivec2((p + MAP * .5) * 2.), ivec2(0), ivec2(MAP * 2.) - 1), 0).g * 255. + .5) - 1; vec4 x = textureLod(uAux, muv(p), 0.); float g = smoothstep(.04, .9, uTB[max(t, 0)].w), pl = mix(aux3(x.a), aux3(x.b), g) * 3., on = clamp(-pl / px + .5, 0., 1.);
  return t < 0 || i < 1 || abs(float(i) - floor(uTB[t].z)) > fract(uTB[t].z) * 16. + .5 ? vec3(0., 0., 9.) : vec3(on, float(t), pl); }
// a point in the town's own street plan, and the distance to the edge of the block it is in
const vec2 BL = vec2(3.7, 2.7);
vec2 plan(int t, vec2 p) { vec2 d = p - uTA[t].xy, r = vec2(dot(d, uTA[t].zw), dot(d, vec2(-uTA[t].w, uTA[t].z))), q = r; for (int n = 0; n < 4; n++) q = r - vec2(.55 * sin(q.y * .4 + uTB[t].x), .5 * sin(q.x * .36 + uTB[t].y)); return q; }
float isle(int t, vec2 q, out float kind) { vec2 b = floor(q / BL + .5), e = abs(q - b * BL) - BL * .5 + .53; kind = texelFetch(uBl, ivec2(int(b.y) * 16 + int(b.x) + 136, t), 0).r * 255.; if (kind < .5 || kind > 2.5 + uTB[t].w * 200.) { kind = 0.; return 9.; } return length(max(e, 0.)) + min(max(e.x, e.y), 0.) - .16; }
#ifdef AFAR
vec3 streets(vec3 soil, int t, vec2 p, float px, vec2 dir) { return mix(YARD0, YARD, smoothstep(0., .5, uTB[t].w)) * .97; }
#else
vec3 streets(vec3 soil, int t, vec2 p, float px, vec2 dir) {
  vec2 q = plan(t, p), f = abs(q - floor(q / BL + .5) * BL); float st = min(BL.x * .5 - f.x, BL.y * .5 - f.y), kind, k2, is = isle(t, q, kind), near = smoothstep(.14, .05, px); vec3 way = mix(YARD0, YARD, smoothstep(0., .5, uTB[t].w)), c = way * mix(1., .93, near * smoothstep(.02, .0, st - .27));
  c *= 1. - .3 * near * clamp((.014 - abs(st - .27)) / px + .5, 0., 1.); if (px < .035) { vec2 b = q / vec2(.13, .075); b.x += .5 * mod(floor(b.y), 2.); vec2 e = (.5 - abs(fract(b) - .5)) * vec2(.13, .075); c *= 1. - .13 * smoothstep(.035, .012, px) * (1. - smoothstep(.002, .008 + px, min(e.x, e.y))); }
  #ifndef FAST
  c *= mix(vec3(1.), vec3(.55, .58, .66), smoothstep(.03 + px, -.03 - px, isle(t, plan(t, p + dir * .085), k2)) * smoothstep(-px, px, is));
  #endif
  if (kind > .5) { vec3 g; if (kind < 1.5) { vec2 d = q - floor(q / BL + .5) * BL, w = fract(vec2(d.x + d.y, d.x - d.y) / .34) - .5; g = mix(way * vec3(.97, .9, .84), way * vec3(.86, .76, .72), .5 + .5 * near * (clamp(w.x * w.y * 9., -.5, .5) * 2.)); g = mix(g, way * vec3(.8, .66, .62), clamp((.02 - abs(is + .11)) / px + .5, 0., 1.) * near); } else { g = mix(soil * 1.04, li3(vec3(.52, .7, .42)), .45); g *= .93 + .16 * vn(p * 3.1); }
    g = mix(g, CORE, .55 * (1. - smoothstep(.016, .016 + px, -is))); c = mix(c, g, clamp(-is / px + .5, 0., 1.)); }
  return mix(way * .97, c, uFine); }
#endif
// little crests cut into the sea, about the same size on screen at any distance: they rise, drift and sink
float crest(vec2 p, float s, float px) {
  #ifdef AFAR
  return 0.;
  #else
  if (length(p - uRose.xy) < uRose.z) return 0.; vec2 g = p / s, id = floor(g), f = fract(g) - .5; float h = h1(id + 1.7); if (h > .34) return 0.; float t = uTime * .1 + h * 60., cy = fract(t), n = floor(t); f -= (vec2(h1(id + n * 3.1 + 5.), h1(id + n * 7.7 + 9.)) - .5) * .56; f = vec2(f.x * uTurn.x - f.y * uTurn.y, f.x * uTurn.y + f.y * uTurn.x); f.x -= (cy - .5) * .1; float w = .072, x = f.x * 3.1416 / w, q = abs(cos(x)); if (abs(x) > 4.7124) return 0.; float A = .036 * (1. - .16 * abs(x) / 3.1416), d = max(-(f.y + A * q), f.y + .3 * A * q) * s; return clamp(-d / px + .5, 0., 1.) * smoothstep(0., .25, cy) * smoothstep(1., .75, cy) * uFine;
  #endif
}
// the sun or the moon on the sea: a path of small paper scales, long and close together in the middle, few and short at its edges
float glint(vec2 p, float s, float px, float k) { vec2 q = vec2(p.x * uTurn.x - p.y * uTurn.y, p.x * uTurn.y + p.y * uTurn.x) / s; q.y *= 2.7; float row = floor(q.y); q.x += h1(vec2(row, 3.7)) + uTime * .012 * (h1(vec2(row, 8.1)) - .5); vec2 id = vec2(floor(q.x), row), f = fract(q) - .5; float h = h1(id + 2.3), w = .47 * smoothstep(h * .85, h * .85 + .45, k) * (.72 + .28 * sin(uTime * (.4 + h * .5) + h * 40.)); if (w < .05) return 0.; float x = f.x / w, d = (abs(f.y) / 2.7 - .072 * min(1., w * 3.) * (1. - x * x)) * s; return clamp(-d / px + .5, 0., 1.); }
// little cuts folded up from the sheet, so open ground is never bare
void flaps(inout vec3 c, vec2 p, float px, float many) {
  #ifndef AFAR
  if (px > .085) return; vec2 g = p / .74, id = floor(g), f = fract(g) - .5; if (h1(id + .5) > many) return; vec2 o = (vec2(h1(id + 3.1), h1(id + 7.7)) - .5) * .5, q = (f - o) * .74; float r = .07 + .05 * h1(id + 11.), k = smoothstep(.085, .05, px) * uFine; q.x += q.y * (h1(id + 5.) - .5); float a = max(length(q) - r, r * .92 - length(q - vec2(0., r * .5))), b = max(length(q - vec2(.02, .035)) - r, r * .92 - length(q - vec2(.02, .035 + r * .5))); c *= 1. - .34 * k * clamp(-b / (px * 1.6) + .5, 0., 1.); c = mix(c, c * 1.32 + .02, k * clamp(-a / px + .5, 0., 1.));
  #endif
}

// open ground close by: drifts of a second paper. The lighter ones are glued onto the sheet, the darker ones cut out of it, both with a small shadow and no pale edge, or else they would look like paths
float drift(vec2 p) { vec2 w = p + (vec2(vn(p * .8 + 13.), vn(p * .8 + 57.)) - .5) * 1.1; return vn(w * .23 + 90.) * .74 + vn(w * .71 + 17.) * .26; }
void drifts(inout vec3 c, vec2 p, float px, vec2 dir) {
  #ifndef AFAR
  float near = smoothstep(.13, .07, px) * uFine; if (near <= 0.) return; float m = drift(p), k = m > .51 ? 1. : -1.; if (abs(m - .51) < .03) return;
  vec2 g = (vec2(drift(p + vec2(.2, 0.)), drift(p + vec2(0., .2))) - m) * 5. * k; float l = max(length(g), .09), d = (m * k - (k > 0. ? .61 : -.41)) / l, on = clamp(d / px + .5, 0., 1.); // d: how far inside
  float r = .02 + px, q = clamp((d + dot(g, dir) / l * .06) / r + .5, 0., 1.); c *= mix(vec3(1.), vec3(.6, .67, .72), near * (k > 0. ? q * (1. - on) : (1. - q) * on * .8));
  c = mix(c, c * (k > 0. ? vec3(1.17, 1.13, 1.) : vec3(.8, .89, .87)), on * near);
  #endif
}

// meadows: small cut flowers in loose drifts
void bloom(inout vec3 c, vec2 p, float px, vec2 dir) { if (px > .034) return; float m = vn(p * .33 + 5.) + .35 * vn(p * 1.3 + 31.); if (m < .84) return; float near = smoothstep(.034, .02, px) * uFine; vec2 g = p / .23, id = floor(g); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 q = id + vec2(x, y); float h = h1(q + 17.3); if (h > (m - .84) * 3.2) continue; vec2 o = (q + .5 + (vec2(h1(q + 2.9), h1(q + 6.1)) - .5) * .8) * .23, d = p - o; float R = .026 + .016 * h1(q + 9.7), a = atan(d.y, d.x) + h * 40., r = length(d), e = r - R * (.78 + .22 * cos(a * 5.)), k = h1(q + 4.4); vec2 s = d + dir * .035; float es = length(s) - R; c *= 1. - .32 * near * clamp(-es / (px * 2.) + .5, 0., 1.); vec3 pt = k < .42 ? vec3(.93, .9, .82) : k < .72 ? vec3(.93, .62, .13) : k < .88 ? vec3(.86, .28, .3) : vec3(.52, .36, .72); c = mix(c, pt, near * clamp(-e / px + .5, 0., 1.)); c = mix(c, k < .42 ? vec3(.9, .55, .1) : pt * .62, near * clamp((R * .34 - r) / px + .5, 0., 1.)); } }

// The upper side of a sheet. mac: wide light and shade; sun, lamp: how much of either gets here; a, b, d: the climates and how far it is to where they meet.
vec3 topOf(int i, vec3 P, vec4 s, float px, float wd, vec2 k, vec3 V, vec2 mac, float sun, float lamp, int a, int b, float d) {
  vec2 p = P.xz, dir = uSun.xz / uSun.y; float g0 = max(length(s.yz), 1e-4), g = max(g0, i < 0 ? .02 : .012), own = (s.x - thr(i)) / g; vec2 out2 = -s.yz / g0;
  // shade from the sheets above: strongest where the next one starts
  float o = 0.; for (int n = 0; n < 2; n++) { int j = i + (n == 0 ? 1 : 3); float dh = top(j) - P.y, d = (thr(j) - s.x) / g; o = max(o, (n == 0 ? .42 : .34) * (1. - smoothstep(0., dh * 3.4, d)) + (n == 0 ? .3 : .1) * smoothstep(dh * .1, -dh * .7, d) + (n == 0 ? .16 * exp(-max(d, 0.) / (.05 + px * .8)) : 0.)); } o = min(o, DEEP);
  float sky = (1. - o) * mix(.35, 1., mac.y); vec4 t = tooth(p, px); vec3 N = vec3((vn(p * .07) - .5) * .16, 1., (vn(p * .07 + 9.) - .5) * .16), c = vec3(0.), res = vec3(0.); float grain = 1. + (t.z - .5) * .42 + (vn(p * .16) - .5) * .06;
  float curl = exp(-max(own, 0.) / (.35 + px)); N.xz += out2 * curl * .3 + (t.xy - .5) * 1.5;
  float ot = (s.x - thr(i)) / max(g0, .002), rw = max(.035, px * .45), ew = max(px, wd), e0 = max(ot - ew * .5, 0.), e1 = max(ot, 0.) + ew * .5, rim = clamp((min(e1, rw) - e0) / (e1 - e0), 0., 1.) * (.4 + .6 * uPx) * (i < -3 ? max(.25, 1. + float(i + 3) * .25) : 1.);
  if (i < 0) { // the sea is stacked paper too, glossy, with foam cut in scallops along the shore
    int q = min(7, -i - 1); c = mix(SEA[q] * (.97 + .06 * vn(p * .013 + float(q) * 3.)), vec3(.05, .2, .3), .3 * uDusk); if (q > 0) { float l = log2(px * 125.), a = floor(l), f = l - a, s0 = exp2(a), of = px * 1.6;
    #ifndef FAST
    c *= 1. - .3 * ((1. - f) * crest(p + dir * of, s0, px * 1.5) + f * crest(p + dir * of, s0 * 2., px * 1.5));
    #endif
    c = mix(c, FOAM, .62 * ((1. - f) * crest(p, s0, px) + f * crest(p, s0 * 2., px))); } N = normalize(N); c *= grain; c = mix(c, mix(c, FOAM, .5), rim * .8);
    { float k2 = smoothstep(.15, .045, px) * smoothstep(-6.5, -3., s.x), rp = (s.x * 6.5 - uTime * .09 + (vn(p * .13) - .5) * 1.6) * 6.2832; N.xz += out2 * cos(rp) * .24 * k2 * smoothstep(.02, .07, g0) * (1. - .55 * uNight); c *= 1. + .05 * k2 * sin(rp) * (1. - .5 * uNight); N = normalize(N); }
    if (q == 0) { float off = -s.x * 3.5, sf = surf(p, off, px * 1.2);
    #ifndef FAST
    { float h = .085 * uVy + px; c *= mix(vec3(1.), vec3(.55, .68, .74), surf(p + dir * h, off - 3.5 * dot(s.yz, dir) * h, .05 + px * 2.) * (1. - sf)); }
    #endif
    c = mix(c, FOAM, sf * (.4 + .6 * sun)); } // in the shade the sea shows through it
    res = light(c, N, sun, sky, p, lamp) + lampC(lamp) * .1;
    #ifndef AFAR
    { vec3 h = normalize(uSun + V); vec2 e = h.xz / max(h.y, .05); float k = exp(-dot(e, e) * 16.) * sun; if (k > .02) { float l = log2(px * 46.), a = floor(l), f = l - a, s0 = exp2(a); res = mix(res, mix(res * 2. + uSunC * vec3(.1, .14, .15), uSunC * .42, max(uDusk, uNight)), .8 * ((1. - f) * glint(p, s0, px, k) + f * glint(p + 7.3, s0 * 2., px, k))); } }
    #endif
  } else {
    // each climate is its own sheet; where two meet the higher one casts a small shadow
    bool up = b == 0 || uRank[a] >= uRank[b]; int hiB = up ? a : b, loB = up ? b : a; float sd = up ? d : -d, cov = clamp(sd / px + .5, 0., 1.);
    vec3 cH = i == 0 ? mix(SAND, uPal[hiB], .22) : tone(hiB, i), cL = loB == 0 ? cH : i == 0 ? mix(SAND, uPal[loB], .22) : tone(loB, i);
    #ifdef AFAR
    if (loB > 0 && i > 0) cL *= 1. - .3 * exp(-d / (.25 + px));
    #else
    if (loB > 0 && i > 0) { float th = max(.16 * uVy, px * 1.2), r = th * .45 + px * .5; int a2, b2; float d2; pick(p + dir * th, a2, b2, d2); float q = uRank[a2] > uRank[loB] ? d2 : b2 > 0 && uRank[b2] > uRank[loB] ? -d2 : -9.; cL *= mix(vec3(1.), vec3(.5, .56, .62), smoothstep(-r, r, q)) * (1. - .2 * exp(-d / (.25 + px))); cH = mix(cH, CORE, .36 * (1. - smoothstep(rw * .8, rw * .8 + px, abs(sd)))); }
    #endif
    c = mix(cL, cH, cov); int id = up ? a : b; vec3 bare = c;
    if (i > 0) { if (id == 9 || id == 10 || id == 12 || id == 13) { float k2 = smoothstep(.2, .06, px), f = p.y * 3.1 + p.x * .9 + vn(p * .35) * 7.; N.xz += vec2(.28, .96) * cos(f) * .2 * k2; } if (id == 1) { float k2 = smoothstep(.16, .05, px), f = p.x * 2.3 - p.y * 1.4 + vn(p * .28) * 9.; N.xz += vec2(.86, -.5) * cos(f) * .12 * k2; c *= 1. + (.05 * sin(f)) * k2; } if (id != 1 && id != 17) drifts(c, p, px, dir); if (id != 1 && id != 17) flaps(c, p, px, id == 7 || id == 16 ? .5 : id == 9 || id == 13 ? .1 : .3);
      #ifndef FAST
      if (id != 1 && id != 17 && id != 9 && id != 10 && id != 13 && id != 16 && id != 2) bloom(c, p, px, dir);
      #endif
    }
    N = normalize(N);
    vec3 soil = c, pv = paved(i, p, px), yard = YARD; if (pv.x > 0.) yard = streets(uPal[id], int(pv.y + .5), p, px, dir);
    #ifndef AFAR
    if (pv.z > 0. && pv.z < 1.) { float th = max(.09, px), q = paved(i, p + dir * th, px).x; c *= mix(vec3(1.), vec3(.56, .6, .64), q); }
    #endif
    c = mix(c, yard, pv.x); c = mix(c, CORE, .5 * pv.x * (1. - smoothstep(.03, .03 + px, -pv.z)));
    c *= grain; c = mix(c, id == 1 ? vec3(.5, .67, .82) : CORE, rim * .55);
    // rivers and lakes are cut out of the sheet; roads cross them on top
    float wide = fat(px), w = wetAt(p) - wide, hole = clamp(-w / px + .5, 0., 1.);
    #ifdef AFAR
    res = light(mix(c, RIV * mix(vec3(.5, .5, .58), vec3(1.), smoothstep(.2, 1., -w)) * grain, hole), N, sun, sky, p, lamp); } // as dark as their banks make them
    #else
    if (uPx > .01 && abs(w) < rw + px) { vec2 gw = vec2(wetAt(p - vec2(.12, 0.)) - wetAt(p + vec2(.12, 0.)), wetAt(p - vec2(0., .12)) - wetAt(p + vec2(0., .12))); c = mix(c, CORE, .5 * uPx * (1. - smoothstep(rw, rw + px, abs(w))) * smoothstep(.02, -.04, wetAt(p + gw / max(length(gw), 1e-4) * (w + .1)) - wide)); } vec3 dry = light(c, N, sun, sky, p, lamp);
    if (hole > 0.) { float dep = .2 * uVy; vec2 pw = p - k * dep; float w2 = wetAt(pw) - wide, bank = clamp(w2 / px + .5, 0., 1.), r = dep * .35 + px * .5, sh = 1. - smoothstep(-r, r, wetAt(pw + dir * dep)); vec3 wc = mix(RIV * grain, FOAM, .5 * crest(pw, 1.15, px) * smoothstep(-.12, -.3, w2) * smoothstep(.09, .04, px)); wc = mix(wc, FOAM, .8 * smoothstep(.02, .045, g0) * clamp((.05 + .09 * vn(pw * 6. + uTime * .7) - (thr(i + 1) - s.x) / g) / px + .5, 0., 1.)); vec3 h = normalize(uSun + V), Nw = normalize(vec3((t.xy - .5) * .9 + vec2(vn(pw * 1.3 + uTime * .3), vn(pw * 1.3 + 30. - uTime * .3)) * .2 - .1, 1.).xzy); vec3 lw = light(wc, N, sun * sh, sky * (.55 + .45 * smoothstep(0., .5, -w2)), pw, lamp) + uSunC * sun * sh * pow(max(dot(Nw, h), 0.), 70.) * mix(.3, .07, smoothstep(.02, .08, px)); vec2 gw = vec2(wetAt(pw - vec2(.25, 0.)) - wetAt(pw + vec2(.25, 0.)), wetAt(pw - vec2(0., .25)) - wetAt(pw + vec2(0., .25))); vec3 be = light(mix(bare * grain, CORE, .5), normalize(vec3(gw / max(length(gw), 1e-4), .45).xzy), sun * .8, sky, p, lamp); dry = mix(dry, mix(lw, be, bank), hole); }
    res = dry; }
    #endif
  return res;
}

vec3 edgeOf(int i, vec3 P, vec4 s, float v, float px, vec3 N, vec2 mac, float sun, float lamp, int a) { // the cut side of a sheet, v runs from its top down. Below -2: the dark between two sheets, and how far one looks into it
  bool dark = v < 0.; float far = dark ? smoothstep(0., 2.5, -2. - v) : 0.; vec3 c = i < 0 ? SEA[min(7, -i - 1)] : i == 0 ? SAND : tone(a, i); if (!dark) c = mix(c, i < 0 ? FOAM : CORE, i < 0 ? .34 : i == 0 ? .5 : .42);
  #ifndef AFAR
  float wr = wetAt(P.xz) - fat(px); if (i >= 0 && wr < px && !dark) { float f = v * THICK, near = smoothstep(.09, .035, px), run = smoothstep(.56, .7, vn(vec2(wr * 15. + 40., f * .9 - uTime * .5))) * near, foot = smoothstep(-.02 - px, .02 + px, f - .86 + .11 * abs(sin(wr * 13. + .5 * sin(uTime * .8)))); c = mix(c, mix(mix(RIV * 1.12, FOAM, .16 + .34 * run + .4 * smoothstep(.1, .02, f)), FOAM, .8 * foot), clamp(-wr / px + .5, 0., 1.)); } // a river hangs over the step
  #endif
  return light(c, dark ? vec3(0., 1., 0.) : N, sun * (1. - .35 * far), dark ? (.5 - .1 * far) * mix(.35, 1., mac.y) : max(1.75 - .85 * v, .62) * mix(1., mac.y, .5), P.xz, lamp * (dark ? 1. : 1.6));
}

#ifdef AFAR
vec3 skyOf(vec3 d) { return mix(uSky0, uSky1, smoothstep(0., .4, normalize(d).y)); }
#else
// the sky is paper as well: sheets torn along soft waves, paler towards the land, with the sun or the moon tucked in between
vec3 skyOf(vec3 d) {
  d = normalize(d); float az = atan(d.z, d.x), e = d.y, px = uPxA; vec3 c = uSky1; vec2 sn = normalize(uSun.xz), dn = normalize(d.xz); float r = length(vec2(dn.x * sn.y - dn.y * sn.x, e - .088)) + (dot(sn, dn) < 0. ? 9. : 0.); vec3 disc = uSunC / max(uSunC.r, max(uSunC.g, uSunC.b));
  if (uNight > .01) { vec2 g = vec2(az, e) * 70., id = floor(g), o = vec2(h1(id + 2.3), h1(id + 8.9)) * .6 + .2; float k = h1(id + .7), s = length(fract(g) - o) / 70.; c += uNight * step(.72, k) * (.25 + k) * clamp((.0011 * k - s) / px + .5, 0., 1.) * vec3(.75, .95, .9); }
  for (int i = 5; i >= 0; i--) {
    float f = float(i), h = .012 + .025 * f + .0032 * f * f + (.0032 + .0011 * f) * (sin(az * 5. + f * 2.1) + .6 * sin(az * 13. + f * 4.7 + uTime * .006) + .3 * sin(az * 31. + f * 1.3));
    if (i == 2) for (int k = 2; k >= 0; k--) { float R = .026 + .017 * float(k), q = clamp((R - r) / px + .5, 0., 1.); c *= 1. - .16 * (1. - q) * exp(-max(r - R, 0.) / .005); c = mix(c, mix(uSkyM, disc * mix(3.4, 1.1, uNight), k == 0 ? 1. : k == 1 ? .5 : .24), q); }
    vec3 s = f < 2.5 ? mix(uSky0, uSkyM, smoothstep(-.2, 2., f)) : mix(uSkyM, uSky1, (f - 2.) / 4.); float on = clamp((h - e) / px + .5, 0., 1.);
    c *= 1. - .2 * (1. - on) * exp(-max(e - h, 0.) / .0065); c = mix(c, s * (1. + .16 * (1. - smoothstep(px, px * 3.5, h - e))), on);
  }
  return c * (1. + (tooth(vec2(az, e) * 34., px * 34.).z - .5) * .26); }
#endif

// What the ray through a pixel meets, the nearest first: how high, how far down a cut (-1 on top of a sheet), how much of the pixel, and which sheet. The rest is worked out again from these: the less a pixel has to remember, the faster weak chips are.
vec4 H0, H1, H2, H3; int hits = 0;
void put(vec4 h) {
  #if HITS > 2
  if (hits == 0) H0 = h; else if (hits == 1) H1 = h; else if (hits == 2) H2 = h; else H3 = h;
  #else
  if (hits == 0) H0 = h; else H1 = h;
  #endif
  hits++; }
vec2 waves(int i, vec2 p) { return i < 0 ? vec2(sin(uTime * .33 + p.y * .06 + float(i)), cos(uTime * .29 + p.x * .05 + float(i) * 2.)) * min(.5, float(-i) * .1) : vec2(0.); }

void main() {
  vec3 ro = uCam, rd = vDir; vec2 k = rd.xz / rd.y, kx = dFdx(k), ky = dFdy(k), st = texelFetch(uStart, ivec2(gl_FragCoord.xy), 0).rg; float len = length(rd), T = 1., kp = uPxA * len / abs(rd.y), lod = 0., y0 = min(st.x, ro.y), low = ro.y - .5, lk = length(k); vec3 dr = rd / len, hit = ro; int i; bool level = dr.y > (uOpen < 1. ? -.004 : -.08);
  if (level || y0 > low) { // a ray this flat would slip through whole hills between one sheet and the next, and one that rises never meets a sheet from above: it walks along until paper stands higher than it is
    vec2 h = vec2(dr.x < 0. ? min(dr.x, -1e-6) : max(dr.x, 1e-6), dr.z < 0. ? min(dr.z, -1e-6) : max(dr.z, 1e-6)), e0 = (-.5 * FS - ro.xz) / h, e1 = (.5 * FS - ro.xz) / h; vec4 s = vec4(0.); int jn = 0, L = 3, met = level && dr.y < -.004 ? 2 : 0; // 1: met paper, 2: only the deep sea far out
    bool bare = st.y > 9e3; float t = max(bare ? .5 : max(st.y, .5), max(min(e0.x, e1.x), min(e0.y, e1.y)) + .01), end = uOpen < 1. || (bare && dr.y > 0.) ? 0. : min(max(e0.x, e1.x), max(e0.y, e1.y)) - .01, was = -99., go = 0., near = -.5, tn = 0., g = 0., px = 0., need = 0.; if (dr.y > 0.) end = min(end, (top0(sheetOf(uPeak)) - ro.y) / dr.y + 1.); else if (!level) end = min(end, (low - ro.y) / dr.y);
    for (int m = 0; m < WALK && t < end && met != 1; m++) { // the only way out: with a break in the middle, Intel's driver forgets what comes after the loop for some pixels, and light speckles run along the horizon
      vec3 P = ro + dr * t; px = uPxA * t; float S = exp2(float(L) + 2.); vec2 q = P.xz + FS * .5, sq = floor(q / S), e = ((sq + step(0., h)) * S - q) / h; float out1 = min(e.x, e.y) + .005 + t * 1e-6; int o = below(P.y + min(dr.y * out1, 0.) - px * .5) + 1; bool over = o >= 0 && thr0(o) >= texelFetch(uTop, ivec2(sq), L).r * uPeak;
      if (over) { t += out1; L = min(L + 1, 3); was = -99.; } // nothing in this square of land reaches up to the ray: on to the next
      else if (L > 0) L--;
      else {
        i = below(P.y + px * .5) + 1; lod = clamp(log2(px * 2.), 0., 4.); s = fld(P.xz + waves(i, P.xz), lod); g = dot(s.yz, dr.xz); need = thr0(i) - s.x; if (need <= 0. || i <= -8) met = 1; else {
        int j = sheetOf(s.x), u = below(P.y); float c = (top0(j) - P.y) / px; if (c > near) { near = c; tn = t; jn = j; } // the edge of a sheet right below: part of this pixel
        was = s.x; go = min((sqrt(g * g + 2. * BEND * need) - g) / BEND, out1); if (dr.y < -1e-5) go = min(go, (P.y - top0(u)) / -dr.y + .01); go = max(go, max(px * .7, .05)); t += go; } // as far as it may go, seeing how sharply land can bend upward
      }
    }
    if (met == 2) t = 1e5; i = max(below(ro.y + dr.y * t) + 1, -8); bool flat1 = met > 0 && (i <= -8 || was >= thr0(i)); // past the edge of the map the deep sea goes on to the horizon
    float a = 0., v = 0., deep = 1e3, wide = 0.;
    if (met > 0 && !flat1) { t -= clamp((s.x - thr0(i)) / max(g, 1e-3), 0., go); float y1 = top0(i), th = y1 - top0(i - 1), y = ro.y + dr.y * t; a = mix(clamp((min(y + px * .5, y1) - max(y - px * .5, y1 - THICK * th)) / px, 0., 1.), THICK, smoothstep(.5, 1.5, px / th)); v = (y1 - y) / (THICK * th); if (dr.y < 0.) deep = max(y - top0(i - 1), 0.) / -dr.y;
      #ifndef AFAR
      if (i >= 0) wide = clamp((fat(px) - wetAt(ro.xz + dr.xz * t)) / px + .5, 0., 1.); // a river hangs down here
      #endif
    }
    #if HITS > 2
    H0 = vec4(0.); if (near > -.49 && !(flat1 && jn == i)) { H0 = vec4(tn, 0., near + .5, float(jn)); T = .5 - near; hits = 1; }
    if (met > 0) { H1 = vec4(t, clamp(v, 0., 1. / THICK), T * wide, float(i)); T *= 1. - wide; H2 = vec4(t, clamp(v, 0., 1.), T * a, float(i)); T *= 1. - a; H3 = vec4(flat1 && dr.y < -1e-5 ? (top0(i) - ro.y) / dr.y : t, flat1 ? -1. : -2. - deep, T, float(flat1 ? i : i - 1)); T = 0.; hits = 4; } // came down on a flat sheet, or looks into the dark between two
    if (!level) { H0.x = ro.y + dr.y * H0.x; H1.x = ro.y + dr.y * H1.x; H2.x = ro.y + dr.y * H2.x; H3.x = ro.y + dr.y * H3.x; } // from here on by height, as on the way down
    #else
    if (met > 0) { bool face = !flat1 && max(a, wide) > .5; H0 = vec4(flat1 && dr.y < -1e-5 ? (top0(i) - ro.y) / dr.y : t, flat1 ? -1. : wide > .5 ? clamp(v, 0., 1. / THICK) : face ? .5 : -2. - deep, 1., float(flat1 || face ? i : i - 1)); T = 0.; hits = 1; } else if (level && near > -.49) { H0 = vec4(tn, 0., near + .5, float(jn)); T = .5 - near; hits = 1; }
    if (!level) H0.x = ro.y + dr.y * H0.x; // from here on by height, as on the way down
    #endif
    if (level && hits == 0) { oC = vec4(pk(skyOf(dr)), 1.); gl_FragDepth = 1.; return; }
  }
  if (!level && T >= CUT) { // the way down, sheet by sheet
  y0 = min(y0, low); i = uOpen < 1. ? min(56, int(48. * pow(clamp((uOpen - .22) / .44, 0., 1.), 1.43)) + 2) : below(y0); // while the land is being laid, sheets that have not started yet are left out
  lod = clamp(log2(kp * abs(ro.y - y0) * uFogK.w), 0., 4.);
  for (int m = 0; m < 80; m++) {
    float y = top(i), dy = y - ro.y; vec2 p = ro.xz + k * dy, wob = waves(i, p); vec4 s = fld(p + wob, lod); float w = (abs(dot(s.yz, kx)) + abs(dot(s.yz, ky))) * abs(dy) * .75 + 1e-5, a = i <= -8 ? 1. : clamp((s.x - thr(i)) / w + .5, 0., 1.);
    #ifndef AFAR
    if (i >= 0 && m > 0 && uOpen >= 1. && s.x > thr(i + 1)) { // under the lip of the sheet above: a river hangs down here as a strip of paper
      float full = top0(i + 1) - top0(i), back = clamp((s.x - thr(i + 1)) / max(dot(s.yz, -k), 1e-4), 0., full), px = kp * abs(dy), on = clamp((fat(px) - wetAt(p + k * back)) / px + .5, 0., 1.);
      if (on > .01) { put(vec4(y + back, (1. - back / full) / THICK, T * on, float(i + 1))); T *= 1. - on; if (T < CUT || hits == HITS) break; } }
    #endif
    if (lk > 5. && i >= -1 && m > 0 && s.x > thr0(i + 1)) { // the same, seen at a flat angle: the dark between two sheets, not what lies far inside
      float back = clamp((s.x - thr0(i + 1)) / max(dot(s.yz, -k), 1e-4), 0., top0(i + 1) - y), on = smoothstep(5., 11., lk);
      #if HITS <= 2
      on = step(.5, on);
      #endif
      if (on > .01) { put(vec4(y + back, -2. - back * lk, T * on, float(i))); T *= 1. - on; if (T < CUT || hits == HITS) break; } }
    if (a > .01) { put(vec4(y, -1., T * a, float(i))); T *= 1. - a; if (T < CUT || hits == HITS) break; }
    float th = THICK * (top0(i) - top0(i - 1)); if (s.x - thr(i) < -th * length(k) * (length(s.yz) + .3) - w) { i--; continue; } dy -= th; s = fld(ro.xz + k * dy + wob, lod); w = (abs(dot(s.yz, kx)) + abs(dot(s.yz, ky))) * abs(dy) * .75 + 1e-5; a = a > .99 ? 0. : max(clamp((s.x - thr(i)) / w + .5, 0., 1.) - a, 0.) / (1. - a);
    if (a > .01) { float back = clamp((s.x - thr(i)) / max(dot(s.yz, -k), 1e-4), 0., th); put(vec4(y - th + back, 1. - back / th, T * a, float(i))); T *= 1. - a; if (T < CUT || hits == HITS) break; } // step back to where the ray met the cut
    i--;
  } }
  vec3 c = vec3(0.), V = -dr; float sum = 0., cuts = 0., best = 0.; vec2 lean = k * min(1., 4. / lk);
  for (int n = 0; n < hits; n++) {
    #if HITS > 2
    vec4 h = n == 0 ? H0 : n == 1 ? H1 : n == 2 ? H2 : H3; if (h.z < .004) continue;
    #else
    vec4 h = n == 0 ? H0 : H1;
    #endif
    int i = int(h.w), a = 0, b = 0; float dy = h.x - ro.y, px = level ? uPxA * h.x : max(kp * abs(dy), 1e-4), d = 9.; bool cut = h.y >= 0., dark = h.y < -1.5; vec3 P = level ? ro + dr * h.x : vec3(ro.x + k.x * dy, h.x, ro.z + k.y * dy); if (!cut) P.y = top(i); vec4 s = fld(P.xz + waves(i, P.xz), lod); vec3 N = cut ? normalize(vec3(-s.y, .45 * max(length(s.yz), 1e-4), -s.z)) : vec3(0., 1., 0.); if (i > 0 || (i == 0 && !cut)) pick(P.xz, a, b, d);
    vec2 mac = macro(P.xz); float sun = min(sunOn(P.xz, P.y, i, px, lod), mac.x) * cloudSun(P) * propSun(P + N * uShK.w, 1.), lamp = lampAt(P.xz); // light and climate are looked up in one place for tops and cuts, which keeps the shader small
    vec3 q; if (cut || dark) q = edgeOf(i, P, s, h.y, px, N, mac, sun, lamp, a); else q = topOf(i, P, s, px, level ? px * max(1., abs(dot(s.yz, dr.xz)) / max(length(s.yz) * abs(dr.y), 1e-4)) : (abs(dot(s.yz, kx)) + abs(dot(s.yz, ky))) * abs(dy) * .75 / max(length(s.yz), .002), lean, V, mac, sun, lamp, a, b, d);
    c += h.z * q; sum += h.z; if (cut || dark) cuts += h.z; if (h.z > best) { best = h.z; hit = P; }
  }
  oC = vec4(haze(c / sum, hit), 1. - cuts / sum); vec4 cp = uVP * vec4(hit, 1.); gl_FragDepth = cp.z / cp.w * .5 + .5;
  if (level && T > .004) { oC = mix(vec4(pk(skyOf(dr)), 1.), oC, 1. - T); if (T > .5) gl_FragDepth = 1.; } // only where some sky shows
}`;
export function makeLandMesh(U: Uniforms): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(tri, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { TOWNS, DEEP: '.55' }, uniforms: U, vertexShader: 'uniform mat4 uIVP; uniform vec3 uCam; out vec3 vDir; void main(){ vec4 a=uIVP*vec4(position.xy,1.,1.); vDir=a.xyz/a.w-uCam; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: '#define PIXEL gl_FragCoord.xy\n#define WALK 160\n#define BEND .3\n' + HEAD + LAND, depthFunc: THREE.AlwaysDepth })); m.frustumCulled = false; m.renderOrder = -10; return m;
}
