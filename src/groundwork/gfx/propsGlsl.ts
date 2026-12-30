// The shaders of everything that stands on the land, made of the same paper: trees, houses, fields, railways, lamps.
import { vec as lin } from '../colour';
import { HEAD } from './glsl';

const PROP = HEAD + /* glsl */ `
uniform sampler2D uP, uWet;
// under an overhanging sheet, and not in a river's bed, nothing of a wall shows
bool buried(vec3 P) { return P.y < top(sheetOf(fld(P.xz, 0.).x)) - .035 * uVy && textureLod(uWet, muv(P.xz), 0.).r > .55; }
const vec3 CORE = ${lin('#fff8ea')};
vec3 li(vec3 c) { return c * c * (c * .305 + .695); }
float terrain(vec3 b) { vec4 s = fld(b.xz, 0.); int i = max(0, sheetOf(s.x));
  #if TAPS < 6
  return macro(b.xz).x;
  #else
  return min(sunOn(b.xz, max(b.y, top(i)) + .35, i, .25, 1.), macro(b.xz).x);
  #endif
}
float grainAt(vec3 P, float px) { float l = log2(max(px, .003) * 700.), a = floor(l), s = exp2(-a); vec2 q = P.xz + P.y * vec2(.71, .43); return 1. + (mix(textureLod(uP, q * s, .4).z, textureLod(uP, q * s * .5 + .37, 0.).z, l - a) - .5) * .34; }
vec3 lit(vec3 alb, vec3 N, vec3 P, float terr, float sky, float thru) {
  float d = dot(N, uSun), s = terr * cloudSun(P);
  #ifndef NOSHADE
  s *= mix(1., propSun(P + uSun * uShK.w * 1.5 + N * (uShK.w * 1.8 + .09 * (1. - d)), 1.), smoothstep(.0, .22, d));
  #endif
  return alb * (sunFor(alb) * s * max(d, 0.) + mix(uGndC, uSkyC, N.y * .5 + .5) * warmAo(sky, alb)) + alb * alb * uSunC * s * max(-d, 0.) * thru
  #ifndef CLOUD
  + alb * lampC(lampAt(P.xz)) * (.6 - .35 * N.y)
  #endif
  ;
}
`;

