// The labyrinth: a lake, a maze of stone, and a day that builds it, turns it, solves it and lets it go.
import * as THREE from 'three';
import { type Ear, Player } from './audio/engine';
import { Camera } from './camera';
import { Day } from './day';
import { Pipeline, TIERS } from './gfx/pipeline';
import { Pace, type TierName, probe } from './gfx/tier';
import { clamp } from './layout';
import { Ui } from './ui';
import { World } from './world';

const q = new URLSearchParams(location.search), dev = q.has('hold'), local = location.hostname === 'localhost';
const KEEP = 'labyrinth-quality';
const breath = () => new Promise<void>((r) => { const t = setTimeout(r, 90); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); }); // let the page draw itself

async function start() {
  let film: Camera, world: World, pipe: Pipeline, player: Player, winding: number | null = null, wound = 0, held = false, run = false;
  const cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.12, 900), ear: Ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, reach: 40 };
  const ui = new Ui({
    sound: (on) => { player?.set(on); awake(); }, film: () => film?.film(),
    wind: (t) => { if (!world) return; held = t !== null; if (t === null) return; if (winding === null) wound = world.t; winding = t; }, // let go early, and it still winds on to where it was put
    drag: (x, y, dt) => film?.drag(x, y, dt), hold: (on) => film?.hold(on), zoom: (f) => film?.zoom(f), pan: (x, y) => film?.pan(x, y),
    tap: (x, y) => touch(x, y),
  });
  await breath();

  // ---- what can this device do?
  const p = probe(); if (!p.ok) { ui.stop('This page needs WebGL 2 to draw its picture, and it is missing or switched off in this browser. A current version of Chrome, Edge, Firefox or Safari will show it.', false); return; }
  let kept: { tier?: TierName; scale?: number; gpu?: string } = {}; try { kept = JSON.parse(localStorage.getItem(KEEP) ?? '{}'); } catch { /* start fresh */ }
  const name = (q.get('q') as TierName) ?? (kept.gpu === p.gpu && kept.tier) ?? p.tier, tier = TIERS[name || p.tier] ?? TIERS.medium, pace = new Pace(!q.has('q') && kept.gpu === p.gpu ? clamp((kept.scale ?? 1) * 1.05, 0.5, 1) : 1, p.phone ? 0.45 : 0.5);
  const keep = (t: TierName, scale: number) => { try { localStorage.setItem(KEEP, JSON.stringify({ tier: t, scale, gpu: p.gpu })); } catch { /* private window */ } };
  await breath();

  // ---- build it. Everyone gets the same maze on the same day.
  const canvas = document.getElementById('view') as HTMLCanvasElement, seed = q.has('seed') ? +q.get('seed')! : Math.floor(Date.now() / 864e5);
  world = new World(tier.lite, seed, +(q.get('day') ?? 0)); await breath();
  pipe = new Pipeline(canvas, world, tier); const day = new Day(); day.set(world.cycle); ui.ready(1); await breath();
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); run = false; player?.set(false);
    if (document.hidden) document.addEventListener('visibilitychange', () => location.reload(), { once: true }); // phones take the picture away from pages in the background: begin again on return
    else ui.stop('The graphics card was reset and the picture was lost. Reload the page to start again.', true);
  });
  const size = () => { pipe.resize(innerWidth, innerHeight, devicePixelRatio, pace.scale); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  size(); let later = 0; addEventListener('resize', () => { clearTimeout(later); later = window.setTimeout(size, 140); });
  await pipe.warm((k) => ui.ready(1 + Math.floor(k * 2.99)));
  film = new Camera(world, ui.calm); film.onMode = (m) => ui.free(m === 'free'); player = new Player(tier.lite, p.phone);

  // ---- each frame
  let auto = !dev, last = 0, mix = 0, fall = 1.15, skip = false;
  const place = (a: number[], l: number[], fov: number) => { cam.position.set(a[0], a[1], a[2]); cam.fov = fov; cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); cam.lookAt(l[0], l[1], l[2]); };
  place([34, 21, 30], [0, 0, 0], 38);
  /** Keep the last picture and dissolve out of it, over this many seconds. */
  const dissolve = (s: number) => { if (pipe.post.freeze()) { mix = 1; fall = s; } };
  const frame = (dt: number, jump = false) => {
    let cut = jump; mix = Math.max(0, mix - dt / fall);
    if (winding !== null) { wound += clamp((winding - wound) * (1 - Math.exp(-dt * 9)), -75 * dt, 75 * dt); world.wind(wound, dt); if (!held && Math.abs(winding - wound) < 0.25) { winding = null; pipe.field.forget(); pipe.sky.jump(); pipe.motes.clear(); film.reset(); } } else world.update(dt);
    if (auto) {
      film.aside = winding !== null; film.update(dt, cam.aspect); if (film.cut) { cut = true; if (!jump) dissolve(film.aside ? 0.5 : 1.15); }
      const o = film.pose; place([o.px, o.py, o.pz], [o.lx, o.ly, o.lz], o.fov); pipe.post.lens.open = o.open; pipe.post.lens.focus = o.focus;
      const fx = o.lx - o.px, fz = o.lz - o.pz, l = Math.hypot(fx, fz) || 1; ear.x = o.px; ear.y = o.py; ear.z = o.pz; ear.rx = -fz / l; ear.rz = fx / l; ear.reach = Math.hypot(fx, fz, o.ly - o.py);
    }
    pipe.post.u.uMix.value = mix * mix * (3 - 2 * mix); pipe.render({ cam, cut, jump, dt }, day);
    player.update(world, ear, day.look, dt); ui.day(world.cycle, winding ?? world.t);
  };
  /** Where a finger lands: the first stone along the line of sight, or the water. */
  const touch = (x: number, y: number) => {
    const d = new THREE.Vector3(x, y, 0.5).unproject(cam).sub(cam.position).normalize(), c = cam.position; if (d.y > -0.004) return; let hx = 0, hz = 0, stone = false;
    for (let h = Math.min(c.y, 3.2); h >= 0; h -= 0.08) { const k = (h - c.y) / d.y; hx = c.x + d.x * k; hz = c.z + d.z * k; const b = Math.hypot(hx, hz) < 30 ? world.blockAt(hx, hz) : -1; if (b >= 0 && world.top[b] >= h) { stone = true; break; } }
    if (Math.hypot(hx, hz) > 60) return; world.touch(hx, hz, stone ? 0.34 : 0.22); if (!stone) pipe.field.splash(hx, hz, 0.9, -0.16); player.touch(ear, hx, hz, stone);
  };
  // Phones and slower machines on 120 Hz screens draw every other refresh: steadier, and cooler to hold.
  const half = tier.lite || p.phone, loop = (now: number) => {
    requestAnimationFrame(loop); if (!run) { last = now; return; } const ms = now - last; if (half && ms < 9.6 && !skip) { skip = true; return; } skip = false; last = now;
    if (!q.has('q') && pace.tick(ms)) { dissolve(0.45); size(); keep(tier.name as TierName, pace.scale); if (pace.scale <= pace.min && pace.median > 30 && tier.name !== 'low') keep(({ ultra: 'high', high: 'medium', medium: 'low' } as const)[tier.name as 'ultra'], 0.8); }
    frame(Math.min(0.05, ms / 1000));
  };
  // A phone should not go dark in the middle of the night.
  let lock: WakeLockSentinel | undefined; const awake = () => { const want = !document.hidden && (player.on || !!document.fullscreenElement); if (want && !lock) navigator.wakeLock?.request('screen').then((l) => { lock = l; l.addEventListener('release', () => { lock = undefined; }); }).catch(() => undefined); else if (!want && lock) void lock.release(); };
  document.addEventListener('visibilitychange', awake); document.addEventListener('fullscreenchange', awake);

  if (dev || local) Object.assign(window, { __lab: {
    world, pipe, day, cam, place, THREE, film, pace, player, probe: p, tier, ear, auto: (v: boolean) => { auto = v; if (v) film.reset(); }, run: (v: boolean) => { run = v; last = performance.now(); },
    /** Jump to time t, let the picture settle for n frames, and stop. */
    at(t: number, n = 40, dt = 1 / 60) { run = false; world.seek(t - n * dt); pipe.field.forget(); pipe.sky.jump(); pipe.motes.clear(); pipe.cutNext = true; for (let i = 0; i < n; i++) frame(dt, i === 0); return world.cycle.ph; },
    step(n = 1, dt = 1 / 60) { run = false; for (let i = 0; i < n; i++) frame(dt); },
  } });
  if (dev) { document.getElementById('wait')?.remove(); return; }

  // ---- and begin: a few frames unseen, so the light has settled when the picture opens
  if (q.has('t')) world.seek(+q.get('t')!); const t0 = world.t; ui.ready(3); for (let i = 0; i < 14; i++) { frame(1 / 60, i === 0); if (i % 3 === 2) await breath(); }
  world.seek(t0); film.reset(); film.update(0, cam.aspect); run = true; last = performance.now(); requestAnimationFrame(loop); await ui.open(); ui.begin(); setTimeout(() => player.prepare(), 2500);
}
void start().catch((e) => { console.error(e); const n = document.getElementById('note')!; n.querySelector('p')!.textContent = 'Something went wrong while building the maze.'; n.querySelector('button')!.onclick = () => location.reload(); n.hidden = false; });
