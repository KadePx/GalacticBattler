// Everything that stands on the land or moves over it, drawn from the arrays shapes.ts makes.
import * as THREE from 'three';
import { CARS, type Life } from '../life';
import { along, clamp, fieldAt, H, lerp, PART, rng, sheetOf, ss, stroll, topY, W, wx, wz } from '../paper';
import { copyOf, cutOf, each, send } from './arrays';
import type { Defines } from './land';
import { BEAM_F, BEAM_V, FIELD_F, FIELD_V, HOUSE_F, HOUSE_V, LAMP_F, LAMP_V, RAIL_F, RAIL_V, TREE_F, TREE_V } from './propsGlsl';
import { type Copies, NEVER, type Shapes } from './shapes';
import type { Line } from '../types';
import type { Uniforms } from './uniforms';
import { makeWoods } from './woods';

/** How a thing is drawn in the picture, and how into the sun's shadow map. */
export interface Paint { show: THREE.ShaderMaterial; shade: THREE.ShaderMaterial }
export type Thing = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
export interface Props {
  group: THREE.Group;
  /** d is how far away the eye is, detail how much the machine can take. */
  view(d: number, detail: number, pxPerRad: number): void;
  move(t: number, grow: number, d: number, cx: number, cz: number, turn: number): void;
  /** Houses, or trees as well, were changed by hand: they are looked through again even if nothing else has moved. */
  touch(trees?: boolean): void;
  /** What else moves: asked every frame, after everything here has moved and before it is drawn. */
  also: ((t: number, d: number, cx: number, cz: number) => void) | null;
  tools: Tools;
  /** Dresses everything for the sun's camera, lets it draw, and puts everything back. */
  asShadows(draw: () => void): void;
}

export type Herd = ReturnType<ReturnType<typeof herds>>;
/** For those who bring more things into the picture. */
export interface Tools {
  add(g: THREE.BufferGeometry, p: Paint, cast?: boolean): Thing;
  drop(o: Thing): void;
  /** Many copies of one model, each put where it is every frame. */
  herd(model: string, src: Copies, p: Paint, cast?: boolean): Herd;
  inView(x: number, y: number, z: number, r: number): boolean;
  puff(x: number, y: number, z: number, s: number): void;
  seat(p: Line, s: number, half: number): [x: number, y: number, z: number, th: number, tilt: number];
  fields: THREE.BufferGeometry; lines: THREE.BufferGeometry; lamps: THREE.BufferGeometry; posts: THREE.BufferGeometry;
}

const V4 = (x: number, y: number, z: number, w: number) => ({ value: new THREE.Vector4(x, y, z, w) });

/** Every paint the things need. They know nothing of a land yet, so their shaders can be built while it is still being prepared. */
export function makePaints(U: Uniforms) {
  const all: Paint[] = [], two = THREE.DoubleSide;
  const own = { ...U, uTree: V4(1, 1, 0.035, 1), uHouse: V4(1, 1, 0, 1), uAxle: { value: 0.98 }, uWide: { value: 1 }, uPt: { value: 1 } }, plain = { ...own, uHouse: V4(1, 1, 0, 1) }; // plain: things that move keep their size longer than houses do
  const paint = (v: string, f: string, uniforms: typeof own, def: Defines = {}, side: THREE.Side = THREE.FrontSide): Paint => { const mk = (d: Defines, s: THREE.Side) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines: { SUNS: 4, TAPS: 12, RIM: '1.', ...def, ...d }, vertexShader: v, fragmentShader: '#define PIXEL gl_FragCoord.xy\n' + f, side: s }), p = { show: mk({}, side), shade: mk({ DEPTH: 1 }, THREE.DoubleSide) }; all.push(p); return p; };
  /** The same paint with some settings of its own. It needs no shader of its own, unless def says so. */
  const twin = (p: Paint, to: object, def: Defines = {}): Paint => { const mk = (m: THREE.ShaderMaterial) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...m.uniforms, ...to }, defines: { ...m.defines, ...def }, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, side: m.side }), q = { show: mk(p.show), shade: mk(p.shade) }; all.push(q); return q; };
  const glow = (v: string, f: string, side: THREE.Side = THREE.FrontSide) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: own, vertexShader: v, fragmentShader: f, side, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const still = { ...own, uHouse: V4(1, 1.1, 0, 1) }, smoke = { ...own, uTree: V4(1, 1, 0, 1) }, cloud = { ...own, uTree: V4(1, 1, 0, 0) };
  return { own, plain, all, twin, wood: paint(TREE_V, TREE_F, own, {}, two), brick: paint(HOUSE_V, HOUSE_F, own), mill: paint(HOUSE_V, HOUSE_F, own, { MILL: 1 }, two), pit: paint(HOUSE_V, HOUSE_F, { ...own, uAxle: { value: 1.5 } }, { MILL: 1 }, two), body: paint(HOUSE_V, HOUSE_F, plain, {}, two), balloon: paint(HOUSE_V, HOUSE_F, plain, { GLOW: 1 }, two), bird: paint(HOUSE_V, HOUSE_F, plain, { BIRD: 1 }, two), rose: paint(HOUSE_V, HOUSE_F, still, {}, two), field: paint(FIELD_V, FIELD_F, own, {}, two), way: paint(RAIL_V, RAIL_F, own, {}, two), puff: paint(TREE_V, TREE_F, smoke, { LEAN: 1 }, two), haze: paint(TREE_V, TREE_F, cloud, { CLOUD: 1, LEAN: 1 }, two), lamp: glow(LAMP_V, LAMP_F), beam: glow(BEAM_V, BEAM_F, two) };
}
export type Paints = ReturnType<typeof makePaints>;

