// What things are made of, and how they take the light.

export const SURFACE = /* glsl */ `
uniform vec4 uMat[30]; uniform vec3 uWallC, uFloorC, uBowlC, uBowlD, uBowlF, uColC; uniform float uFrame;
uniform int uBig[BIGS];
struct Skin { vec3 alb, f0, bump; float rough, coat, fuzz; };
float val(vec3 p) { return textureLod(uNoiseV, p, 0.).r; }
vec4 grad(vec3 p) { return textureLod(uNoise, p, 0.); }
/** 1 while a detail with so many cells per unit is larger than a pixel, 0 when it is lost in it. */
float seen(float cells, float px) { return 1. - smoothstep(.2, .55, cells * px); }
/** Broken stone in cement: which chip is here, how far to its edge. */
vec4 chips(vec3 p) {
  vec3 c = floor(p), f = p - c; float a = 9., b = 9.; vec3 id = vec3(0.);
  for (int k = 0; k < 27; k++) { vec3 g = vec3(k % 3, (k / 3) % 3, k / 9) - 1., h = hash3(ivec3(c + g)), q = g + .15 + h * .7 - f; float d = dot(q, q); if (d < a) { b = a; a = d; id = h; } else b = min(b, d); }
  return vec4(id, sqrt(b) - sqrt(a));
}
/** The surface of a ball. p = the spot on it, from its own middle and turned its own way, at radius 1; px = size of a pixel there. */
Skin skin(int kind, vec3 p, float px, float seed) {
  vec4 A = uMat[kind * 3], B = uMat[kind * 3 + 1]; float size = uMat[kind * 3 + 2].x; int is = int(A.w + .5); vec3 o = seed * vec3(17.3, 9.1, 23.7), q = p * size; Skin s = Skin(A.rgb, vec3(.04), vec3(0.), B.w, 1., 0.);
  if (is == 0) { // chalky paint, brushed on by hand
    vec4 g = grad(q * .55 + o), h = grad(q * vec3(2.4, 5.5, 2.4) + o); float k = seen(40., px);
    s.alb = mix(A.rgb, B.rgb, sat(.35 + g.a * .9 + h.a * .35 * k)); s.bump = (g.rgb * .012 + h.rgb * .019 * k); s.coat = .25; s.fuzz = .25;
  } else if (is == 1) { // glaze: runs a little thicker towards one side, a few iron specks
    vec4 g = grad(q * .4 + o); float d = val(q * 2.6 + o) , k = seen(34., px); s.alb = mix(A.rgb, B.rgb, smoothstep(-.7, .9, g.a + p.y * -.45)); s.alb *= 1. - .75 * k * smoothstep(.43, .55, d) * smoothstep(-.1, .4, val(q * .7 - o)); s.bump = g.rgb * .006;
  } else if (is == 2) { // marble
    float g = val(q * .23 + o), h = val(q * .61 - o), k = seen(26., px), u = dot(q, vec3(.52, .78, .35)) * 2.6 + g * 5.2 + h * 1.5 + val(q * 1.7 + o) * .35 * k, w = dot(q, vec3(-.7, .3, .65)) * 3.7 + g * 4. - h * 2.4 + 1.7, a = 1. - abs(sin(u)), b = 1. - abs(sin(w)), a2 = a * a, m = sat(.45 + h * 1.5);
    s.alb = mix(A.rgb, mix(A.rgb, B.rgb, .45), sat(.18 + .35 * g + .3 * a2 * a)); s.alb = mix(s.alb, B.rgb, sat(pow(a2, 9.) * (.25 + .75 * m) + pow(b, 26.) * .45 * m * k));
  } else if (is == 3) { // turned wood: rings, and pores drawn out along the grain
    vec3 w = q; w.xz += .10 * vec2(val(q * .4 + o), val(q * .4 - o)); w += vec3(.35, 0., .22) * (seed + .4); float r = length(w.xz) * 5.5 + val(vec3(q.x, q.y * .3, q.z) * .8 + o) * .55, t = fract(r), late = smoothstep(.15, .85, t) * (1. - smoothstep(.88, 1., t)), k = seen(60., px);
    float pore = val(vec3(q.x * 5., q.y * .5, q.z * 5.) + o), fine = val(vec3(q.x * 9., q.y * .9, q.z * 9.) + o); s.alb = mix(A.rgb, B.rgb, late * .75) * (1. + .16 * fine * k) * (1. - .45 * k * smoothstep(.25, .6, pore)); s.rough = B.w + .12 * pore; s.coat = .8;
  } else if (is == 4) { // terrazzo
    vec4 c = chips(q * 3.1 + o * 3.), d = chips(q * 7.3 + o * 5.); float e = smoothstep(.10, .10 + max(.03, px * 3.), c.a) * step(.42, c.x), e2 = smoothstep(.12, .12 + max(.05, px * 7.), d.a) * step(.55, d.x) * seen(9., px);
    vec3 warm = mix(B.rgb, uMat[((kind + 2 + int(c.y * 3.99)) % 10) * 3].rgb, .6), c2 = mix(vec3(.9, .86, .8), B.rgb, d.y); s.alb = A.rgb * (1. + .07 * val(q * 3. + o)); s.alb = mix(s.alb, c2 * (.8 + .4 * d.z), e2); s.alb = mix(s.alb, warm * (.7 + .6 * c.z), e);
  } else if (is == 5) { // metal, polished on a lathe
    float k = seen(90., px), l = val(vec3(q.x * .15, q.y * 11., q.z * .15) + o), g = val(q * .7 + o); s.f0 = mix(A.rgb, B.rgb, sat(.18 + .3 * g)); s.alb = vec3(0.); s.rough = B.w + .07 * g + .05 * l * k; s.bump = vec3(0., l * .02 * k, 0.);
  } else if (is == 6) { // felt
    float k = seen(110., px); vec4 h = grad(q * 6.5 + o); float g = val(q * 1.6 + o); s.alb = mix(A.rgb, B.rgb, sat(.45 + .5 * g + .6 * h.a * k)); s.bump = h.rgb * .05 * k; s.coat = 0.; s.fuzz = 1.;
  } else if (is == 7) { // mother of pearl
    vec4 g = grad(q * .5 + o); s.alb = mix(A.rgb, B.rgb, sat(.5 + g.a)); s.bump = g.rgb * .012; s.f0 = vec3(.09);
  } else if (is == 9) { // glass
    vec4 g = grad(q * .45 + o); s.bump = g.rgb * .008; s.alb = vec3(0.);
  } else if (is == 10) { // wax
    vec4 g = grad(q * .6 + o), h = grad(q * 2.7 - o); s.alb = mix(A.rgb, B.rgb, sat(.3 + .6 * g.a)); s.bump = g.rgb * .02 + h.rgb * .012 * seen(22., px); s.coat = .8;
  } else { // speckled stone
    float k = seen(50., px), a = val(q * 3.2 + o), b = val(q * 5. - o), g = val(q * .5 + o); s.alb = mix(A.rgb, B.rgb, sat(.25 + .5 * g + k * (1.5 * smoothstep(.05, .5, a) - .9 * smoothstep(.1, .5, b)) * .6)); s.coat = .7;
  }
  return s;
}
/** What a mirror sees in the room when it looks from o along d. */
vec3 mirror(vec3 o, vec3 d, float rough) {
  float s = dot(d, uSun), e = .05 + rough * 2.6; vec3 w = vec3(0.); float win = 0.;
  if (s > 0.) { vec3 q = o + d * ((EYE - dot(o, uSun)) / s) - uSun * EYE; win = 1. - smoothstep(BEAM - e, BEAM + e, length(q)); }
  Hit h = Hit(1e9, vec3(0.), 0); bowl(o, d, h); if (h.m > 0) win = 0.; else room(o, d, h);
  vec3 P = o + d * h.t, c;
  if (h.m == 10) return uLamp; if (h.m == 1) c = mix(uBowlL, uBowlC * (uSunE * sat(dot(h.n, uSun)) * past(P) * (1. - uGlobe.w) + uBowlL), .6);
  else if (h.m < 6) c = (h.m == 5 ? uColC : uBowlC) * open_(P, h.n);
  else if (h.m == 6) c = uFloorC * (uSunE * uSun.y * beam(P) * beside(P) + open_(P, h.n) + lamps(P, h.n));
  else { c = uWallC * open_(P, h.n) * (h.m == 8 ? .55 : h.m == 9 ? .7 : 1.); if (h.m > 7) c += uWallC * lamps(P, h.n); c = mix(c, uAmbUp * 1.25, smoothstep(1.5, 6., P.y)); float z = length(P.xz * 8. / max(.1, P.y)); if (d.y > .3) { vec3 q = o + d * ((8. - o.y) / d.y); c = mix(c, uZenith * 1.3, 1. - smoothstep(2.9 - e, 2.9 + e, length(q.xz))); } }
  return mix(c, uSky * 1.5, win);
}
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (d * d); } // (times 1/π, which the sun's light already carries)
vec3 fres(vec3 f0, float c, float rough) { return f0 + (max(vec3(1. - rough), f0) - f0) * pow5(1. - c); }
/** The sun's glint: the sun is a small disc, so even a mirror shows it with a size. */
vec3 glint(vec3 N, vec3 V, vec3 f0, float rough) {
  vec3 h = normalize(V + uSun), F = f0 + (1. - f0) * pow5(1. - sat(dot(V, h))); float a = max(rough * rough, .0012) + uSoft * .35, nl = sat(dot(N, uSun)), nv = sat(dot(N, V)) + 1e-3, k = a * .5;
  return F * ggx(sat(dot(N, h)), a) * .25 * nl / ((nl * (1. - k) + k) * (nv * (1. - k) + k));
}
mat3 frame(float seed) { float a = seed * 6.2831853, b = fract(seed * 57.31) * 2. - 1., c = fract(seed * 191.7) * 6.2831853, s = sqrt(1. - b * b); vec3 z = vec3(s * cos(a), b, s * sin(a)), x = normalize(cross(abs(z.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), z)), y = cross(z, x); return mat3(x * cos(c) + y * sin(c), y * cos(c) - x * sin(c), z); }

/** Ball j as a polished neighbour shows it: n = the spot on it, w = from there to the middle of the ball that mirrors it (radius r). */
vec3 shown(int j, vec3 n, vec3 w, float r, float px) {
  vec4 L = texelFetch(uGlowB, at(j), 0); vec3 c = glow(j, n); float near = 1. - .9 * form(n, w, r);
  #ifdef DEEP
  vec4 info = texelFetch(uInfo, at(j), 0); int kind = int(info.x * 255. + .5); float seed = info.y + info.z / 256., nl = dot(n, uSun); Skin s = skin(kind, n * frame(seed), px, seed); vec3 a = s.alb + s.f0 * step(.2, max3(s.f0)), m = uMat[kind * 3].rgb * .72 + uMat[kind * 3 + 1].rgb * .24;
  c = max(c * .3, c * a / max(m, vec3(.02)) + a * uSunE * L.a * (max(0., nl) - .25 - .5 * nl) * (1. - hides(w, r)));
  #endif
  return c * near;
}

/** Coloured glass, perhaps with a twist of white in it. r = what is seen through it. */
vec3 glassy(int kind, vec3 q, vec3 dq, vec3 r, float thick, vec3 P, vec3 n, vec3 N, vec3 V, vec3 R, vec3 F, float open, float sun, float own, vec3 rd, vec3 amb) {
  vec3 A = uMat[kind * 3].rgb, B = uMat[kind * 3 + 1].rgb, S = uSunE * own; float twist = uMat[kind * 3 + 2].y, through = 1.; vec3 c = vec3(0.);
  r += S * 9. * smoothstep(.985, .998, dot(rd, uSun));
  if (twist > 0.) for (float k = 0.; k < 9.; k++) { vec3 p = q + dq * thick * (k + .5) / 9.; float a = atan(p.z, p.x) + p.y * 2.7, rr = length(p.xz), w = smoothstep(.86, .99, abs(sin(a * 1.5))) * (1. - smoothstep(.55, .75, rr)) * (1. - smoothstep(.7, .92, abs(p.y))); float o = sat(w * thick * .8) * twist; vec3 e = B * (amb * 1.2 + S * (.25 + .35 * sat(dot(p, uSun)))) * pow(A, vec3(thick * (k + .5) / 9. * .6)); c += e * o * through; through *= 1. - o; }
  c += r * through * pow(A, vec3(.25 + thick * .75)); c += A * (S * .10 + amb * .10); // a little is scattered on the way
  float s = dot(R, uSun), z = R.y > .3 ? length((P + R * ((8. - P.y) / R.y)).xz) : 9.; vec3 eye = P + R * ((EYE - dot(P, uSun)) / max(s, .01)) - uSun * EYE, e = around(P, R); e = mix(e, uZenith * 1.3, 1. - smoothstep(2.8, 3., z)); e = mix(e, uSky * 1.5, s > 0. ? 1. - smoothstep(BEAM - .1, BEAM + .1, length(eye)) : 0.);
  return c * (1. - F) + e * F * open + glint(N, V, vec3(.04), .05) * uSunE * sun;
}

/** Colour of ball i at P, seen along d. */
vec3 shadeBall(int i, vec4 b, vec3 P, vec3 d, float px, float phi) {
  vec4 info = texelFetch(uInfo, at(i), 0); int kind = int(info.x * 255. + .5); float seed = info.y + info.z / 256.; vec3 n = (P - b.xyz) / b.w, V = -d; mat3 T = frame(seed);
  float nv0 = max(dot(n, V), .05); Skin s = skin(kind, n * T, px / (b.w * nv0), seed); vec3 g = T * s.bump, N = normalize(n - (g - n * dot(g, n))), R = reflect(d, N); if (dot(R, n) < 0.) R = normalize(R - n * dot(R, n) * 1.05); float nl = dot(N, uSun), nv = sat(dot(N, V));
  float sun = past(P) * beam(P), ao = 0., tr = 1e9, tr2 = 1e9, v1 = 0., v2 = 0.; vec3 lean = vec3(0.), gi = vec3(0.); int hit = -1, hit2 = -1;
  int is = int(uMat[kind * 3].w + .5); vec3 ro = P, rd = R, ne = n; float thick = 0.;
  if (is == 9) { vec3 D = refract(d, N, .66); thick = max(0., -2. * dot(D, n)); ro = P + D * thick * b.w; ne = (ro - b.xyz) / b.w; rd = refract(D, -ne, 1.515); if (dot(rd, rd) < .5) rd = D; } // glass: where the look comes out again, and which way
  uvec4 Q = uvec4(0u);
  for (int k = 0; k < NEARS * 4; k++) {
    if ((k & 3) == 0) Q = touching(i, k >> 2); int j = int(Q.x); Q = Q.yzwx; if (j == NONE) break; vec4 a = ball(j); if (a.w <= 0.) continue; vec3 w = a.xyz - P, u = normalize(w); float F = form(n, w, a.w); ao += F; gi += glow(j, -u) * F; lean -= u * F; sun *= 1. - hides(w, a.w);
    w = a.xyz - ro; float bb = dot(w, rd); if (bb <= 0.) continue; // the two nearest that show in the polish, with edges that get softer the further away they are, on brushed things and near the rim, where the whole room is squeezed into a line
    float m = sqrt(max(0., dot(w, w) - bb * bb)), t = bb - sqrt(max(0., a.w * a.w - m * m)), v = sat((a.w - m) / (px * (1.2 + 2.4 * t / (b.w * max(nv, .08))) + 2. * t * s.rough * s.rough) + .5);
    if (v > 0.) { if (t < tr) { tr2 = tr; hit2 = hit; v2 = v1; tr = t; hit = j; v1 = v; } else if (t < tr2) { tr2 = t; hit2 = j; v2 = v; } }
  }
  if (dot(n, uSun) > -.02 && sun > .002) sun = min(sun, through(P, i, phi)); else sun = 0.;
  float open = 1. - min(ao, 1.); vec3 amb = gi / max(1., ao) + around(P, normalize(n + lean * .7)) * open;
  float edge = smoothstep(0., .4, dot(n, uSun)); // soft stuff catches light from the side, but not past the line where a ball shades itself
  vec3 dif = s.alb * (uSunE * sun * max(0., mix(nl, nl * .75 + .25, s.fuzz * .35 * edge)) + amb), F = fres(s.f0, nv, s.rough) * mix(1., .0, step(s.coat, .001));
  if (s.fuzz > 0.) dif += s.alb * (amb + uSunE * sun * .35 * edge) * s.fuzz * pow(1. - nv, 3.) * .9;
  float sub = is == 10 ? 1. : is == 2 ? .3 : is == 7 ? .4 : 0., own = texelFetch(uGlowB, at(i), 0).a;
  if (sub > 0.) { float g0 = dot(n, uSun), way = 2. * b.w * max(0., -g0); dif += s.alb * sqrt(s.alb) * uSunE * own * sub * .42 * exp(-way * (1.12 - s.alb) * 6. / sub) * (1. - smoothstep(-.15, .45, g0)); } // light that went in on the other side
  if (is == 7) { float f = 1. - nv; vec3 hue = .5 + .5 * cos(6.2831 * (f * 1.1 + vec3(0., .33, .67) + .15 * n.y)); dif *= mix(vec3(1.), .55 + .9 * hue, .28); F = min(F * mix(vec3(1.), 2. * hue, .7), vec3(1.)); } // (never more than all of the light: the rest of the ball gets what is left)
  // what the polish shows
  vec3 r = vec3(0.); float left = 1. - v1;
  if (left > .004) { r = s.rough > .5 ? around(P, R) * open : mix(mirror(ro + ne * 1e-3, rd, s.rough), around(P, R) * open + gi * .3, is == 9 ? 0. : smoothstep(.08, .5, s.rough) * .75); if (hit2 >= 0) r = mix(r, glow(hit2, normalize(ro + rd * tr2 - ball(hit2).xyz)), v2); }
  if (hit >= 0) { vec4 a = ball(hit); r = mix(r, shown(hit, normalize(ro + rd * tr - a.xyz), -rd * tr - ne * b.w, b.w, px * 2.5 / a.w + s.rough * .25), v1); }
  if (is == 5) { vec3 m = uMat[kind * 3].rgb; r = mix(r, luma(r) * vec3(1.08, 1., .9), .35 + .55 * (1. - m.b / max3(m)) * left * (1. - v2)); } // gold should look like gold in a green room too
  if (is == 9) return glassy(kind, n * T, refract(d, N, .66) * T, r, thick, P, n, N, V, R, F, open, sun, own, rd, amb);
  vec3 spec = r * F * s.coat + glint(N, V, s.f0, s.rough) * uSunE * sun * s.coat;
  return dif * (1. - max3(F) * s.coat * step(.001, dot(s.alb, s.alb))) + spec;
}

/** Colour of the fixed things. */
vec3 shadeFixed(Hit h, vec3 P, vec3 d, float px, float phi) {
  vec3 n = h.n, V = -d, alb, amb; float nv = max(dot(n, V), .08), rough = .8, coat = .3, sun = 1.; px /= nv; int m = h.m; vec3 q = P;
  if (m <= 4) { // stoneware: warm, speckled, a little uneven from the wheel
    float k = seen(60., px); vec4 g = grad(q * .5), t = grad(vec3(q.x * .3, q.y * 5., q.z * .3)); float sp = smoothstep(.36, .56, val(q * 4.3)) * k + smoothstep(.42, .6, val(q * 1.9 + .3)) * .8;
    alb = mix(mix(uBowlC, uBowlD, sat(.22 + .5 * g.a + .25 * t.a)), uBowlF, .55 * sat(sp)); n = normalize(n - (g.rgb * .006 + vec3(0., t.g, 0.) * .0035 * seen(60., px))); rough = .42; coat = .8;
  } else { // plaster, laid on with a trowel
    vec3 w = m == 5 ? vec3(atan(P.z, P.x) * RC, P.y, 0.) : m == 6 ? P.xzy : vec3(atan(P.z, P.x) * RW, P.y, length(P.xz)); float k1 = seen(5., px), k2 = seen(36., px); vec4 a = grad(w * vec3(.11, .17, .11)), b = grad(w * .55 + a.rgb * .02), c = grad(w * 4.1);
    vec3 g = a.rgb * .02 + b.rgb * .022 * k1 + c.rgb * .010 * k2; g = m == 6 ? g.xzy : m == 5 || m == 7 || m == 8 ? vec3(-sin(atan(P.z, P.x)), 0., cos(atan(P.z, P.x))) * g.x + vec3(0., g.y, 0.) : g; n = normalize(n - (g - n * dot(g, n)) * (m == 6 ? .5 : 1.));
    alb = (m == 5 ? uColC : m == 6 ? uFloorC : uWallC) * (1. + .10 * a.a + .10 * b.a * k1 + .07 * c.a * k2); if (m == 6) { rough = .5; coat = .7; }
  }
  if (m == 10) return uLamp * (.55 + .45 * nv) * (1. + .06 * val(q * 3.));
  sun = beam(P) * (m == 1 ? past(P) : m == 3 ? 1. : beside(P + n * .002)); if (dot(h.n, uSun) <= 0.) sun = 0.; if (m == 4 && dot(P, h.n) < 0.) sun *= past(P);
  if (sun > .002) sun = min(sun, through(P, -1, phi));
  float ao = 0.; vec3 gi = vec3(0.), lean = vec3(0.);
  if (m <= 3) for (int k = 0; k < BIGS; k++) { int j = uBig[k]; if (j < 0) break; vec4 a = ball(j); vec3 w = a.xyz - P; float F = form(h.n, w, a.w); ao += F; gi += glow(j, -normalize(w)) * F; sun *= 1. - hides(w, a.w); }
  else if (uGlobe.w > 0.) { vec3 w = uGlobe.xyz - P; ao += form(h.n, w, 1.) * uGlobe.w; }
  if (m == 1 || (m == 4 && dot(P, h.n) < 0.)) amb = mix(uBowlL, open_(vec3(0.), vec3(0., 1., 0.)), .5 * (1. - uTop)); else amb = open_(P, h.n);
  if (m == 6) { float r = length(P.xz); amb *= 1. - .55 * exp(-(r - RC) * 2.4); amb *= 1. - .45 * exp(-(RW - r) * 1.5); amb *= 1. - .8 * form(h.n, -P, RB); }
  if (m == 5) amb *= (1. - .85 * form(h.n + vec3(0., .5, 0.), vec3(P.x, 0., P.z) * .3 - P, RB)) * (1. - .4 * exp((FLOOR - P.y) * 2.5));
  if (m >= 7) { float y = P.y - FLOOR; amb *= 1. - .4 * exp(-y * 1.4); if (m > 7) { vec2 u; float mi, e = niche(P, u, mi); amb *= m == 8 ? .42 + .3 * exp(e * 3.) : .7; } }
  if (m > 7) amb += lamps(P, h.n) * 2.6; else if (m == 6) amb += lamps(P, h.n);
  amb = amb * (1. - min(ao, 1.)) + gi / max(1., ao); vec3 c = alb * (uSunE * sun * sat(dot(n, uSun)) + amb);
  if (m >= 7 && dot(P, uSun) > 0.) c = mix(c, uSky * 2.2, beam(P)); // the window itself
  if (m == 6) { vec3 R = reflect(d, normalize(n + vec3(0., 14., 0.))); float F = .035 + .965 * pow5(1. - sat(R.y)); return c * (1. - F * .5) + mirror(P + vec3(0., .01, 0.), R, .3) * F * .8 * (1. - min(ao, .9)) + glint(n, V, vec3(.04), rough) * uSunE * sun * .5; }
  if (coat > .5) { vec3 R = reflect(d, n); float F = fres(vec3(.04), sat(dot(n, V)), rough).x * coat; c = c * (1. - F) + (m == 1 ? uBowlL : around(P + n * .01, R)) * F * (1. - min(ao, .9)) + glint(n, V, vec3(.04), rough) * uSunE * sun * coat; }
  return c;
}
`;
