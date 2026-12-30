// Every model of the playable version side by side on a meadow, to look at while drawing them: ?models=1 on this PC,
// best seen with land=10&x=380&y=186&zoom=.9&tilt=.04&clean=1 (and time=night).
// More of the address: only=forge,smithy shows just those (houses of the town may be named too), at=380,186 where the
// middle of the rows lies on the map, wide=36 how long a row may get, gap=0.75 and room=1.9 how much lies between them,
// turned=0.6 turns every model (walls that stand exactly along the map make the lights in their windows flicker),
// size=1.4 makes them larger, high=0.5 squeezes them, smoke=0 lets no smoke rise. site=grainmill shows how that work is
// built instead: pegged out, half grown between scaffolds, and nearly done.
import { PLAN } from '../footprint';
import { CITY } from '../game/citymodels';
import { AXLE, CHIMNEYS, GAME_MODELS, GAME_PLAN, WAGONS, WHEELS } from '../game/models';
import type { Paint } from '../gfx/props';
import type { Picture } from '../gfx/render';
import { copies } from '../gfx/shapes';
import { ground, H, ss, W, wx, wz } from '../paper';
import type { Ready } from '../prepare';

/** The rows of the sheet, as for a group photograph: the tall ones at the back, and shorter rows towards the front, where everything looks larger. A few old houses stand among them to compare sizes. */
const ROWS = ['cathedral markethall bathhouse palmhouse', 'stepped guild mansard parade terraces khan galleries shophouses', 'waterworks gasworks glassworks cementworks sodaworks', 'cottonmill ragpaper soapworks school watercastle fountain springhouse outfall trench', 'church engineworks storehouse brickworks forge woolmill grainmill hall', 'sawmill smithy saltery stockyard powdermill tarkiln cottage town', 'quarry claypit saltpans nitrepit sulphur fold cowshed', 'cokeovens blastfurnace rollingmill coppersmelter limepit pumphouse halt cranes', 'camp logpile stump haystack fishhut netrack jetty barn sandpit bales', 'cow tent pegs scaffold stack'];
/** Walls and roof of each, about as the game colours them. */
const COLOURS: Record<string, [wall: string, roof: string]> = {
  sawmill: ['#f4dfc2', '#3f7d7c'], brickworks: ['#fbf3e4', '#c9443c'], forge: ['#e8dcc6', '#4a3f5e'], smithy: ['#fbf3e4', '#4a3f5e'], grainmill: ['#fff4e0', '#e9b949'], saltery: ['#dfe9e4', '#39708a'], stockyard: ['#f0c7a4', '#b63d45'], woolmill: ['#fbf3e4', '#8a4a6b'], powdermill: ['#f7e6b8', '#d9533f'], tarkiln: ['#f4dfc2', '#39505e'], rollingmill: ['#d3775c', '#3f7d7c'], pumphouse: ['#fbf3e4', '#3c3350'], halt: ['#fbf3e4', '#d9533f'], loco: ['#2f938b', '#d9503f'], coach: ['#d9533f', '#fff4e0'], van: ['#ea5a45', '#4a3f5e'], heaped: ['#7f9fa8', '#fff'], sacked: ['#ffd04f', '#fff'], casked: ['#4cc6ca', '#fff'], barred: ['#edc48f', '#fff'],
  cementworks: ['#eef0ee', '#5f7f9c'], sodaworks: ['#fbf3e4', '#d9733f'], glassworks: ['#f4dfc2', '#2f938b'], soapworks: ['#fff4e0', '#e0738c'], cottonmill: ['#c9695a', '#3d4f7a'], ragpaper: ['#fbf3e4', '#3f7f9c'], waterworks: ['#c65f48', '#2f6f8a'], gasworks: ['#b9523f', '#3c3350'], school: ['#c9614c', '#e9b949'], watercastle: ['#fbf3e4', '#2f8f88'],
  ...Object.fromEntries(Object.values(CITY).flatMap((c) => [...c.blocks, c.pride].map((m, i) => [m, [c.w[i % c.w.length], c.r[i % c.r.length]] as [string, string]]))),
  storehouse: ['#f7e6b8', '#c9443c'], engineworks: ['#c65f48', '#3c3350'], camp: ['#ffffff', '#4f8a5a'], cow: ['#a5583f', '#ffffff'], cowshed: ['#b8463c', '#d9533f'], barn: ['#b8463c', '#c9443c'], stack: ['#e9b949', '#ffffff'], tent: ['#e9b949', '#d9503f'], scaffold: ['#fff4e0', '#d9503f'], fishhut: ['#dfe9e4', '#2f938b'], cottage: ['#fbf3e4', '#d9533f'], church: ['#fbf3e4', '#c9443c'], town: ['#f0c7a4', '#3f7d7c'], hall: ['#f4dfc2', '#d9533f'], heap: ['#6d5a72', '#ffffff'],
};

