// Groundwork to play: one village in the year 1800, and everything still to build. This file gets the land, keeps
// the clocks, and hands the rest out: stage.ts puts on the land what the rules in world.ts say is there.
import { Picture, pixelsOf } from '../gfx/render';
import type { Time } from '../gfx/light';
import { HOME, type Land, LANDS } from '../lands';
import { Names } from '../names';
import { Watch } from '../pace';
import { clamp, setField, ss } from '../paper';
import type { Ready } from '../prepare';
import { LOST } from '../types';
import { laid, stop, up, waiting } from '../ui';
import { View } from '../view';
import type { More } from './early';
import { Finder } from './find';
import { Guide } from './guide';
import { Alone } from './hands';
import { forget, load, type Look, newcomer, save, wish, wished } from './keep';
import { Moves } from './moves';
import { bring } from './net';
import { Panels } from './panels';
import { Say } from './say';
import { Sound } from './sound';
import { Stage } from './stage';
import { setWater } from './terrain';
import { Mind } from './think';
import { Traffic } from './traffic';
import { World } from './world';

const Q = new URLSearchParams(location.search), $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T, num = (k: string, d: number) => { const n = parseFloat(Q.get(k) ?? ''); return Number.isFinite(n) ? n : d; };
const local = location.hostname === 'localhost', shot = local && Q.has('shot'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches, on = document.body.classList;
/** Lets the page breathe between two long pieces of work. */
const breath = () => new Promise<void>((r) => { const t = setTimeout(r, 90); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); });
/** The land of 1800, got ready by a helper thread, or by the page itself where there is none. */
const fetchLand = (land: string, board: string, tell: (done: number) => void) => new Promise<Ready>((yes, no) => {
  const here = () => { void Promise.all([import('../prepare'), import('./early'), bring(board)]).then(([m, e, b]) => m.prepare(land, tell, e.early(b))).then(yes, no); }; let w: Worker;
  try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { here(); return; }
  w.onerror = () => { w.terminate(); here(); }; w.onmessage = (e: MessageEvent<{ done?: number; ready?: Ready; failed?: string }>) => { const m = e.data; if (m.done !== undefined) { tell(m.done); return; } w.terminate(); if (m.ready) yes(m.ready); else no(new Error(m.failed)); }; w.postMessage({ land, board });
});