/** Copies of models of which only those are handed to the graphics chip that are in the picture, or near enough to throw a shadow into it. */
const herds = (U: Uniforms, S: Shapes, plain: Paints['plain'], add: Tools['add'], inView: Tools['inView']) => (model: string, src: Copies, p: Paint, cast = true) => {
  const N = src.a.length, at = { iA: each(new Float32Array(N)), iB: each(new Float32Array(N)), iC: each(new Uint8Array(N)), iD: each(new Uint8Array(N)) }, all = Object.values(at), g = copyOf(cutOf(S.models[model]), at, 0), a = at.iA.array, b = at.iB.array, c = at.iC.array, d = at.iD.array; let n = 0; for (const q of all) q.setUsage(THREE.DynamicDrawUsage);
  return {
    o: add(g, p, cast), src,
    /** Shows copy i where it stands. */
    take(i: number) { const j = n++ * 4; i *= 4; for (let k = 0; k < 4; k++) { a[j + k] = src.a[i + k]; b[j + k] = src.b[i + k]; c[j + k] = src.c[i + k]; d[j + k] = src.d[i + k]; } },
    /** Shows copy i somewhere else. tilt: how far its front points up. */
    put(i: number, x: number, y: number, z: number, th: number, s: number, sy = 1, tilt = 0) { if (s < 0.003 || n * 4 >= N || !inView(x, y, z, s * plain.uHouse.value.x * 3 + 7)) return; const j = n++ * 4; i *= 4; a[j] = x; a[j + 1] = y / U.uVy.value; a[j + 2] = z; a[j + 3] = s; b[j] = th; b[j + 1] = sy; b[j + 2] = -2 - tilt; b[j + 3] = NEVER; for (let k = 0; k < 4; k++) { c[j + k] = src.c[i + k]; d[j + k] = src.d[i + k]; } },
    done() { g.instanceCount = n; send(all, n); n = 0; },
  };
};

