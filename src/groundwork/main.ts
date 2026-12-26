// Groundwork, the draft: fly over a land in cut paper, as it was in 1800 and as it could be by 1890.
import type { Time } from './gfx/light';
import { Picture, pixelsOf } from './gfx/render';
import { type Land, LANDS } from './lands';
import { Names } from './names';
import { Watch } from './pace';
import { clamp, setField, ss } from './paper';
import type { Ready } from './prepare';
import { LOST } from './types';
import { laid, stop, Ui, up } from './ui';
import { type Place, View } from './view';

const Q = new URLSearchParams(location.search), $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T, num = (k: string, d: number) => { const n = parseFloat(Q.get(k) ?? ''); return Number.isFinite(n) ? n : d; };
const local = location.hostname === 'localhost', shot = local && Q.has('shot'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches, on = document.body.classList;
const breath = () => new Promise<void>((r) => { const t = setTimeout(r, 90); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); }); // lets the page draw itself

/** Has a helper thread get the land ready, or does it here where that is not possible. */
const fetchLand = (url: string, tell: (done: number) => void) => new Promise<Ready>((yes, no) => {
  const here = () => { void import('./prepare').then((m) => m.prepare(url, tell)).then(yes, no); }; let w: Worker;
  try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { here(); return; }
  w.onerror = () => { w.terminate(); here(); }; w.onmessage = (e: MessageEvent<{ done?: number; ready?: Ready; failed?: string }>) => { const m = e.data; if (m.done !== undefined) { tell(m.done); return; } w.terminate(); if (m.ready) yes(m.ready); else no(new Error(m.failed)); }; w.postMessage(url);
});