let lost = false;
async function start(): Promise<void> {
  if (shot) on.add('shot'); if (local && Q.has('clean')) on.add('clean');
  const many = on.contains('shared') ? await (await import('./shared')).open(Q, local) : null, n = many ? many.board.land : num('land', 10), land: Land = LANDS.find((l) => l.n === n) ?? LANDS.find((l) => l.n === 10)!; waiting(land);
  let why = '', back = -1e9; const canvas = $<HTMLCanvasElement>('#view'); canvas.addEventListener('webglcontextcreationerror', (e) => { why = (e as WebGLContextEvent).statusMessage; }); document.addEventListener('visibilitychange', () => { if (!document.hidden) back = performance.now(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; if (document.hidden) document.addEventListener('visibilitychange', () => location.reload(), { once: true }); else if (performance.now() - back < 3000) location.reload(); else stop('The graphics card was reset and the picture was lost. Reload the page to go on where you were.'); });
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: shot });
  if (!gl && /block|lost|reset/i.test(why)) { stop('The graphics card was reset, and this browser holds 3D pages back for a while. Wait a few minutes, then reload the page.'); return; }
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { stop('This page needs WebGL 2 to draw the land, and it is missing or switched off in this browser. A current version of Chrome, Edge, Firefox or Safari will show it.', false); return; }
  const chip = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(chip ? chip.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  const t0 = performance.now(), laps: Record<string, number> = {}, lap = (k: string) => { laps[k] = Math.round(performance.now() - t0); }, done = [0, 0], part = (i: number) => (k: number) => { done[i] = k; laid(done[0] * 0.45 + done[1] * 0.45); };
  const url = (s: string) => new URL('/groundwork/' + s, location.href).href, coming = fetchLand(url(`lands/${land.n}.bin`), url(`boards/${land.n}.json`), part(0)).then((r) => { lap('land'); return r; }); coming.catch(() => {}); await breath(); if (lost) return;
  const watch = new Watch(gl, gpu, touch, pixelsOf(innerWidth, innerHeight, devicePixelRatio), local && (Q.has('q') || shot) ? num('q', 2) : null, local ? num('fine', 1) : 1), pic = new Picture(canvas, gl, watch.level, local ? (Q.get('off')?.split(',') ?? []) : []);
  const [ready] = await Promise.all([coming, pic.warm(part(1)).then(() => lap('shaders'))]), towns = ready.life.towns, more = ready.more as More; if (lost) return; many?.take(more); const { board } = more;
  let building = true, far = true, close!: () => void; const near = new Promise<void>((r) => { close = () => { if (far) lap('near'); far = false; r(); }; });
  const full = (async () => { if (local && Q.has('easy')) return; const f = pic.finish(); void f.near.then(close); await f.all; lap('full'); })().then(() => { building = false; close(); }); setField(ready.field); setWater(more.water); await breath(); if (lost) return;

  // the land the player left, or a new one. Tests on this PC always begin a new one, unless they ask for the kept one
  const trial = local && Q.has('new'); // a land to try something on: it is not kept, so it never takes the place of one that is being played
  const own = many || (local && (shot || Q.has('auto') || trial) && !Q.has('kept')) ? null : load(land.n, board.places.length, board.sites.length), kept: Look | null = many ? many.kept : own, home = many ? many.world.s.home : HOME[land.n] ?? 0, world: World = many ? many.world : new World(board, own?.s, home), mind = new Mind(world), h = towns[board.places[home].town];
  if (many) { ready.life.balloons = []; while (!many.link.run()) await breath(); world.news.length = 0; } pic.fill(ready); // over the shared land a balloon is always somebody
  const say = new Say(world, board.places.map((p, i) => (many ? many.world.s.names[i] : own?.names[i]) || (land.towns[p.town] ?? ''))), names = new Names($('#tags'), towns, land.towns), stage = new Stage(pic, ready, world), finder = new Finder(world, more, stage.ways), moves = new Moves(world, stage.places, stage.ways, finder), traffic = new Traffic(pic, more, world, stage); pic.props.also = (t, d) => { traffic.draw(t, d); many?.draw(t, d); }; stage.named = (n, t) => names.add(t, say.name(n)); stage.ranked = (n, t) => names.rank(t, world.s.size[n]); stage.sync(0);
  const view = new View(land.home ?? {}, land.tall ?? {}, innerWidth, innerHeight, calm || shot); let dense = 0;
  const size = () => { dense = devicePixelRatio; view.size(innerWidth, innerHeight); pic.size(innerWidth, innerHeight, dense, watch.scale); stage.size(innerHeight * dense); names.measure(); }; watch.begin(); size(); let later = 0; addEventListener('resize', () => { clearTimeout(later); later = window.setTimeout(size, 140); });
  const gate = { x: h.cx - 7.2, y: h.cy + 4, k: 0.84, tilt: 0.42, turn: -0.75 }; view.jump(kept?.at ?? gate); if (kept) pic.light.time = kept.time as Time; if (local) view.jump({ x: num('x', view.at.x), y: num('y', view.at.y), k: num('zoom', view.at.k), tilt: num('tilt', view.at.tilt), turn: num('turn', view.at.turn) });
  if (local && Q.has('time')) pic.light.time = Q.get('time') as Time; if (shot) await full; await near;
  view.listen(canvas); pic.light.step(1); let clock = local ? num('clock', 40) : 40, last = performance.now(), frames = 0, spent = 0, changing = false; const open = 1.4;
  // on this PC the land can play by itself: ?auto=1, and hours=80 lets that much time pass before one sees it
  const auto = local && !many && Q.has('auto'), pace = local ? num('pace', 1) : 1; let next = 0; const log: string[] = [], alone = () => { if (world.s.hour < next) return; next = world.s.hour + 0.8; for (const w of mind.wants()) if (w.offers.some((o) => { const ok = moves.act(o.act); log.push(`${world.s.hour.toFixed(1)} ${ok ? '' : 'NOT '}${JSON.stringify(o.act).slice(0, 150)} for ${w.id}`); return ok; })) return; };
  const play = (hours: number) => { const until = world.s.hour + hours; while (world.s.hour < until) { world.step(0.1); alone(); if (Math.round(world.s.hour * 10) % 5 === 0) stage.sync(60); } stage.sync(60); stage.settle(); }; if (auto && num('hours', 0)) play(num('hours', 0));
  // what the player touches, and what is kept of it
  let gone = false; const seen = new Set(kept?.seen ?? []), sound = new Sound(wish('sound', 'on') === 'on'), keep = () => { const look = { at: { ...view.at }, time: pic.light.time, seen: [...seen] }; if (many) many.keep(look); else if (!gone && !auto && !shot && !trial) save(land.n, { s: world.s, names: say.names, ...look }); };
  const crowd = many?.begin({ pic, view, stage, say, names, more, sound, calm: calm || shot });
  const panels = new Panels({ world, mind, moves, finder, stage, more, hands: crowd ?? new Alone(world), crowd, view, say, land, pic, traffic, sound, canvas, seen, calm, touch, again: () => { if (many) return; gone = true; if (trial) { location.reload(); return; } forget(land.n); location.href = `?land=${land.n}`; }, tour: () => guide.begin(), hush: () => { sound.on = !sound.on; wished('sound', sound.on ? 'on' : 'off'); }, setTime: (t) => { pic.light.time = t; document.body.dataset.time = t; } });
  if (crowd) { crowd.panels = panels; crowd.ready = true; crowd.greet(kept?.hour); }
  // whoever is here for the first time is met by the surveyor, and whoever left in the middle goes on there. ?tour=1 asks for it, ?tour=0 goes without
  const guide = new Guide({ panels, world, view, say, land, sound, touch, calm: calm || shot, start: gate, crowd, note: (id) => { if (id === 'want') seen.add('move'); if (!auto && !shot && !trial) wished(many ? 'tour-world' : 'tour', id); } }), ask = Q.get('tour'), tour = ask === '1' ? 'hello' : ask === '0' ? 'done' : ask ?? (auto || shot ? 'done' : wish(many ? 'tour-world' : 'tour', many || newcomer(LANDS.map((l) => l.n)) ? 'hello' : 'done')); if (tour !== 'done') guide.begin(tour, true);
  setInterval(keep, 10000); addEventListener('pagehide', keep); document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
  const step = (dt: number) => {
    if (!calm) clock += dt; if (pic.light.step(calm ? 1 : 1 - Math.exp(-dt * 3.2))) pic.touch(); if (auto) alone(); if (many) many.step(); else world.step((dt * pace * (guide.holds ? 0 : panels.speed)) / 12); stage.sync(dt); view.step(dt); pic.draw(view, clock, 0, open, stage.now); panels.tick(dt); guide.tick(dt); names.draw(view, ss(1, 1.3, open), panels.boxes);
  };
  const loop = (at: number) => {
    if (lost) return; requestAnimationFrame(loop); if (!watch.due(at)) return; const ms = at - last; last = at;
    const want = building || changing ? null : watch.tick(ms); if (want === 'size' || (!want && devicePixelRatio !== dense)) size(); else if (want === 'level') { changing = true; void pic.setLevel(watch.level).then(() => { size(); changing = false; }); }
    step(clamp(ms / 1000, 0, 0.1)); frames++; spent += ms / 1000; if (local && spent > 1) { Object.assign(window, { __fps: frames / spent }); frames = 0; spent = 0; }
    if (local) Object.assign(window, { __ready: pic.frames, __info: { tris: Math.round(pic.R.info.render.triangles / 1000) + 'k', calls: pic.R.info.render.calls, level: pic.level, scale: +watch.scale.toFixed(2), easy: pic.easy } });
  };
  if (local) Object.assign(window, { __study: { pic, watch, ready, world, mind, stage, moves, traffic, panels, guide, say, keep, play, log, laps, many, crowd, q: () => pic.q, props: pic.props, land: pic.land, scene: pic.scene, post: () => pic.post, view: view.at, View: view, spot: (x: number, y: number) => view.spot(x, y), eye: () => view.eye } });
  if ((import.meta as ImportMeta & { env: { DEV: boolean } }).env.DEV && Q.has('models')) (await import('../dev/showModels')).show(pic, ready, Q);
  step(0); names.measure(); void document.fonts?.ready.then(() => names.measure()); laid(1); await breath(); if (lost) return; last = performance.now(); requestAnimationFrame(loop); up();
}
void start().catch((e: unknown) => { if (lost) return; console.error(e); stop(!navigator.onLine ? 'The land could not be fetched, because this device is offline. Try again once it has a connection.' : String(e).includes(LOST) ? 'The land did not arrive. Check the connection, then reload the page.' : 'Something went wrong while setting up the land.'); });