export function makeProps(U: Uniforms, S: Shapes, L: Life, paints: Paints): Props {
  const group = new THREE.Group(), casters: { o: Thing; paint: Paint }[] = [], quiet: THREE.Object3D[] = [], { own, plain, body } = paints;
  const add = (g: THREE.BufferGeometry, p: Paint, cast = true): Thing => { const o = new THREE.Mesh(g, p.show); o.matrixAutoUpdate = false; if (!g.boundingSphere) o.frustumCulled = false; group.add(o); if (cast) casters.push({ o, paint: p }); else quiet.push(o); return o; };

  const woods = makeWoods(U, S, own.uTree, (g) => add(g, paints.wood));

  // ---------- copies of models ----------
  const sides = new THREE.Frustum(), inView = (x: number, y: number, z: number, r: number) => { for (const { normal: n, constant: c } of sides.planes) if (n.x * x + n.y * y + n.z * z + c < -r) return false; return true; };
  const herd = herds(U, S, plain, add, inView);
  const houses = Object.entries(S.houses).filter(([m]) => S.models[m]).map(([m, c]) => herd(m, c, m === 'mill' ? paints.mill : m === 'pit' ? paints.pit : S.axles?.[m] ? paints.twin(paints.mill, { uAxle: { value: S.axles[m] } }) : paints.brick)), seen = new Float64Array(19);
  const cull = () => {
    const key = [...U.uVP.value.elements, U.uNow.value, own.uHouse.value.x, own.uHouse.value.y]; if (key.every((v, i) => v === seen[i])) return; seen.set(key); const [grow, big, few] = key.slice(16), vy = U.uVy.value;
    for (const h of houses) { const { a, b, c, n } = h.src; for (let i = 0, k = 0; i < n; i++, k += 4) if (c[k + 3] / 255 - 0.05 < few && (b[k + 2] <= 0 || grow > b[k + 2] - 0.05) && grow < b[k + 3] + 0.03 && inView(a[k], a[k + 1] * vy, a[k + 2], Math.abs(a[k + 3]) * big * 3 + 7)) h.take(i); h.done(); }
  };
  const p = S.posts, posts = copyOf(cutOf(S.models.post), { iA: each(p.a), iB: each(p.b), iC: each(p.c), iD: each(p.d) }, p.n); add(posts, paints.brick);

  // ---------- fields, railways and roads, lamps ----------
  const fields = cutOf(S.fields), lines = cutOf(S.lines), lamps = cutOf(S.lamps);
  { const g = fields; g.setIndex(new THREE.BufferAttribute(S.fields.index, 1)); add(g, paints.field); }
  { const g = lines; for (const p of S.lines.parts) { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(new THREE.BufferAttribute(p.index, 1)); q.boundingSphere = new THREE.Sphere(new THREE.Vector3((p.x + 0.5) * PART - W / 2, 12, (p.y + 0.5) * PART - H / 2), PART * 0.71 + 16); add(q, paints.way); } }
  { const o = new THREE.Points(lamps, paints.lamp); o.frustumCulled = false; o.renderOrder = 5; quiet.push(o); group.add(o); }
  // at night every lighthouse sweeps the sea with two sheets of light, each cut in three layers
  if (S.beams.a.length) {
    const P: number[] = [], I: number[] = [], N = 10; for (const side of [0, 1]) for (let i = 0; i <= N; i++) for (const e of [-1, 1]) { P.push(i / N, e, side); if (i < N && e < 0) { const o = P.length / 3 - 1; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.setAttribute('iA', each(S.beams.a)); g.setAttribute('iB', each(S.beams.b, 2)); g.instanceCount = S.beams.a.length / 4; const m = new THREE.Mesh(g, paints.beam); m.frustumCulled = false; m.renderOrder = 4; quiet.push(m); group.add(m);
  }

  // ---------- things that move ----------
  const move = (m: string, p = body, cast = true) => herd(m, S.movers[m], p, cast), engines = move('engine'), wagons = move('wagon'), sloops = move('sloop'), steamers = move('steamer'), wakes = move('wake', body, false), folk = move('folk'), carts = move('cart'), balloons = move('balloon', paints.balloon), birds = move('bird', paints.bird);
  const NP = L.smoke.length * 7 + L.trains.length * 9 + L.boats.length * 4, pa = { aP: each(new Float32Array(NP * 4)), aC: each(new Uint8Array(NP * 4).map((_, i) => [250, 244, 238, 0][i % 4])), aR: each(new Float32Array(NP * 4).map((_, i) => [0, 1, 0, NEVER][i % 4])) }, puffs = copyOf(cutOf(S.puff), pa, 0); pa.aP.setUsage(THREE.DynamicDrawUsage); pa.aR.setUsage(THREE.DynamicDrawUsage); add(puffs, paints.puff);
  const NC = 21, cr = rng(23), sky = L.clouds, drift = Array.from({ length: NC }, (_, i): { a: number; h: number; x: number; z: number; s: number; ring?: { w: number; r: number } } => { const a = (cr() - 0.5) * 0.4, h = cr() * 8; return i < sky.length ? { a, h, ...sky[i] } : { a, x: 0, z: 0, ring: { w: ((i - sky.length + cr() * 0.6) / (NC - sky.length)) * 6.283, r: 600 + cr() * 420 }, s: 46 + cr() * 62, h: cr() * 30 }; });
  const veils = S.clouds.map((c) => { const n = NC / 3, at = { aP: each(new Float32Array(n * 4)), aC: each(new Uint8Array(n * 4).map((_, i) => [255, 254, 251, 0][i % 4])), aR: each(new Float32Array(n * 4).map((_, i) => [0, 1, 0, NEVER][i % 4])) }; at.aP.setUsage(THREE.DynamicDrawUsage); add(copyOf(cutOf(c), at, n), paints.haze, false); return at; });
  { const o = L.rose, r = Math.min(52, o.d * 0.62), y = topY(sheetOf(fieldAt(o.x, o.y))) + 0.6; U.uRose.value.set(wx(o.x), wz(o.y), r * 1.12); const g = copyOf(cutOf(S.models.rose), { iA: each(new Float32Array([wx(o.x), y, wz(o.y), r])), iB: each(new Float32Array([0, 1, 0, NEVER])), iC: each(new Uint8Array([255, 255, 255, 0])), iD: each(new Uint8Array(4).fill(255)) }, 1); add(g, paints.rose); }

  let puffN = 0, puffI = 0; const puff = (x: number, y: number, z: number, s: number) => { const id = puffI++; if (s < 0.004 || puffN >= NP || !inView(x, y, z, s * 2 + 8)) return; const j = puffN++ * 4, a = pa.aP.array; a[j] = x; a[j + 1] = y / U.uVy.value; a[j + 2] = z; a[j + 3] = s; pa.aR.array[j] = id * 2.4; };
  /** Where something is that goes back and forth over a stretch: how far along, and which way it faces. */
  const shuttle = (u: number, l: number): [number, number] => ((u = ((u % 2) + 2) % 2) < 1 ? [u * l, 1] : [(2 - u) * l, -1]);
  /** The same for a train, as a part of the whole way: it sets off gently, eases to a stop at the end and waits there before it comes back. */
  const ride = (t: number, r: Life['trains'][0]): number => { const l = r.p.total - 1.16 * (CARS + 1) - 2, slow = 5, run = l / r.v + slow, all = 2 * (run + 7); t = (((t + r.s * all) % all) + all) % all; const back = t >= all / 2, q = Math.min(back ? t - all / 2 : t, run), s = q < slow ? (r.v * q * q) / (2 * slow) : q < run - slow ? r.v * (q - slow / 2) : l - (r.v * (run - q) ** 2) / (2 * slow); return (back ? l - s : s) / l; };
  /** Something that rests on a line with two axles, half apart from its middle: where, how high, which way it looks and how it tilts. */
  const seat = (p: Line, s: number, half: number): [x: number, y: number, z: number, th: number, tilt: number] => { const [x0, y0, z0] = along(p, s - half), [x1, y1, z1] = along(p, s + half), vy = U.uVy.value; return [(x0 + x1) / 2, ((y0 + y1) / 2) * vy, (z0 + z1) / 2, Math.atan2(z0 - z1, x1 - x0), Math.atan2((y1 - y0) * vy, Math.hypot(x1 - x0, z1 - z0))]; };
  const props: Props = {
    group, also: null,
    tools: { add, herd, inView, puff, seat, fields, lines, lamps, posts, drop(o) { group.remove(o); const i = casters.findIndex((c) => c.o === o), k = quiet.indexOf(o); if (i >= 0) casters.splice(i, 1); if (k >= 0) quiet.splice(k, 1); o.geometry.dispose(); } },
    touch(trees) { seen[0] = NaN; if (trees) woods.touch(); },
    view(d, detail, pxPerRad) {
      const h = ss(170, 1000, d); sides.setFromProjectionMatrix(U.uVP.value); woods.view(d, detail, pxPerRad);
      own.uHouse.value.x = lerp(1, 6.4, h); own.uHouse.value.y = d > 520 ? 0.045 : lerp(1.06, 0.09, ss(170, 520, d)); plain.uHouse.value.y = 1.06; own.uWide.value = clamp((d / pxPerRad) * 1.25 / 0.26, 1, 9); own.uPt.value = pxPerRad; plain.uHouse.value.x = lerp(1, 3.6, h); cull();
    },
    move(t, grow, d, cx, cz, turn) {
      puffN = puffI = 0; const on = ss(0.9, 1, grow), now = U.uNow.value, vy = U.uVy.value, big = plain.uHouse.value.x, gap = 1.16 * big, len = gap * (CARS + 1), near = 1 - ss(330, 620, d), few = 1 - ss(260, 420, d);
      L.trains.forEach((r, i) => {
        // the engine keeps its end: one way it pulls, the other way it pushes. Some look one way along their line, some the other
        const l = r.p.total, room = ss(3, 6, l - len), ahead = r.goods ? -1 : 1, head = (time: number) => { const s = len + 1 - 0.5 * gap + ride(time, r) * (l - len - 2); return ahead > 0 ? s : l - s; };
        const h = head(t), put = (o: typeof engines, j: number, s: number) => { const [x, y, z, a, tilt] = seat(r.p, s, 0.36 * big); o.put(j, x, y + 0.03, z, ahead > 0 ? a : a + Math.PI, on * room, 1, tilt * ahead); }; if (!(on * room)) return; put(engines, i, h); for (let k = 0; k < CARS; k++) put(wagons, i * CARS + k, h - ahead * (k + 1) * gap);
        for (let k = 0; k < 9; k++) { const g = (t * 0.42 + k / 9) % 1, [x, y, z] = along(r.p, head(t - g / 0.42) + ahead * 0.38 * big); puff(x + g * 0.5 * big, y * vy + (0.75 + g * 1.7) * big, z - g * 0.3 * big, on * near * room * big * (0.12 + g * 0.42) * (1 - ss(0.55, 1, g))); } // each puff stays where the engine was when it left the chimney
      });
      L.smoke.forEach((w, i) => { const v = ss(w.at, w.at + 0.06, now) * (w.on ?? 1) * (w.small === 2 ? 0.3 : w.small ? 0.6 : 1) * near, k0 = own.uHouse.value.x, sh = w.small === 2 ? 0.45 : 1; for (let k = 0; k < 7; k++) { const g = (t * 0.075 + k / 7 + i * 0.37) % 1; puff(w.x + (g * 2.7 * sh + Math.sin(g * 7 + i) * 0.16) * k0, w.gy * vy + (w.up + 0.1 + g * 2.6 * sh) * k0, w.z - (g * 0.9 * sh + Math.cos(g * 6 + i * 2) * 0.12) * k0, v * k0 * (0.17 + g * 0.6) * (1 - ss(0.62, 1, g))); } });
      let boat = 0; L.boats.forEach((b, i) => { const [s, dir] = shuttle((t * b.v) / b.c.total + b.s * 2, b.c.total), [x, y, z, a] = along(b.c, s), th = dir > 0 ? a : a + Math.PI, bob = Math.sin(t * 1.3 + i) * 0.03; sloops.put(boat, x, y * vy + 0.02 + bob, z, th, (1 - on) * 1.15); steamers.put(boat++, x, y * vy + 0.05 + bob, z, th, on * 1.05); wakes.put(i, x, y * vy + 0.025, z, th, 1.1); for (let k = 0; k < 4; k++) { const g = (t * 0.2 + k / 4 + b.s) % 1; puff(x - Math.cos(th) * (0.28 + g * 2.2) * big, y * vy + (0.95 + g * 1.3) * big, z + Math.sin(th) * (0.28 + g * 2.2) * big, on * near * big * (0.1 + g * 0.38) * (1 - ss(0.55, 1, g))); } });
      L.ships.forEach((f, i) => { const old = (f.late ? ss(0.36, 0.44, grow) : 1) * (f.big ? 1 - ss(0.82, 0.9, grow) : 1), ship = f.big && on > 0, bob = Math.sin(t * 1.2 + i * 1.7) * 0.022, a = f.a + Math.sin(t * 0.13 + i) * 0.16, x = wx(f.x), z = wz(f.y); if (ship) steamers.put(boat + i, x, f.gy * vy + 0.05 + bob, z, a, on * 1.05 * few); else sloops.put(boat + i, x, f.gy * vy + 0.02 + bob, z, a, old * 0.95 * few); });
      L.moored.forEach((m, i) => sloops.put(boat + L.ships.length + i, wx(m.x), -0.24 * vy + Math.sin(t * 1.1 + i) * 0.02, wz(m.y), m.a, 0.9));
      const close = d < 125, sm = ss(125, 95, d); folk.o.visible = carts.o.visible = close;
      if (close) {
        const R2 = (d * 1.5 + 12) ** 2;
        L.crowd.forEach((p, i) => { const X = wx(p.t.cx) - cx, Z = wz(p.t.cy) - cz, from = p.b.t, y = U.uTB.value[p.t.k].w; if (X * X + Z * Z > R2 || (!p.old && (y <= from + 0.05 || (from === 0 && y < 0.3)))) return; const q = p.s + t * p.v; let s = q, w = p.v; if (!p.all) { const m = ((q % (2 * p.L)) + 2 * p.L) % (2 * p.L); s = m < p.L ? m : 2 * p.L - m; if (m >= p.L) w = -w; } const a = stroll(p.t, p.b, p.s0 + s, p.o), b = stroll(p.t, p.b, p.s0 + s + (w > 0 ? 0.06 : -0.06), p.o); folk.put(i % folk.src.n, wx(a[0]), p.y * vy + Math.abs(Math.sin(t * 5 + i * 2.1)) * 0.012, wz(a[1]), Math.atan2(-(b[1] - a[1]), b[0] - a[0]), sm * 1.08, p.h); });
        L.teams.forEach((c, i) => { const [s, dir] = shuttle((t * c.v) / c.p.total + c.s * 2, c.p.total), [x, y, z, a, tilt] = seat(c.p, s, 0.16), X = x - cx, Z = z - cz, side = 0.05 * dir; if (X * X + Z * Z < R2 && (!c.late || grow > 0.32)) carts.put(i, x + Math.sin(a) * side, y + 0.035, z + Math.cos(a) * side, dir > 0 ? a : a + Math.PI, sm * 1.05 * (c.late ? ss(0.32, 0.4, grow) : 1), 1, tilt * dir); });
        folk.done(); carts.done();
      }
      L.balloons.forEach((b, i) => { const a = t * 0.02 + i * 2; balloons.put(i, b.x + Math.cos(a) * 6, 9 + Math.sin(t * 0.4 + i) * 0.4 + (i % 3) * 1.5, b.z + Math.sin(a) * 5, t * 0.05 + i, 1.5); });
      if (d < 260) L.towns.forEach((f, k) => { const eye = U.uCam.value, y = 7.5 + Math.sin(t + k) * 0.5; for (let i = 0; i < 5; i++) { const a = t * 0.16 + k * 1.9, r = 9 + (k % 3) * 2 + (i - 2) * 0.75, b = a + (i - 2) * 0.09 * 0.35 - Math.abs(i - 2) * 0.045, x = wx(f.cx) + Math.cos(b) * r, z = wz(f.cy) + Math.sin(b) * r; birds.put(k * 5 + i, x, y, z, -a, 0.85 * ss(24, 34, Math.hypot(x - eye.x, 7.5 - eye.y, z - eye.z))); } });
      props.also?.(t, d, cx, cz); for (const o of [engines, wagons, sloops, steamers, wakes, balloons, birds]) o.done(); puffs.instanceCount = puffN; send([pa.aP, pa.aR], puffN);
      const by = 1 - ss(170, 520, d), over = ss(230, 520, d); drift.forEach((c, i) => { const g = c.ring, w = (g?.w ?? 0) + t * 0.0012, x = g ? cx + Math.cos(w) * g.r : c.x + Math.sin(t * 0.045 + i * 1.7) * 8, z = g ? cz + Math.sin(w) * g.r : c.z + Math.cos(t * 0.036 + i * 2.3) * 5, s = c.s * (g ? by : over), v = veils[i % 3], j = Math.floor(i / 3) * 4; v.aP.array.set([x, (40 + c.h) / vy, z, Math.max(s, 0.0001)], j); v.aR.array[j] = c.a + turn; if (!g) U.uCl.value[i].set(x, z, Math.cos(c.a + turn) / Math.max(s, 0.01), Math.sin(c.a + turn) / Math.max(s, 0.01)); }); U.uClK.value = over > 0.004 ? over * lerp(0.42, 0.22, U.uNight.value) : -(1 - ss(150, 232, d)) * lerp(0.34, 0.16, U.uNight.value); for (const v of veils) v.aP.needsUpdate = v.aR.needsUpdate = true;
    },
    asShadows(draw) {
      const hide = quiet.filter((o) => o.visible); for (const o of hide) o.visible = false; for (const c of casters) c.o.material = c.paint.shade;
      draw(); for (const c of casters) c.o.material = c.paint.show; for (const o of hide) o.visible = true;
    },
  };
  return props;
}