/** The trees make way. */
function fell({ props }: Picture, shapes: Ready['shapes'], x0: number, x1: number, z0: number, z1: number): void { for (const p of shapes.woods) for (let i = 0; i < p.n * 4; i += 4) if (p.aP[i] > x0 && p.aP[i] < x1 && p.aP[i + 2] > z0 && p.aP[i + 2] < z1) p.aR[i + 3] = -1; props.touch(true); }
/** A building site at three moments. The scaffold is one square of poles, so a long building gets two or three side by side. */
function build(pic: Picture, shapes: Ready['shapes'], m: string, X: number, Y: number, paint: Paint): void {
  const { props, paints, U } = pic, TH = 0.02, [w, d, ox, oz] = GAME_PLAN[m], n = Math.max(1, Math.round(w / d)), s = Math.max(w / n, d) + 0.1, wide = n * s, p = shapes.models[m].position, high = p.reduce((a, v, i) => (i % 3 === 1 ? Math.max(a, v) : a), 0), [W0, R0] = COLOURS[m] ?? ['#fbf3e4', '#d9533f'], herd = (k: string, L: { w: string; r: string }[], how = paints.brick) => props.tools.herd(k, copies(L), how), same = (k: number, w = '#ffffff', r = '#ffffff') => Array.from({ length: k }, () => ({ w, r }));
  const house = herd(m, same(3, W0, R0), paint), poles = herd('scaffold', same(9)), pegs = herd('pegs', same(3)), stack = herd('stack', ['#e9b949', '#c65f48', '#d9cfc0', '#e9b949', '#c65f48', '#e9b949'].map((c) => ({ w: c, r: c }))), tent = herd('tent', same(2, '#e9b949')), folk = herd('folk', ['#d9533f', '#2f8f88', '#e9b949', '#3d4f86', '#d9533f', '#2f8f88'].map((c) => ({ w: c, r: '#2c2540' })), paints.body), was = props.also, y = ground(X, Y); fell(pic, shapes, wx(X) - wide * 1.5 - 5, wx(X) + wide * 1.5 + 5, wz(Y) - 5, wz(Y) + 8);
  props.also = (t, dt, cx, cz) => {
    was?.(t, dt, cx, cz); const up = y * U.uVy.value, z = wz(Y), at = (k: number) => wx(X) + (k - 1) * (wide + 2);
    [0, 0.4, 0.85].forEach((grow, k) => { const x = at(k), row = (h: typeof poles, i0: number, sy: number) => { for (let j = 0; j < n; j++) h.put(i0 + j, x + (j - (n - 1) / 2) * s, up, z, TH, s, sy); }; if (grow) { house.put(k, x - ox, up, z - oz, TH, 1, grow); row(poles, k * 3, (high * grow + 0.25) / s); } else row(pegs, 0, 1 / s); });
    [[0, -0.5, 1.5], [0, 0.3, 1.6], [0, 1.0, 1.45], [1, -0.7, 1.5], [1, 0.4, 1.55], [2, 0.2, 1.5]].forEach(([k, a, b], i) => stack.put(i, at(k) + a, up, z + d / 2 + b - 0.7, 0.1 * i, 1)); [[0, 1.1], [1, 1.2]].forEach(([k, a], i) => tent.put(i, at(k) + wide / 2 + a, up, z + 0.2, -0.3, 1)); [[0, -1.2, 0.9], [0, 0.6, 0.2], [1, 0.0, 1.2], [1, 1.1, 1.0], [2, -0.6, 1.1], [2, 0.9, 0.9]].forEach(([k, a, b], i) => folk.put(i, at(k) + a, up, z + d / 2 + b - 0.4, i, 1.08)); for (const h of [house, poles, pegs, stack, tent, folk]) h.done();
  };
}

