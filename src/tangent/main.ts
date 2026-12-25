// Tangent: a bowl, and the biggest ball that fits, again and again.
import * as THREE from 'three';
import { Pace, type TierName, probe } from '../labyrinth/gfx/tier';
import { type Moment, Player } from './audio/engine';
import { Film } from './film';
import { LOOKS } from './gfx/looks';
import { Renderer, TIERS } from './gfx/render';
import { ACT, type Plan, plan } from './plan';
import { Stage } from './stage';
import { Ui } from './ui';

const q = new URLSearchParams(location.search), dev = q.has('hold'), local = location.hostname === 'localhost', KEEP = 'tangent-quality';
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const breath = () => new Promise<void>((r) => { const t = setTimeout(r, 90); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); }); // let the page draw itself

async function start() {
  let film: Film, stage: Stage, pipe: Renderer, player: Player | undefined, held = false, wind: number | null = null, run = false;
  const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.12, 900);
  const ui = new Ui({
    sound: (on) => { player?.set(on); awake(); },
    wind: (t) => { if (!stage) return; held = t !== null; if (t !== null) wind = t; }, // let go early, and it still winds on to where it was put
    drag: (x, y, dt) => film?.drag(x, y, dt), hold: (on) => film?.hold(on), zoom: (f) => film?.zoomBy(f), tap: (x, y) => touch(x, y),
  });
  await breath();

  // ---- what can this device do?
  const p = probe(); if (!p.ok) { ui.stop('This page needs WebGL 2 to draw its picture, and it is missing or switched off in this browser. A current version of Chrome, Edge, Firefox or Safari will show it.', false); return; }
  let kept: { tier?: TierName; scale?: number; gpu?: string } = {}; try { kept = JSON.parse(localStorage.getItem(KEEP) ?? '{}'); } catch { /* start fresh */ }
  const name = ((q.get('q') as TierName | null) || (q.has('lite') && 'low')) || (kept.gpu === p.gpu && kept.tier) || p.tier, tier = TIERS[name || p.tier] ?? TIERS.medium, fine = tier.fine, pace = new Pace(!q.has('q') && kept.gpu === p.gpu ? clamp((kept.scale ?? 1) * 1.05, 0.5, 1) : 1, p.phone ? 0.45 : 0.5);
  const keep = (t: TierName, scale: number) => { try { localStorage.setItem(KEEP, JSON.stringify({ tier: t, scale, gpu: p.gpu })); } catch { /* private window */ } };

  // ---- the rounds are worked out by a helper: first the beginning, which is quick, then the rest
  const waiting = new Map<string, (p: Plan) => void>(); let helper: Worker | undefined;
  try { helper = new Worker(new URL('./ahead.ts', import.meta.url), { type: 'module' }); helper.onmessage = (e: MessageEvent<Plan & { whole?: boolean }>) => { const w = e.data, k = `${w.index}${w.last >= 0}`; waiting.get(k)?.(w); waiting.delete(k); }; } catch { helper = undefined; }
  const ask = (index: number, whole: boolean) => new Promise<Plan>((r) => { if (!helper) { setTimeout(() => r(plan(index, fine, whole)), 0); return; } waiting.set(`${index}${whole}`, r); helper.onerror = () => { helper = undefined; for (const [k, f] of waiting) f(plan(parseInt(k, 10), fine, k.endsWith('true'))); waiting.clear(); }; helper.postMessage({ index, fine, whole }); });
  let index = +(q.get('round') ?? 0); const first = ask(index, false), rest = ask(index, true); await breath();

  // ---- build it
  const canvas = document.getElementById('view') as HTMLCanvasElement; pipe = new Renderer(canvas, tier); const lookOf = (k: number) => LOOKS[(q.has('look') ? +q.get('look')! : k) % LOOKS.length]; pipe.dress(lookOf(index)); ui.ready(1);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); run = false;
    if (document.hidden) document.addEventListener('visibilitychange', () => location.reload(), { once: true }); // phones take the picture away from pages in the background: begin again on return
    else ui.stop('The graphics card was reset and the picture was lost. Reload the page to start again.', true);
  });
  const size = () => { pipe.resize(innerWidth, innerHeight, devicePixelRatio, pace.scale); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  size(); let later = 0; addEventListener('resize', () => { clearTimeout(later); later = window.setTimeout(size, 140); });
  if (local && q.has('src')) { Object.assign(window, { __src: pipe.sources() }); if (q.get('src') === 'only') return; }
  try { await pipe.warm((k) => ui.ready(1 + Math.floor(k * 3.99))); } catch (e) { if (pipe.gl.isContextLost()) return; if (tier.name === 'low') throw e; console.warn(e); location.replace('?lite'); return; } // too much for this device: once more, with the lightest version
  let whole: Plan | null = null, next: Plan | null = null, asked = false; stage = new Stage(await first, fine); pipe.load(stage.plan); film = new Film(ui.calm); film.dir = index % 2 ? -1 : 1; ui.room(pipe.look);
  void rest.then((r) => { whole = r; }); player = new Player(p.phone || tier.name === 'low', p.phone);

  // ---- each frame
  let t = 0, focus = 4, auto = true, mix = 0, fall = 1, last = 0, fresh = true; const ray = new THREE.Vector3();
  const place = (a: number[], l: number[], fov: number) => { cam.position.set(a[0], a[1], a[2]); cam.fov = fov; cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); cam.lookAt(l[0], l[1], l[2]); pipe.post.lens.focus = Math.hypot(a[0] - l[0], a[1] - l[1], a[2] - l[2]) - 0.5; };
  /** Keep the last picture and dissolve out of it, over this many seconds. */
  const dissolve = (s: number) => { if (pipe.post.freeze()) { mix = 1; fall = s; } };
  /** The next round: new colours, and what was the last ball is now the lid of the bowl. */
  const turnOver = () => { dissolve(2.2); index++; whole = next; stage = new Stage(next!, fine); pipe.load(stage.plan); pipe.dress(lookOf(index)); film.dir = -film.dir; next = null; asked = false; t = 0; fresh = true; ui.room(pipe.look); };
  /** What there is to hear, and from where. */
  const heard = (dt: number): Moment => { const e = cam.matrixWorld.elements; return { stage, balls: pipe.look.balls, key: pipe.look.key, t, dt, ear: { x: cam.position.x, y: cam.position.y, z: cam.position.z, rx: e[0], rz: e[2] } }; };
  const aim = (dt: number, jump: boolean) => {
    film.aside = clamp(film.aside + (ui.named ? 1 : -dt / 2.6), 0, 1); film.update(t, dt, cam.aspect); const o = film.pose; place([o.px, o.py, o.pz], [o.lx, o.ly, o.lz], o.fov); pipe.sun(o.sunEl, o.sunAz, o.dusk);
    ray.set(0, 0, -1).applyQuaternion(cam.quaternion); const hit = stage.pick(o.px, o.py, o.pz, ray.x, ray.y, ray.z, true), f = Math.min(hit.d, o.dist - (stage.top > 0.3 ? 0.92 : 0)); focus = jump ? f : focus + (f - focus) * (1 - Math.exp(-dt * 2.6)); pipe.post.lens.focus = focus;
  };
  const frame = (dt: number, jump = false) => {
    mix = Math.max(0, mix - dt / fall); if (whole && stage.plan !== whole) { stage.grow(whole); pipe.load(whole); }
    if (wind !== null) { t += clamp((wind - t) * (1 - Math.exp(-dt * 9)), -70 * dt, 70 * dt); if (!held && Math.abs(wind - t) < 0.02) wind = null; } else t += dt;
    if (!whole) t = Math.min(t, ACT.dome - 1.1); if (t > 50 && whole && !asked) { asked = true; void ask(index + 1, true).then((r) => { next = r; }); }
    if (t >= ACT.end) { if (next && wind === null) turnOver(); else t = ACT.end; }
    const cut = jump || fresh; stage.set(t, dt); if (fresh) stage.was.set(stage.pos); fresh = false; if (auto) aim(dt, cut);
    pipe.post.u.uMix.value = mix * mix * (3 - 2 * mix); pipe.render({ cam, stage, cut, jump: cut }); ui.tell(t, stage.count); player?.update(heard(dt));
  };
  /** Where a finger lands. */
  const touch = (x: number, y: number) => { ray.set(x, y, 0.5).unproject(cam).sub(cam.position).normalize(); const c = cam.position, h = stage.pick(c.x, c.y, c.z, ray.x, ray.y, ray.z); if (h.i >= 0) player?.touch(heard(0), h.i, stage.poke(h.i)); };
  // Phones and slower machines on 120 Hz screens draw every other refresh: steadier, and cooler to hold. How fast the screen is shows in the gaps between calls.
  const half = p.phone || tier.name === 'low' || tier.name === 'medium', gaps = new Float32Array(40); let calls = 0, every = 1, turn = 0, before = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop); gaps[calls++ % 40] = now - before; before = now; if (!run) { last = now; return; }
    if (half) { if (calls % 40 === 0) every = clamp(Math.floor(17.4 / Float32Array.from(gaps).sort()[10]), 1, 4); if (++turn < every) return; turn = 0; } const ms = now - last; last = now;
    if (!q.has('q') && pace.tick(ms)) { if (mix === 0) dissolve(0.45); size(); keep(tier.name as TierName, pace.scale); if (pace.scale <= pace.min && pace.median > 30 && tier.name !== 'low') keep(({ ultra: 'high', high: 'medium', medium: 'low' } as const)[tier.name as 'ultra'], 0.8); }
    frame(Math.min(0.05, ms / 1000));
  };
  // A phone should not go dark while someone watches.
  let lock: WakeLockSentinel | undefined; const awake = () => { const want = !document.hidden && (ui.loud || !!document.fullscreenElement); if (want && !lock) navigator.wakeLock?.request('screen').then((l) => { lock = l; l.addEventListener('release', () => { lock = undefined; }); }).catch(() => undefined); else if (!want && lock) void lock.release(); };
  document.addEventListener('visibilitychange', awake); document.addEventListener('fullscreenchange', awake);

  if (dev || local) Object.assign(window, { __lab: {
    THREE, pipe, cam, place, film, pace, probe: p, tier, looks: LOOKS, get stage() { return stage; }, get t() { return t; }, get ready() { return !!whole; }, auto: (v: boolean) => { auto = v; }, run: (v: boolean) => { run = v; last = performance.now(); }, touch, heard, player, turnOver: async () => { next ??= await ask(index + 1, true); turnOver(); },
    /** Jump to time a, let the picture settle for n frames, and stop. */
    at(a: number, n = 40, dt = 1 / 60) { run = false; wind = null; t = Math.max(0, a - n * dt); for (let i = 0; i < n; i++) frame(dt, i === 0); },
    step(n = 1, dt = 1 / 60) { run = false; for (let i = 0; i < n; i++) frame(dt); },
  } });
  if (dev) { document.getElementById('wait')?.remove(); ui.named = false; film.aside = 0; await rest; return; }

  // ---- and begin: a few frames unseen, so the light has settled when the picture opens
  if (q.has('t')) { t = +q.get('t')!; if (t > ACT.dome - 1.2) { whole = await rest; } } const t0 = t; ui.ready(5); for (let i = 0; i < 12; i++) { frame(1 / 60, i === 0); if (i % 3 === 2) await breath(); }
  t = t0; run = true; last = performance.now(); requestAnimationFrame(loop); await ui.open(); ui.begin(); setTimeout(() => player?.prepare(), 2500);
}
void start().catch((e) => { console.error(e); const n = document.getElementById('note')!; n.querySelector('p')!.textContent = 'Something went wrong while setting up the bowl.'; n.querySelector('button')!.onclick = () => location.reload(); n.hidden = false; });
