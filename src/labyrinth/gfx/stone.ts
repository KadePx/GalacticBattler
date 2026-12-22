// The stone material, written to a small G-buffer (lighting happens later, once per pixel):
//   0 albedo (square-root encoded), roughness    1 world normal
//   2 hollow shading, metal, wetness, glow       3 screen motion since the last frame
import * as THREE from 'three';
import { BLOCK, BLOCK_VERT, COMMON } from './chunks';
import { HEAD, type U } from './core';
import { SIDE_M, TOP_M } from './stoneTex';

const VERT = /* glsl */ `${HEAD}${COMMON}${BLOCK}${BLOCK_VERT}
uniform mat4 uVP, uPrevVP, uJitVP;
out vec3 vP, vNl, vW, vEt, vEr; out vec4 vCur, vPrev;
flat out vec3 vE; flat out vec4 vA, vB;
void main() {
  Blk k = fetchBlk(); vec3 E, P = blkLocal(k, E);
  vP = P; vNl = aN; vE = E; vA = vec4(k.seed, k.kind, k.glow, k.age); vB = vec4(k.high, k.top, k.speed, k.group);
  #ifndef LITE
  P -= aN * worn(P, E, k.seed, wearAmp(k.kind)).w;
  #endif
  vec3 et, er, a, b;
  vec3 w = bend(P, k.theta, k.R, k.top, k.kind, k.seed, et, er);
  vec3 pw = bend(P, k.pTheta, k.R, k.pTop, k.kind, k.seed, a, b);
  vW = w; vEt = et; vEr = er;
  vCur = uVP * vec4(w, 1.); vPrev = uPrevVP * vec4(pw, 1.);
  gl_Position = uJitVP * vec4(w, 1.);
}`;