/** The graphics chip has thrown the picture away: nothing goes on. */
let lost = false;
async function start(): Promise<void> {
  if (shot) on.add('shot'); if (local && Q.has('clean')) on.add('clean');
  const n = num('land', LANDS[0].n), land: Land = LANDS.find((l) => l.n === n) ?? (local && Q.has('land') ? { n, name: `Land ${n}`, towns: Array.from({ length: 14 }, (_, i) => `Town ${i}`), sights: [] } : LANDS[0]);
  const ui = new Ui(land);

  let why = '', back = -1e9; const canvas = $<HTMLCanvasElement>('#view'); canvas.addEventListener('webglcontextcreationerror', (e) => { why = (e as WebGLContextEvent).statusMessage; }); document.addEventListener('visibilitychange', () => { if (!document.hidden) back = performance.now(); });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); lost = true; if (document.hidden) document.addEventListener('visibilitychange', () => location.reload(), { once: true }); else if (performance.now() - back < 3000) location.reload(); // phones take the picture away from pages in the background: begin again on return
    else stop('The graphics card was reset and the picture was lost. Reload the page to start again.');
  });
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: shot });
  if (!gl && /block|lost|reset/i.test(why)) { stop('The graphics card was reset, and this browser holds 3D pages back for a while. Wait a few minutes, then reload the page.'); return; }
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { stop('This page needs WebGL 2 to draw the land, and it is missing or switched off in this browser. A current version of Chrome, Edge, Firefox or Safari will show it.', false); return; }
  const chip = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(chip ? chip.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');

  // the land is fetched and unpacked while the shaders are being built; the land's full shader takes longest and comes in later
  const t0 = performance.now(), laps: Record<string, number> = {}, lap = (k: string) => { laps[k] = Math.round(performance.now() - t0); }, done = [0, 0], part = (i: number) => (k: number) => { done[i] = k; laid(done[0] * 0.45 + done[1] * 0.45); };
  const coming = fetchLand(new URL(`/groundwork/lands/${land.n}.bin`, location.href).href, part(0)).then((r) => { lap('land'); return r; }); await breath(); if (lost) return;
  const watch = new Watch(gl, gpu, touch, pixelsOf(innerWidth, innerHeight, devicePixelRatio), local && (Q.has('q') || shot) ? num('q', 2) : null, local ? num('fine', 1) : 1), pic = new Picture(canvas, gl, watch.level, local ? (Q.get('off')?.split(',') ?? []) : []); lap('made');
  const [ready] = await Promise.all([coming, pic.warm(part(1)).then(() => lap('shaders'))]), towns = ready.life.towns; if (lost) return;
  let building = true, far = true, close!: () => void; const near = new Promise<void>((r) => { close = () => { if (far) lap('near'); far = false; r(); }; }); // far: the simple shader still draws the land, and it leaves out what is only seen close by
  const full = (async () => { if (local && Q.has('easy')) return; const f = pic.finish(); void f.near.then(close); await f.all; lap('full'); })().then(() => { building = false; close(); }); setField(ready.field); await breath(); if (lost) return; pic.fill(ready); lap('built');

  // ---- the view
  const view = new View(land.home ?? {}, land.tall ?? {}, innerWidth, innerHeight, calm || shot), names = new Names($('#tags'), towns, land.towns), places: { label: string; late?: boolean; at: () => Partial<Place> }[] = [{ label: 'Whole land', at: () => view.home }, ...land.sights.map((s) => { const t = s.town === undefined ? undefined : towns[s.town], put = (p: Partial<Place>) => (t ? { ...p, x: t.cx + (p.x ?? 0), y: t.cy + (p.y ?? 0) } : p), wide = put(s.at), tall = s.tall && put({ ...s.at, ...s.tall }); return { label: s.label, late: s.late, at: () => view.framed(wide, tall) }; })];
  /** Pixels to one unit of the page: another once the window goes to a screen of another density. */
  let dense = 0;
  const size = () => { dense = devicePixelRatio; const here = places.find((p) => view.isAt(p.at())); view.size(innerWidth, innerHeight); if (here) view.jump(here.at()); /* whoever looks at a place goes on doing so */ pic.size(innerWidth, innerHeight, dense, watch.scale); names.measure(); }; watch.begin(); size(); let later = 0; addEventListener('resize', () => { clearTimeout(later); later = window.setTimeout(size, 140); });

  // ---- what the address asks for: x and y, zoom, tilt and turn, or go with the name of a sight
  const asked = Q.has('x') || Q.has('zoom'), sight = places.find((p) => p.label.toLowerCase().startsWith(Q.get('go')?.toLowerCase() || '-')); if (local && Q.has('near')) view.near = num('near', view.near);
  if (asked) view.jump({ x: num('x', view.home.x), y: num('y', view.home.y), k: num('zoom', 0), tilt: num('tilt', 0), turn: num('turn', 0) }); if (sight) view.jump(sight.at()); if (Q.has('time')) pic.light.time = (['day', 'dusk', 'night'].find((t) => t === Q.get('time')) ?? 'day') as Time;
  let year: 0 | 1 = num('year', 1890) >= 1845 ? 1 : 0, grow: number = year, open = 1.4;
  // the opening: the land is laid sheet by sheet. The first time, the view then comes down to the harbour, a century goes by there, and evening falls.
  // Whoever comes from another land, or asks for a year or an hour, only sees the land being laid.
  let intro = local && Q.has('intro') ? num('intro', 0) : shot || calm || asked || sight ? null : -0.3, down: number | null = null, taken = false, dusk = !Q.has('time');
  const film = !Q.has('year') && !Q.has('time') && !document.referrer.startsWith(location.origin + location.pathname), low = film && places.find((p) => p.label === 'Harbour');
  if (intro !== null) { open = 0; if (low) grow = 0; view.jump({ x: 500, y: 400, k: 0.12, tilt: 0.26, turn: view.home.turn - 0.5 }); view.go(view.home, 5.4); on.add('opening'); }

  if (shot) await full; else if (view.at.k > 0.35 && far) { const to = { ...view.at }; view.jump(view.home); void near.then(() => { if (!taken) view.go(sight ? sight.at() : to); }); } if (lost) return;

  // ---- the bar
  ui.open({ places: places.map((p) => ({ label: p.label, at: p.at, go: () => { taken = true; view.go(p.at()); if (p.late && !year) { year = 1; ui.tell(year, pic.light.time); } } })), year: year ? 1 : 0, time: pic.light.time, touch, calm, setTime: (t) => { dusk = false; pic.light.time = t; }, setYear: (y) => { year = y; if (intro !== null) { intro = null; open = 1.4; } } });
  view.used = () => { taken = true; ui.used(); }; view.listen(canvas);

  // ---- every frame
  pic.light.step(1); let clock = local ? num('clock', 40) : 40, last = performance.now(), frames = 0, spent = 0, changing = false;
  const step = (dt: number) => {
    if (!calm) clock += dt; if (pic.light.step(calm ? 1 : 1 - Math.exp(-dt * (intro === null ? 3.2 : 1.1)))) pic.touch();
    if (intro !== null) {
      if (!(local && Q.has('hold'))) intro += Math.min(dt, 0.05); open = clamp(intro < 0.6 ? intro / 2 : 0.3 + (intro - 0.6) / 4, 0, 1.4); // the sea goes down quickly, the land sheet by sheet
      if (open >= 1.4 && !low) intro = null;
      else if (open >= 1.4 && low) {
        if (down === null) { if (taken || (view.still && !far) || intro > 24) { down = intro; if (!taken && !far) view.go(low.at(), 4.6); else down -= 3; } } // waits for the detail, but not for ever
        else { const s = intro - down; grow = year * clamp((s - 3.2) / 6.4, 0, 1); if (s > 8.9 && dusk && !taken) { dusk = false; pic.light.time = 'dusk'; ui.tell(year, 'dusk'); } if (s > 11.5) intro = null; }
      }
    } else { open = 1.4; if (grow !== year) grow = calm ? year : clamp(grow + Math.sign(year - grow) * dt * 0.24, Math.min(grow, year), Math.max(grow, year)); }
    view.step(dt); pic.draw(view, clock, grow, open); names.draw(view, ss(1, 1.3, open)); ui.draw(view, grow, open, intro !== null && !taken);
  };
  const loop = (now: number) => {
    if (lost) return; requestAnimationFrame(loop); if (!watch.due(now)) return; const ms = now - last; last = now;
    const want = building || changing ? null : watch.tick(ms); if (want === 'size' || (!want && devicePixelRatio !== dense)) size(); else if (want === 'level') { changing = true; void pic.setLevel(watch.level).then(() => { size(); changing = false; }); }
    step(clamp(ms / 1000, 0, 0.1)); frames++; spent += ms / 1000;
    if (local && spent > 1) { Object.assign(window, { __fps: frames / spent }); frames = 0; spent = 0; }
    if (local) Object.assign(window, { __ready: pic.frames, __info: { tris: Math.round(pic.R.info.render.triangles / 1000) + 'k', calls: pic.R.info.render.calls, level: pic.level, scale: +watch.scale.toFixed(2), easy: pic.easy } });
  };
  if (local) { Object.assign(window, { __study: { pic, watch, ready, q: () => pic.q, props: pic.props, land: pic.land, scene: pic.scene, post: () => pic.post, view: view.at, View: view, spot: (x: number, y: number) => view.spot(x, y), eye: () => view.eye, state: () => ({ time: pic.light.time, year, grow, open, level: pic.level, fly: view.flying, intro }) } }); console.log('land', land.n, JSON.stringify(laps), JSON.stringify(ready.laps), '| gpu', gpu, 'speed', watch.speed.toFixed(1), 'level', watch.level); }
  step(0); names.measure(); void document.fonts?.ready.then(() => names.measure()); laid(1); await breath(); if (lost) return; last = performance.now(); requestAnimationFrame(loop); up();
}
void start().catch((e: unknown) => { if (lost) return; console.error(e); stop(!navigator.onLine ? 'The land could not be fetched, because this device is offline. Try again once it has a connection.' : String(e).includes(LOST) ? 'The land did not arrive. Check the connection, then reload the page.' : 'Something went wrong while setting up the land.'); });