export function show(pic: Picture, ready: Ready, q: URLSearchParams): void {
  const { props, paints } = pic, num = (k: string, d: number) => { const n = parseFloat(q.get(k) ?? ''); return Number.isFinite(n) ? n : d; }, { shapes } = ready, [X, Y] = (q.get('at') ?? '380,186').split(',').map(Number), wide = num('wide', 34), turned = num('turned', 0.02), high = num('high', 1), size = num('size', 1), smoke = num('smoke', 1);
  const list = q.get('only')?.split(',').filter((m) => GAME_MODELS[m] ?? shapes.models[m]), GAP = num('gap', 0.75), ROOM = num('room', 1.9), wheel: Paint = paints.twin(paints.mill, { uAxle: { value: AXLE } });
  for (const [m, make] of Object.entries({ ...GAME_MODELS, ...WAGONS })) shapes.models[m] = make().geo();
  const site = q.get('site'); if (site && GAME_MODELS[site]) { build(pic, shapes, site, X, Y, WHEELS.has(site) ? wheel : paints.brick); return; }
  // one row after another, each as deep as its deepest model, all of them round the middle
  interface Spot { m: string; x: number; z: number; th: number }
  const plan = (m: string) => GAME_PLAN[m] ?? PLAN[m] ?? [0.6, 0.6, 0, 0], rows: string[][] = [];
  if (list) { let far = 1e9; for (const m of list) { const w = plan(m)[0] + GAP; if (far + w > wide) { rows.push([]); far = 0; } rows[rows.length - 1].push(m); far += w; } } else for (const r of ROWS) rows.push(r.split(' ').filter((m) => GAME_MODELS[m] ?? shapes.models[m]));
  const deep = rows.map((r) => Math.max(...r.map((m) => plan(m)[1])) + ROOM), spots: Spot[] = []; let z = -deep.reduce((a, b) => a + b, 0) / 2;
  rows.forEach((r, i) => { let x = -r.reduce((s, m) => s + plan(m)[0] + GAP, 0) / 2; for (const m of r) { const [w, , ox, oz] = plan(m); spots.push({ m, x: x + (w + GAP) / 2 - ox, z: z + deep[i] / 2 - oz, th: turned }); x += w + GAP; } z += deep[i]; });
  // somebody stands beside each, to show how big it is
  const folk = spots.map(({ m, x, z }) => { const [w, d, ox, oz] = plan(m); return { x: x + ox + w / 2 + GAP * 0.35, z: z + oz + d / 2 - 0.08 }; });
  fell(pic, shapes, wx(X) - wide / 2 - 4, wx(X) + wide / 2 + 4, wz(Y) + spots.reduce((a, s) => Math.min(a, s.z), 0) - 4.5, wz(Y) + spots.reduce((a, s) => Math.max(a, s.z), 0) + 6);

  const all = [...new Set(spots.map((s) => s.m))].map((m) => { const own = spots.filter((s) => s.m === m), [w, r] = COLOURS[m] ?? ['#fbf3e4', '#d9533f']; return { m, own, herd: props.tools.herd(m, copies(own.map(() => ({ w, r }))), WHEELS.has(m) ? wheel : paints.brick) }; });
  const people = props.tools.herd('folk', copies(folk.map((_, i) => ({ w: ['#d9533f', '#2f8f88', '#e9b949', '#3d4f86'][i % 4], r: '#2c2540' }))), paints.body), was = props.also, y = ground(X, Y);
  props.also = (t, d, cx, cz) => {
    was?.(t, d, cx, cz); const up = y * pic.U.uVy.value, big = paints.own.uHouse.value.x;
    for (const { m, own, herd } of all) {
      own.forEach((s, i) => herd.put(i, wx(X) + s.x, up, wz(Y) + s.z, s.th, size, high)); herd.done();
      if (smoke) for (const [j, c] of (CHIMNEYS[m] ?? []).entries()) for (const s of own) for (let k = 0; k < 7; k++) { const g = (t * 0.075 + k / 7 + j * 0.37 + s.x * 0.21) % 1, a = c.small === 2 ? 0.45 : 1, v = c.small === 2 ? 0.3 : c.small ? 0.6 : 1, C = Math.cos(s.th), S = Math.sin(s.th); props.tools.puff(wx(X) + s.x + (c.x * C + c.z * S + g * 2.7 * a + Math.sin(g * 7 + j) * 0.16) * big, up + (c.y + 0.1 + g * 2.6 * a) * big, wz(Y) + s.z + (c.z * C - c.x * S - g * 0.9 * a) * big, v * big * (0.17 + g * 0.6) * (1 - ss(0.62, 1, g))); }
    }
    folk.forEach((f, i) => people.put(i, wx(X) + f.x, up, wz(Y) + f.z, 0.4, 1.08)); people.done();
  };
  console.log('models', Object.keys(GAME_MODELS).map((m) => `${m} ${shapes.models[m].position.length / 9}`).join(', '));
}
