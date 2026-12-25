// Headless check of a whole round as it is played (npm run tan:film).
//  - the camera never enters a ball, the bowl, the floor or the wall, and never jerks; also when a visitor pulls it about
//  - balls are where they should be: no broken numbers, all drawn once, nothing below the bowl
//  - one round ends the way the next one begins: one ball that fills the bowl
declare const process: { exitCode?: number };
import { Film } from '../film';
import { ACT, plan } from '../plan';
import { HOVER, Stage, lid, whereabouts } from '../stage';

let bad = 0; const fail = (m: string) => { if (++bad < 20) console.log('FAIL ' + m); }, t0 = performance.now(), fine = { flat: 160, deep: 28, skin: 52, near: 8 }, FLOOR = -2.05, WALL = 7;
const p = plan(0, fine, true), s = new Stage(p, fine), dt = 1 / 30, at: { t: number; y: number; near: number }[] = [];
let least = 9, most = 0;
for (let t = 0; t < ACT.end; t += dt) {
  s.set(t, dt); let top = -9; const seen = new Set<number>(); for (let q = 0; q < s.pos.length; q += 4) { const r = s.pos[q + 3]; if (!(r >= 0) || Number.isNaN(s.pos[q] + s.pos[q + 1] + s.pos[q + 2])) { fail(`a broken ball at ${t.toFixed(2)}`); break; } if (r > 0) { if (p.land[q >> 2] <= t || p.land[q >> 2] > 1e8) top = Math.max(top, Math.hypot(s.pos[q], s.pos[q + 1] - s.y, s.pos[q + 2]) + r); if (s.pos[q + 1] - r < -1.001) fail(`ball ${q >> 2} under the bowl at ${t.toFixed(2)}`); } }
  if (top > 1.2) fail(`a resting ball reaches ${top.toFixed(2)} at ${t.toFixed(2)}`); if (Math.round(t * 30) % 45 === 0) { s.sort(0, 1, 5); for (let i = 0; i < s.count; i++) seen.add(s.list[i]); let n = 0; for (let q = 3; q < s.pos.length; q += 4) if (s.pos[q] > 0) n++; if (seen.size !== n || s.count !== n) fail(`${n} balls, ${seen.size} drawn at ${t.toFixed(2)}`); }
  at.push({ t, y: s.y, near: Math.max(0, top) });
}
let was = -1; for (let t = 0; t < ACT.end; t += 0.01) { const w = whereabouts(t), k = w.leg * 100 + w.d; if (k < was - 1e-9) fail(`the way goes back at ${t}`); was = k; }
s.set(ACT.end, dt); const L = p.last * 4; if (Math.abs(s.pos[L + 3] - 1) > 0.004 || Math.abs(s.y) > 0.01) fail(`the last ball is ${s.pos[L + 3]} large, ${s.y} up`); if (lid(0) < 1) fail('the lid is not shut at the start');
for (const aspect of [0.46, 0.75, 1, 1.78, 2.4]) for (const how of ['alone', 'pulled']) {
  const f = new Film(); f.aside = how === 'alone' ? 1 : 0; let x = 0, y = 0, z = 0, first = true, seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const o of at) {
    f.aside = Math.max(0, f.aside - (o.t > 6 ? dt / 2.6 : 0)); if (how === 'pulled' && rnd() < 0.03) { f.drag((rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.9, dt); f.zoomBy(0.6 + rnd() * 0.9); }
    f.update(o.t, dt, aspect); const c = f.pose, d = Math.hypot(c.px, c.py - o.y, c.pz), bowl = Math.hypot(c.px, c.py, c.pz), v = first ? 0 : Math.hypot(c.px - x, c.py - y, c.pz - z) / dt; if (![c.px, c.py, c.pz, c.lx, c.ly, c.lz, c.fov].every(Number.isFinite)) { fail('a broken camera'); break; }
    if (d < o.near + 0.12) fail(`${how}, ${aspect}: in the balls at ${o.t.toFixed(1)}`); if (bowl < 1.2 && c.py < 0.05) fail(`${how}, ${aspect}: in the bowl at ${o.t.toFixed(1)}`); if (c.py < FLOOR + 0.1) fail(`${how}, ${aspect}: in the floor at ${o.t.toFixed(1)}`); if (Math.hypot(c.px, c.pz) > WALL - 0.3) fail(`${how}, ${aspect}: in the wall at ${o.t.toFixed(1)}: ${Math.hypot(c.px, c.pz).toFixed(2)}`);
    if (how === 'alone') { most = Math.max(most, v); if (v > 2.2) fail(`${aspect}: ${v.toFixed(1)} a second at ${o.t.toFixed(1)}`); } least = Math.min(least, d - o.near); x = c.px; y = c.py; z = c.pz; first = false;
  }
}
console.log(`closest to the balls ${least.toFixed(2)}, fastest ${most.toFixed(2)} a second, globe floats at ${HOVER}`); console.log(bad ? `${bad} problems` : 'all good', `(${((performance.now() - t0) / 1000).toFixed(1)} s)`); if (bad) process.exitCode = 1;