const FRAG = /* glsl */ `${HEAD}${COMMON}${BLOCK}
uniform sampler2D uSideA, uSideN, uTopA, uTopN, uKeyA, uKeyN; uniform float uTime;
in vec3 vP, vNl, vW, vEt, vEr; in vec4 vCur, vPrev;
flat in vec3 vE; flat in vec4 vA, vB;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3;
float wearAmp(float kind) { return kind < .5 ? .05 : kind < 2.5 ? .026 : kind < 3.5 ? .034 : .2; }
void main() {
  #ifdef MIRROR
  if (vW.y < 0.) discard;
  #endif
  vec3 P = vP, E = vE, Nl = normalize(vNl), an = abs(Nl);
  float seed = vA.x, kind = vA.y, age = vA.w, amp = wearAmp(kind);
  bool wall = kind < .5, stone = kind > 3.5;
  #ifdef LITE
  vec4 wr = vec4(0.);
  #else
  vec4 wr = worn(P, E, seed, amp);
  #endif
  vec3 n = normalize(Nl + (wr.xyz - dot(wr.xyz, Nl) * Nl) * .8);

  // Which face, and where on it (metres).
  vec3 dx = dFdx(P), dy = dFdy(P); vec2 uv, gx, gy; vec3 T, Bt; float face;
  if (an.y > max(an.x, an.z)) { uv = P.xz; gx = dx.xz; gy = dy.xz; T = vec3(1., 0., 0.); Bt = vec3(0., 0., 1.); face = 0.; }
  else if (an.x > an.z) { uv = P.zy; gx = dx.zy; gy = dy.zy; T = vec3(0., 0., 1.); Bt = vec3(0., 1., 0.); face = 1.; }
  else { uv = P.xy; gx = dx.xy; gy = dy.xy; T = vec3(1., 0., 0.); Bt = vec3(0., 1., 0.); face = 2.; }
  vec3 r = hash3(ivec3(int(seed * 65521.), int(face) + (Nl.x + Nl.z > 0. ? 3 : 0), 7));
  float flip = r.z < .5 ? -1. : 1.;
  bool honed = face < .5 && !stone;
  float inv = honed ? ${(1 / TOP_M).toFixed(5)} : ${(1 / SIDE_M).toFixed(5)};
  vec2 fl = vec2(flip, 1.), tuv = uv * fl * inv + r.xy; gx *= inv; gy *= inv;
  vec4 tA = honed ? textureGrad(uTopA, tuv, gx * fl, gy * fl) : textureGrad(uSideA, tuv, gx * fl, gy * fl);
  vec4 tN = honed ? textureGrad(uTopN, tuv, gx * fl, gy * fl) : textureGrad(uSideN, tuv, gx * fl, gy * fl);
  vec2 dn = (tN.xy * 2. - 1.) * vec2(flip, 1.) * 1.2; float ao = tA.a;
  #ifndef LITE
  // Up close, the same grain again, finer.
  float near = 1. - smoothstep(2., 9., vCur.w);
  if (near > 0.) { vec2 duv = tuv * 5.7; vec4 q = honed ? textureGrad(uTopN, duv, gx * 5.7, gy * 5.7) : textureGrad(uSideN, duv, gx * 5.7, gy * 5.7); dn += (q.xy * 2. - 1.) * .45 * near; }
  #endif

  // Bedding runs right through the block, so it lines up round the corners.
  vec3 so = seed * vec3(11.3, 47.9, 29.7);
  float m0 = texture(uNoiseV, P * vec3(.11, .23, .11) + so).r;
  float s = (stone ? P.y * .5 : P.y) + m0 * .42;
  float bands = texture(uNoiseV, vec3(.31, s * .33 + so.x, .7)).r * .9 + texture(uNoiseV, vec3(.67, s * 1.31 + so.y, .2)).r * .6;
  float blotch = texture(uNoiseV, P * .37 + so.zxy).r;
  float v = sat(.5 + bands * .42 + blotch * .22 + (tA.r - .5) * .95 + (seed - .5) * .3);
  vec3 col = mix(vec3(.335, .29, .235), vec3(.68, .615, .515), v);
  col = mix(col, vec3(.60, .575, .53), .35 * sat(blotch * 1.6 + fract(seed * 7.7) - .35)); // some stones greyer
  col = mix(col, vec3(.50, .315, .17), .5 * tA.g * sat(.35 + bands) + .16 * smoothstep(.25, .8, bands + blotch * .5)); // iron
  float worn_ = sat(wr.w / (amp * .5));
  col = mix(col, vec3(.74, .68, .585), .4 * worn_);
  col *= mix(.52, 1., ao);

  float metal = 0., rough = honed ? .62 + .5 * (tN.z - .5) : .86 + .4 * (tN.z - .5);
  rough = mix(rough, .92, worn_ * .6);

  // Carved band near the top of the walls.
  if (wall && face > 1.5) {
    float y = P.y + .47;
    if (y > -.02 && y < .33) {
      vec2 kuv = vec2((P.x / E.x * .5 + .5) * 8., y / .31), ks = vec2(4. / E.x, 1. / .31);
      if (kuv.y > 0. && kuv.y < 1.) {
        vec2 kx = dx.xy * ks, ky = dy.xy * ks;
        vec4 kA = textureGrad(uKeyA, kuv, kx, ky), kN = textureGrad(uKeyN, kuv, kx, ky);
        float soft = 1. - .55 * worn_;
        dn += (kN.xy * 2. - 1.) * 1.35 * soft; ao *= kA.a; col *= mix(1., mix(.62, 1.04, sat(kA.b * 1.4 - .2)), .75 * soft);
      }
    }
  }
  // A line of bronze let into the top of every wall: broken while the rings turn, whole when they rest.
  float glow = 0.;
  if (wall && face < .5) {
    float d = abs(P.z), w = fwidth(P.z);
    float line = 1. - smoothstep(.030 - w, .030 + w, d), lip = (1. - smoothstep(.034, .052 + w, d)) * (1. - line);
    metal = line; col = mix(col * (1. - .55 * lip), mix(vec3(.80, .52, .24), vec3(.42, .50, .36), .25 * sat(blotch + .3)), line);
    rough = mix(rough, .36 + .22 * tA.r, line); dn *= 1. - .75 * line; ao = mix(ao, 1., line);
    if (vA.z > .001) { // light runs in the groove like something molten, and the stone beside it catches some
      float fa = vW.x * .71 + vW.z * .71, fb = vW.z * .71 - vW.x * .71; float flow = texture(uNoiseV, vec3(fa * .33, fb * .33, uTime * .045)).r, fine = texture(uNoiseV, vec3(fa * 1.9, fb * 1.9 , uTime * .11)).r;
      float core = exp(-sq(d / .012)), heat = sat(.62 + .62 * flow + .34 * fine);
      glow = vA.z * (line * mix(.10, 1., core) * mix(.30, 1., heat) + (1. - line) * exp(-max(0., d - .03) * 15.) * .085 * mix(.5, 1., heat) * luma(col) * 2.2);
    }
  }

  n = normalize(n + T * dn.x + Bt * dn.y);

  // Water's marks. Height above the lake when the stone stands at its normal height.
  float yw = (kind < 1.5 ? vB.x : vB.y) + P.y, ny = texture(uNoiseV, vec3(P.x * .9, P.y * .35, P.z * .9) + so).r;
  float drip = texture(uNoiseV, vec3(P.x * .83, P.y * .11, P.z * .83) + so.yzx).r, thread = texture(uNoiseV, vec3(P.x * 2.1, P.y * .13, P.z * 2.1) + so.zyx).r;
  if (kind < 1.5 || kind > 2.5) {
    float side = face > .5 ? 1. : .35;
    float streak = side * smoothstep(.05, .62, drip + .35 * thread) * exp(P.y * .75); // dark runs from the top edge
    col *= mix(vec3(1.), vec3(.60, .585, .56), streak);
    float slime = 1. - smoothstep(.02, .40, yw + ny * .26), crust = 1. - smoothstep(0., .13, abs(yw - .40 - ny * .22));
    vec3 algae = mix(vec3(.085, .088, .045), vec3(.16, .15, .085), sat(drip + .4));
    if (!(kind < 1.5 && face < .5)) { col = mix(col, col * 1.12 + .05, crust * .55); col = mix(col, algae * (.7 + .6 * tA.r), slime * .82); rough = mix(rough, .62, slime * .6); }
  }
  if (kind > .5 && kind < 2.5 || kind < .5 && face < .5) { // floor: thin silt in the low spots, tone by slab
    float t = fract(seed * 13.7); col *= mix(.8, 1.1, t); col = mix(col, vec3(.21, .20, .135), (1. - metal) * sat(.2 + .5 * ny + .5 * (1. - ao)) * .55);
  }

  // Wet after it surfaces, drying from the top; always wet at the lake.
  float dry = age * .045 + ny * .22 + drip * .22 + (face < .5 ? .25 : .0) + yw * .06;
  float wet = max(1. - smoothstep(.55, 1.05, dry), 1. - smoothstep(.02, .30, vW.y + ny * .16));
  float run = 0.;
  #ifndef LITE
  if (age < 14. && face > .5) { // sheets and threads of water still running off
    float q = texture(uNoiseV, vec3(P.x * 2.9 + P.z * 2.9, P.y * .42 + uTime * .62, seed * 9. + uTime * .05)).r, q2 = texture(uNoiseV, vec3(P.x * 6.3 + P.z * 6.3, P.y * .8 + uTime * 1.15, seed * 5.)).r;
    run = smoothstep(.05, .5, q + .5 * q2) * exp(-age * .22);
    n = normalize(n + (T * q2 + Bt * q) * .22 * run);
  }
  #endif
  col *= mix(vec3(1.), vec3(.50, .475, .45), wet * (1. - metal));
  rough = mix(rough, .24, wet * .82); rough = mix(rough, .07, run * .8);
  vec3 N = normalize(vEt * n.x + vec3(0., n.y, 0.) + vEr * n.z);
  o0 = vec4(sqrt(sat(col)), clamp(rough, .05, 1.));
  o1 = vec4(N * .5 + .5, 1.);
  o2 = vec4(ao, metal, wet, sqrt(sat(glow * .25)));
  o3 = vec4((vCur.xy / vCur.w - vPrev.xy / vPrev.w) * .5, 0., 1.);
}`;