// ---------- trees, smoke, clouds ----------
export const TREE_V = PROP + /* glsl */ `
in vec3 aE; in vec4 aP, aC, aR; uniform vec4 uTree; out vec3 vN, vW, vE; flat out vec3 vC; flat out float vT;
void main() {
  float s = aP.w * uTree.x * smoothstep(.27, .44, length(vec3(aP.x, aP.y * uVy, aP.z) - uCam) / (uFogK.x * .6667)) * smoothstep(aC.w - .06, aC.w, uTree.y) * (aR.z <= 0. ? 1. : smoothstep(aR.z - .04, aR.z, uNow)) * (1. - smoothstep(aR.w, aR.w + .05, uNow)) * pop(aP.y * uVy, fract(aR.x * 1.7));
  if (s < .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 b = vec3(aP.x, aP.y * uVy, aP.z), p = position; float c = cos(aR.x), q = sin(aR.x); p.y *= aR.y; p.xz = mat2(c, -q, q, c) * p.xz;
  float k = p.y * p.y * uTree.z; p.xz += k * vec2(sin(uTime * 1.1 + aP.x * .21 + aP.z * .13) + .4 * sin(uTime * 2.7 + aP.x), .7 * sin(uTime * .9 + aP.z * .23));
  vec3 n = normal; n.y /= aR.y; n.xz = mat2(c, -q, q, c) * n.xz; n = normalize(n);
  #ifdef LEAN
  { vec3 t = uCam - b; float l = max(length(t.xz), .01), A = max(0., .98 - atan(max(t.y, 0.), l)), ca = cos(A), sa = sin(A); vec3 x = vec3(t.z, 0., -t.x) / l; p = p * ca + cross(x, p) * sa + x * dot(x, p) * (1. - ca); n = n * ca + cross(x, n) * sa + x * dot(x, n) * (1. - ca); } // seen from the side, clouds and smoke lean back to show their faces
  #endif
  vN = n; vW = b + p * s; vE = aE; vC = li(aC.rgb);
  #ifndef DEPTH
  vT = uTree.w > .5 ? terrain(b) : 1.;
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;
export const TREE_F = PROP + /* glsl */ `
in vec3 vN, vW, vE; flat in vec3 vC; flat in float vT; layout(location=0) out vec4 o;
void main() {
  #ifdef DEPTH
  o = vec4(1.);
  #else
  vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.); float px = length(vW - uCam) * uPxA, e = vE.x, sky = 1.; vec3 a = vC;
  if (e < -.5) { a = mix(vC * .35, vec3(.24, .1, .06), .75); sky = .55; }
  else {
    float under = smoothstep(vE.y * 1.12, vE.y * .45, e); a *= .8 + .34 * vE.z; float fw = fwidth(e); a = mix(a, CORE, RIM * (.12 * smoothstep(.8, 1., e) + .4 * smoothstep(.945 - fw, .945, e) * smoothstep(.3, .1, fw))); // paler cut edge
    sky = N.y > 0. ? mix(1., .3, under) : .34; a *= grainAt(vW, px);
  }
  #ifdef CLOUD
  a = mix(a * (.9 + .12 * vE.z), a * vec3(.9, .98, 1.06), uDusk * .8);
  #endif
  vec3 c = lit(a, N, vW, vT * (N.y > 0. ? mix(1., .4, smoothstep(vE.y * 1.12, vE.y * .45, e)) : 1.), sky, 1.5);
  #ifdef CLOUD
  c += (uSunC * a * .1 + uSkyC * .06) * (1. - .8 * uNight);
  #endif
  #ifdef CLOUD
  o = vec4(pk(mix(c, fog(c, vW), .3) * mix(1., .5, uNight)), 1.);
  #else
  o = vec4(haze(c, vW), 1.);
  #endif
  #endif
}`;

// ---------- buildings, trains, ships ----------
export const HOUSE_V = PROP + /* glsl */ `
in vec4 color, aD, iA, iB, iC, iD; uniform vec4 uHouse; uniform float uAxle; out vec3 vN, vW, vL; out vec4 vD; flat out vec3 vC, vS; flat out vec2 vE; flat out float vT, vK;
void main() {
  // from far away houses are drawn larger, and fewer of them; a whole block of a city (its size is below zero) grows less than they do
  float g = (iB.z <= 0. ? 1. : smoothstep(iB.z - .05, iB.z, uNow)) * (1. - smoothstep(iB.w, iB.w + .03, uNow)), f = smoothstep(iC.w - .05, iC.w, uHouse.y), s = (iA.w < 0. ? -iA.w * mix(1., uHouse.x, .42) : iA.w * uHouse.x) * f * mix(.5, 1., g) * pop(iA.y * uVy, iD.w); if (iC.w > .02 && iC.w < .045) s *= mix(1., .8, clamp((uHouse.x - 1.) / 5.4, 0., 1.));
  if (s * g < .003) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float kt = floor(color.a * 255. + .5), kind = floor(kt / 16.), tint = kt - kind * 16.; vec3 p = position, n = normal;
  #ifdef MILL
  if (kind > 3.5 && kind < 4.5) { float a = uTime * .7 + iD.w * 6.28, c = cos(a), q = sin(a); p.y -= uAxle; p.xy = mat2(c, q, -q, c) * p.xy; n.xy = mat2(c, q, -q, c) * n.xy; p.y += uAxle; }
  #endif
  #ifdef BIRD
  if (kind > 3.5) { float a = sin(uTime * 7. + iD.w * 40.) * .7; p.y += abs(p.x) * a; }
  #endif
  p.y *= iB.y * g * (1. + .4 * sin(g * 3.1416)); vL = p; if (iB.z < 0.) { float a = -2. - iB.z, c = cos(a), q = sin(a); mat2 m = mat2(c, q, -q, c); p.xy = m * p.xy; n.xy = m * n.xy; } float c = cos(iB.x), q = sin(iB.x); mat2 m = mat2(c, -q, q, c); p.xz = m * p.xz; n.xz = m * n.xz;
  vec3 b = vec3(iA.x, iA.y * uVy, iA.z); vW = b + p * s; vN = normalize(n); vD = aD; vE = vec2(aD.w + aD.y, aD.x + aD.z); /* both halves of a face end at its upper edge, so this counts the same windows for both */ vC = li(color.rgb) * (tint > 1.5 ? li(iD.rgb) : tint > .5 ? li(iC.rgb) : vec3(1.)); vS = vec3(iD.w, g, s); vK = kind;
  #ifndef DEPTH
  vT = uHouse.w > .5 ? terrain(b) : 1.;
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;
export const HOUSE_F = PROP + /* glsl */ `
in vec3 vN, vW, vL; in vec4 vD; flat in vec3 vC, vS; flat in vec2 vE; flat in float vT, vK; layout(location=0) out vec4 o;
void main() {
  #ifdef DEPTH
  o = vec4(1.);
  #else
  if (buried(vW)) discard;
  vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.), a = vC, em = vec3(0.); float px = length(vW - uCam) * uPxA / vS.z, m = min(min(vD.x, vD.y), min(vD.z, vD.w)), sky = 1.;
  a *= grainAt(vW, px * vS.z);
  if (vK > .5 && vK < 1.5) { // walls: windows on a grid that fits the face
    float pw = px / max(.22, abs(dot(N, normalize(vW - uCam)))); vec2 sz = vec2(vD.w + vD.y, vD.x + vD.z), n = max(vec2(1.), floor(vE / vec2(.19, .29) + .2)), q = vec2(vD.w, vD.x) / sz * n, id = floor(q), f = (fract(q) - .5) * sz / n; float rnd = h1(id * 7.3 + vS.x * 91. + floor(N.xz * 3. + .5) * 5.1), door = step(id.y, .5) * step(abs(id.x - floor(n.x * .5)), .5) * step(.35, sz.x);
    vec2 hs = mix(vec2(.042, .068), vec2(.052, .1), door), c0 = vec2(0., mix(.012, -sz.y / n.y * .5 + .1, door)); vec2 d = abs(f - c0) - hs; float e = max(d.x, d.y), w = clamp(-e / pw + .5, 0., 1.), fr = clamp(-(e - .016) / pw + .5, 0., 1.) * step(.205, sz.y) * step(.15, sz.x); w *= step(.205, sz.y) * step(.15, sz.x);
    a = mix(a, CORE, fr * .75); vec3 glass = mix(vec3(.05, .13, .17), li(vec3(.72, .28, .2)), door * .85); a = mix(a, glass, w); float on = smoothstep(.0, .35, uNight) * step(mix(.55, .22, uGrow), rnd) * (1. - door * .75); em = vec3(1., .5, .15) * w * on * (2.2 + rnd * 2.2); em += vec3(1., .42, .12) * on * .11 * exp(-max(e, 0.) * 34.) * step(.16, sz.x) * (1. - w);
    a *= 1. - .16 * smoothstep(.1, 0., vD.z); sky *= .8 + .2 * smoothstep(0., .3, vD.x);
  } else if (vK > 1.5 && vK < 2.5) { float r = .052, q = fract(vD.x / r), aa = smoothstep(r * .5, r * .16, px); a *= 1. - .17 * aa * smoothstep(.35, .0, q); N = normalize(N + vec3(0., .12, 0.) * aa * (q - .5)); a = mix(a, a * 1.12 + .02, smoothstep(.02 + px, .02, vD.z)); }
  else if (vK > 2.5 && vK < 3.5) em = vec3(1., .56, .2) * uNight * 3.;
  else if (vK > 6.5) { vec2 g = vec2(vL.x + vL.z, vL.y) / vec2(.34, .17); g.x += .5 * mod(floor(g.y), 2.); vec2 e = (.5 - abs(fract(g) - .5)) * vec2(.34, .17); float k = smoothstep(.1, .035, px); a *= 1. - k * (.2 * clamp((.009 - min(e.x, e.y)) / px + .5, 0., 1.) + .1 * (h1(floor(g) + 9.) - .3)); a = mix(a, CORE, .5 * (1. - smoothstep(.02, .02 + px, m))); }
  else if (vK > 5.5) { bool fits = max(vE.x, vE.y) < 8.5; vec2 n = max(vec2(1.), floor(vE / vec2(.13, .15) + .5)), c = fits ? vec2(vD.w + vD.y, vD.x + vD.z) / n : vec2(.13, .15), g = (fits ? vec2(vD.w, vD.x) : vec2(vL.x + vL.z, vL.y)) / c, e = (.5 - abs(fract(g) - .5)) * c; float bar = clamp((.012 - min(e.x, e.y)) / px + .5, 0., 1.) * smoothstep(.09, .03, px); a = mix(a * (.8 + .35 * h1(floor(g) + 3.)), CORE, bar * .8); em = vec3(1., .52, .17) * uNight * (.55 + .35 * h1(floor(g) + 1.)) * (1. - bar * .85); }
  if (vK < 4.5) a = mix(a, CORE, .42 * mix(1., .3, smoothstep(.02, .1, px)) * (1. - smoothstep(.009, .009 + px, m)));
  float thru = vK > 4.5 ? .5 : .15; vec3 c = lit(a, N, vW, vT, sky, thru) + em * vS.y;
  #ifdef GLOW
  c += vC * vec3(1., .62, .3) * uNight * 1.6 * smoothstep(1.9, .4, vL.y);
  #endif
  o = vec4(haze(c, vW), 1.);
  #endif
}`;

// ---------- fields ----------
export const FIELD_V = PROP + /* glsl */ `
in vec4 aU, aC, aT; in vec3 aM; out vec4 vU; out vec3 vW, vN; flat out vec3 vC; flat out vec2 vA; flat out float vT, vK;
void main() { float g = (aT.x <= 0. ? 1. : smoothstep(aT.x - .06, aT.x, uNow)) * (1. - smoothstep(aT.y, aT.y + .04, uNow)) * min(1., pop(aM.y * uVy, fract(aM.x * .37))); if (g < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = mix(aM, position, g); p.y = position.y; float up = p.y - aM.y; vW = vec3(p.x, aM.y * uVy + up, p.z); vN = normal; vU = aU; vC = li(aC.rgb); vK = floor(aC.a * 255. + .5); vA = aT.zw;
  #ifndef DEPTH
  vT = terrain(vec3(aM.x, aM.y * uVy, aM.z));
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`;
export const FIELD_F = PROP + /* glsl */ `
in vec4 vU; in vec3 vW, vN; flat in vec3 vC; flat in vec2 vA; flat in float vT, vK; layout(location=0) out vec4 o;
void main() {
  #ifdef DEPTH
  o = vec4(1.);
  #else
  vec3 N = normalize(vN), a = vC; float px = length(vW - uCam) * uPxA, m = min(min(vU.x, vU.y), min(vU.z, vU.w)); vec2 q = vec2(dot(vW.xz, vA), dot(vW.xz, vec2(-vA.y, vA.x)));
  a *= grainAt(vW, px); vec3 sp = vec3(0.);
  if (N.y > .5) {
    if (vK < .5) { float f = 26., k = smoothstep(.16, .05, px); N = normalize(N + vec3(vA.x, 0., vA.y) * cos(q.x * f) * .62 * k); a *= 1. - .1 * k * (sin(q.x * f + 1.57) * .5 + .5); }
    else if (vK < 1.5) { float t = fract(q.x / .56), k = smoothstep(.5, .2, px); a *= mix(1., mix(.86, 1.1, clamp((abs(t - .5) - .25) / (px / .56) + .5, 0., 1.)), k); float f = 40.; N = normalize(N + vec3(vA.x, 0., vA.y) * cos(q.x * f) * .35 * smoothstep(.1, .03, px)); }
    else if (vK < 2.5) { vec2 g = fract(q / .24) - .5; float r = length(g) * .24, k = smoothstep(.2, .07, px); a = mix(mix(a * .42, li(vec3(.45, .3, .24)), .45), a * 1.12, mix(.62, clamp((.095 - r) / px + .5, 0., 1.), k)); N = normalize(N + vec3(vA.x * g.x - vA.y * g.y, 0., vA.y * g.x + vA.x * g.y) * 2. * k * step(r, .08)); }
    else if (vK < 3.5) { float t = vn(q * 1.6); a *= .94 + .12 * t; }
    else if (vK > 5.5) { vec2 s = vec2(.3, .2), c = floor(q / s), g = (q / s - c - .5) * s; float r = length(g * vec2(.85, 1.)), k = smoothstep(.18, .06, px), n = vn(c * 3.7 + 1.3), w; vec2 d = g - (vec2(n, fract(n * 7.)) - .5) * .06; w = min(min(length(d - vec2(.04, .03)), length(d + vec2(.05, .01))), min(length(d - vec2(-.005, -.05)), length(d - vec2(-.03, .055)))); a = mix(mix(a * .82, vec3(.78, .82, .72), .36), mix(li(vec3(.68, .47, .34)), a * mix(.8, 1.12, n), clamp((.098 - r) / px + .5, 0., 1.)), k); a = mix(a, vec3(.94, .95, .9), clamp((.024 - w) / px + .5, 0., 1.) * k); N = normalize(N + vec3(vA.x * g.x - vA.y * g.y, 0., vA.y * g.x + vA.x * g.y) * 5. * k * step(r, .095)); } // cotton: rows of bushes with white tufts
    else if (vK > 4.5) { float t = vn(vW.xz * 9.); a *= .82 + .36 * t; N = normalize(N + vec3(t - .5, 0., vn(vW.zx * 9. + 7.) - .5) * .7 * smoothstep(.1, .03, px)); }
    else { vec3 V = normalize(uCam - vW), h = normalize(uSun + V); a = li(vec3(.36, .67, .66)); vec2 g = vec2(fract(q.x / .2), fract(q.y / .13)) - .5; float k = smoothstep(.16, .05, px); a = mix(a, li(vec3(.5, .74, .36)), mix(.5, clamp((.042 - length(g * vec2(.2, .13) * vec2(1., .8))) / px + .5, 0., 1.), k)); sp = uSunC * vT * pow(max(dot(N, h), 0.), 40.) * .35; }
  }
  a = mix(a, CORE, .4 * (1. - smoothstep(.02, .02 + px, m)) * step(.5, N.y)); if (N.y < .5) a = mix(a, CORE, vK > 4.5 && vK < 5.5 ? .1 : .35);
  o = vec4(haze(lit(a, N, vW, vT, N.y > .5 ? 1. : .7, .2) + sp, vW), 1.);
  #endif
}`;

// ---------- railway ----------
export const RAIL_V = PROP + /* glsl */ `
in vec3 aS; in vec4 aK; uniform float uWide, uFar; uniform vec3 uWay; out vec3 vW, vN; out vec3 vQ; flat out float vK; out float vT; out float vG;
void main() { vG = aS.z; vec3 p = vec3(position.x, position.y * uVy, position.z); float hw = aK.x < .5 ? .26 * uWide : aK.x < 1.5 ? mix(.258 * uWide, .286 * max(1., uWide * .8), aK.z) : .282 * max(1., uWide * .8); 
  #ifdef CANAL
  hw *= .58;
  #endif
  if (aK.x > 2.5) { float q = length(p - uCam) * uPxA; hw = max(uWay.x, q * (uFar > 0. ? uFar : .7)) * smoothstep(uWay.y, uWay.z, q); if (hw < .001) { gl_Position = vec4(2., 2., 2., 1.); return; } } p.xz += aS.xy * hw; if (aK.x > .5 && aK.x < 1.5) p.y += mix(.011, -.07, aK.z); if (aK.x > 1.5 && aK.x < 2.5 && aK.z < 1.5 && position.y > aS.z - .001) p.y -= .05; if (aK.x < .5) p.y += aK.x > .2 ? .022 : .012; if (aK.x > 1.5 && aK.x < 2.5 && aK.z > 1.5) p.y = aS.z * uVy - (aK.z - 2.); if (aK.x > 2.5) p.y += .03 + aK.w * -.01; float over = p.y - aS.z * uVy; vW = p; vN = normal; vQ = vec3(aK.y, aK.x > 1.5 && aK.x < 2.5 ? aS.z * uVy - p.y - .05 : aK.x > 4.5 ? over : aK.z, max(aK.w, 0.)); if (aK.x > 4.5) vG = aK.z; vK = aK.x < 1.5 || aK.x > 2.5 ? aK.x : aK.z > 1.5 ? 2.4 : aK.z > .5 ? 2.3 : aK.z > .1 ? 2.1 : 2.;
  #ifndef DEPTH
  vT = terrain(p);
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  #ifndef DEPTH
  if (uFar > 0. && (aK.x > 2.5 || aK.x < .5)) { vec3 d = uCam - p; float l = length(d); vec4 n = projectionMatrix * viewMatrix * vec4(p + d / l * min(l * .5, 9. * smoothstep(.16, .6, l * uPxA)), 1.); gl_Position.z = n.z / n.w * gl_Position.w; } // from far above, ways lie over the treetops as on a map
  #endif
  }`;
export const RAIL_F = PROP + /* glsl */ `
in vec3 vW, vN, vQ; flat in float vK; in float vT, vG; uniform float uWide, uFar; layout(location=0) out vec4 o;
// how long a bay of arches is and how wide its opening; an aqueduct may stand on two rows of them: where the band between them begins, and how high it is
#ifdef CANAL
const float BY = .8, AR = .3, B0 = .81, B1 = .12;
#else
const float BY = 1.3, AR = .5;
#endif
float dash(float s, float px) { return clamp((.27 - abs(fract(s) - .5)) / px + .5, 0., 1.); }
void main() {
  if (vQ.z > uNow || (vK > 2.5 && (uOpen < 1.12 + .26 * min(abs(vQ.x) / 70., 1.) || (vK < 4.5 && vG <= uNow)))) discard; // streets take over where a town grows over a road
  if (vK < -.5) { float w = max(.013, length(vW - uCam) * uPxA * .55), k = .2, f = fract(vQ.x / k), h = max(vG, .01), v = min(f, 1. - f) * k, d = abs(vQ.y - h * (vQ.x < 0. ? f : 1. - f)) / sqrt(1. + h * h / (k * k)); if (vQ.y > .035 && vQ.y < vG - max(.04, w * 2.2) && v > w && d > w * .8) discard; } // a girder: two chords, posts and ties
  if (vK > .2 && vK < .4 && abs(abs(vQ.y) * .26 - .115) > .02) discard; float ar = 9.; if (vK > 4.5) { vec2 q = vec2(vQ.x / vG, (vQ.y + .17) / .3); ar = (length(q) - 1.) * .3; if (ar < 0.) discard; }
  float x = mod(vQ.x, BY) - BY * .5, y = vQ.y - .14, bd = 0.;
  #ifdef CANAL
  if (vK > 2.05 && vK < 2.2 && y > B0) { bd = step(y, B0 + B1); y -= B0 + B1; }
  #endif
  if (vK > 1.5 && vK < 2.2 && abs(x) < AR && y > AR - sqrt(AR * AR - x * x)) discard;
  #ifdef DEPTH
  o = vec4(1.);
  #else
  if (vK > .9 && vK < 4.5 && buried(vW)) discard;
  float px = length(vW - uCam) * uPxA; vec3 N = normalize(vN), a, sp = vec3(0.);
  if (vK < -.5) a = mix(li(vec3(.78, .27, .22)), CORE, .22 * smoothstep(vG - .012, vG - .008, vQ.y) * smoothstep(.05, .02, px));
  #ifdef CANAL
  else if (vK > .4 && vK < .5) a = li(vec3(.97, .93, .86));
  else if (vK < .5) { float ac = abs(vQ.y) / .64, sh = smoothstep(.62, 1., ac); // the water runs down to the town in long thin streaks
    a = mix(li(vec3(.24, .63, .70)), li(vec3(.13, .40, .50)), sh * .8); float row = floor((vQ.y / .64 + 1.) * 2.5), f = fract(vQ.x * (.5 + .13 * mod(row * 3., 4.)) - uTime * (.32 + .05 * row) + h1(vec2(row, 5.3))), w = fwidth(vQ.x) * .7; float run = smoothstep(.0, .16, f) * smoothstep(.5, .2, f) * smoothstep(.5, .06, w) * (1. - sh);
    if (vK > .05) a = mix(li(vec3(.86, .80, .71)), li(vec3(.70, .62, .55)), sh); else { a = mix(a, vec3(.80, .97, .95), .55 * run); sp = uSunC * vec3(.06, .09, .1) * run * vT; }
    if (uFar > 0.) a = mix(a, vK > .05 ? li(vec3(.93, .87, .78)) : li(vec3(.27, .68, .76)), smoothstep(.02, .07, px)); }
  #else
  else if (vK < .5) { float ac = abs(vQ.y) * .26, k = smoothstep(.13, .045, px); a = li(vec3(.83, .77, .72)); float t = abs(fract(vQ.x / .2) - .5) * .2; a = mix(a, li(vec3(.55, .36, .3)), clamp((.036 - t) / px + .5, 0., 1.) * step(ac, .19)); float r = clamp((.013 - abs(ac - .115)) / px + .5, 0., 1.); a = mix(a, vec3(.09, .08, .11), clamp((.03 - abs(ac - .12)) / px + .5, 0., 1.) * .5); a = mix(a, vec3(.5, .52, .56), r); sp = uSunC * r * .12 * vT;
    float e = clamp((abs(vQ.y) - .72) * 8., 0., 1.); vec3 fr = mix(li(vec3(.3,.17,.26)), li(vec3(.86,.76,.68)), e * .5);
    if (uFar > 0.) { float l = log2(px * 10.), b = exp2(floor(l)); fr = mix(li(vec3(.27,.14,.24)), li(vec3(.98,.93,.85)), mix(dash(vQ.x / b, px / b), dash(vQ.x / b * .5, px / b * .5), fract(l)) * clamp((.56 - abs(vQ.y)) * 5., 0., 1.)); } // on a map a railway is a dark line with light dashes
    a = mix(fr, a, k); }
  #endif
  else if (vK > 4.5) { a = li(vec3(.95, .87, .76)); a = mix(a, CORE, .6 * (1. - smoothstep(.014, .014 + px, ar))); a *= 1. - .12 * smoothstep(.1, .04, px) * step(.5, fract(atan(vQ.y + .17, vQ.x) * 5.)) * step(ar, .075); }
  else if (vK > 2.5) { a = mix(li(vec3(.93, .82, .63)), li(vec3(.97, .92, .82)), uGrow); a = vK > 3.5 ? mix(a, CORE, .35) : mix(a, CORE, .5 * smoothstep(.78, .86, abs(vQ.y)) * smoothstep(.12, .05, px)); }
  else { a = li(vec3(.95, .87, .76)); float e = abs(abs(x) - AR);
    #ifdef CANAL
    a = mix(a, li(vec3(.97, .94, .88)), .5 + .5 * bd); if (bd < .5) { float c = vQ.y / .115, r = fract(c); a *= 1. - .16 * smoothstep(.07, .02, px) * max(clamp((.05 - min(r, 1. - r)) / (px * 9.) + .5, 0., 1.), clamp((.011 - abs(fract(vQ.x / .2 + .5 * mod(floor(c), 2.)) - .5) * .2) / px + .5, 0., 1.)); } // rows of cut stone
    #else
    a = mix(a, li(vec3(.88, .62, .48)), .25);
    #endif
    if (vK < 2.35) a = mix(a, CORE, .5 * (1. - smoothstep(.012, .012 + px, vK < 2.2 ? min(e, abs(length(vec2(x, max(0., AR - y))) - AR)) : abs(x) > BY * .5 - .05 ? BY * .5 - abs(x) : 9.))); else a *= vec3(.84, .8, .82); }
  a *= grainAt(vW, px); o = vec4(haze(lit(a, N * (vK > 4.5 && !gl_FrontFacing ? -1. : 1.), vW, vT, vK < .5 || (vK > 2.5 && vK < 3.5) ? 1. : .8, .3) + sp, vW), 1.);
  #endif
}`;

export const LAMP_V = /* glsl */ `precision highp float; in vec4 aL; in vec2 aO; uniform float uVy, uNight, uNow, uPt, uTime; out vec3 vC;
void main() { vec4 m = viewMatrix * vec4(position.x, position.y * uVy + aL.w, position.z, 1.); m.xyz *= 1. - min(.34, .02 * -m.z) / -m.z; gl_Position = projectionMatrix * m; float on = (aO.x < 0. ? 1. - smoothstep(-aO.x, .03 - aO.x, uNow) : aO.x == 0. ? 1. : smoothstep(aO.x - .03, aO.x, uNow)) * smoothstep(.15, .6, uNight), p = aO.y * uPt / -m.z; vC = aL.rgb * on * min(1., p / 3.); gl_PointSize = on < .01 ? 0. : clamp(p, 3., 300.); }`;
export const BEAM_V = `precision highp float; in vec4 iA; in vec2 iB; uniform float uVy, uNight, uNow, uTime; uniform vec4 uHouse; out float vL, vE; out float vOn;
void main() { float big = iA.w * uHouse.x, a = uTime * .32 + iA.x * 1.7 + position.z * 3.14159, l = position.x * 8.5 * mix(1., big, .72), c = cos(a), s = sin(a), w = position.y * (.15 * l + .06 * big); vec3 p = vec3(iA.x + c * l - s * w, iA.y * uVy + 1.41 * big, iA.z + s * l + c * w); vL = position.x; vE = position.y; vOn = smoothstep(.55, 1., uNight) * step(iB.y, uNow) * smoothstep(-.1, .45, cos(a - iB.x)); gl_Position = vOn < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.); }`;
export const BEAM_F = 'precision highp float; in float vL, vE, vOn; layout(location=0) out vec4 o; void main() { float f = max(1. - vL, 0.), e = 1. - vE * vE; vec3 c = vec3(1., .86, .52) * vOn * .5 * f * sqrt(f) * e * e; o = vec4(c / (1. + c.r), 0.); }';
export const LAMP_F = 'precision highp float; in vec3 vC; layout(location=0) out vec4 o; void main() { float d = length(gl_PointCoord - .5) * 2.; vec3 c = vC * (.3 * pow(max(0., 1. - d), 3.) + 1.7 * exp(-d * d * 70.)); o = vec4(c / (1. + max(c.r, max(c.g, c.b))), 0.); }';