const DEPTH_VERT = /* glsl */ `${HEAD}${COMMON}${BLOCK}${BLOCK_VERT}
uniform mat4 uPassVP; out float vY, vRun; out vec3 vW;
void main() { Blk k = fetchBlk(); vec3 E, P = blkLocal(k, E), et, er;
  #ifdef CASTER // a little inside the worn stone, or the chips would lie in their own block's shade
  { float in_ = wearAmp(k.kind) * 1.15; P -= aN * in_ * vec3(k.kind > 3.5 ? 1. : 0., 1., 1.); }
  #endif
  vec3 w = bend(P, k.theta, k.R, k.top, k.kind, k.seed, et, er); vY = w.y; vW = w; vRun = k.age > 0. && k.kind < 1.5 ? exp(-k.age * .30) * step(k.age, 14.) : 0.; gl_Position = uPassVP * vec4(w, 1.); }`;

export interface StoneMaterials { main: THREE.RawShaderMaterial; far: THREE.RawShaderMaterial; mirror: THREE.RawShaderMaterial; shadow: THREE.RawShaderMaterial; height: THREE.RawShaderMaterial }

export function stoneMaterials(shared: U, tex: { side: THREE.Texture[]; top: THREE.Texture[]; key: THREE.Texture[] }, cam: U, mirrorCam: U, shadowVP: THREE.IUniform, heightVP: THREE.IUniform): StoneMaterials {
  const maps: U = {
    uSideA: { value: tex.side[0] }, uSideN: { value: tex.side[1] }, uTopA: { value: tex.top[0] }, uTopN: { value: tex.top[1] },
    uKeyA: { value: tex.key[0] }, uKeyN: { value: tex.key[1] },
  };
  const base = { glslVersion: THREE.GLSL3, toneMapped: false, side: THREE.FrontSide, blending: THREE.NoBlending } as const;
  const surf = (name: string, uniforms: U, defines: Record<string, number>) =>
    new THREE.RawShaderMaterial({ ...base, name, vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, ...maps, ...uniforms }, defines });
  return {
    main: surf('stone', cam, {}),
    far: surf('stone-far', cam, { LITE: 1 }),
    mirror: (() => { const m = surf('stone-mirror', mirrorCam, { LITE: 1, MIRROR: 1 }); m.side = THREE.BackSide; return m; })(),
    shadow: new THREE.RawShaderMaterial({ ...base, name: 'stone-shadow', vertexShader: DEPTH_VERT, fragmentShader: `${HEAD}in float vY; in vec3 vW; out vec4 o; void main() { o = vec4(0.); }`, uniforms: { ...shared, uPassVP: shadowVP }, defines: { CASTER: 1 }, colorWrite: false, side: THREE.FrontSide }),
    height: new THREE.RawShaderMaterial({ ...base, name: 'stone-height', vertexShader: DEPTH_VERT, fragmentShader: `${HEAD}in float vY, vRun; in vec3 vW; out vec4 o; void main() { o = vec4(vY, vRun, 0., 1.); }`, uniforms: { ...shared, uPassVP: heightVP }, side: THREE.DoubleSide }),
  };
}
