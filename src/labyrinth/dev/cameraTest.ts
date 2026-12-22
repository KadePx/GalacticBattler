// Checks the film without a screen: every shot of many days, looking for a camera inside a stone, under the
// lake, or moving too fast. npm run lab:camera -- [seeds] [first seed]
import { clearTake, planDay, pose0, stoneAt, takePose } from '../camera';
import { World } from '../world';
declare const process: { argv: string[]; exitCode?: number };

const seeds = +(process.argv[2] ?? 12), from = +(process.argv[3] ?? 1);
const worst: Record<string, { gap: number; speed: number; turn: number; n: number; where: string }> = {}; let bad = 0; const notes: string[] = [];
for (let s = from; s < from + seeds; s++) {
  const W = new World(false, s);
  for (let d = 0; d < 3; d++) {
    const c = W.cycle;
    for (const aspect of [1.78, 0.46]) {
      const takes = planDay(c); let t = 0;
      for (const q of takes) {
        if (Math.abs(q.t0 - t) > 1e-6) { bad++; notes.push(`gap before ${q.name} seed ${s} day ${d}`); } t = q.t1;
        if (q.clear) clearTake(q, W, c, W.startRot, aspect);
        const o = pose0(), l = pose0(), w = (worst[q.name.replace(/^(counter|dial|swell|teeth|twist|tower)/, 'day')] ??= { gap: 99, speed: 0, turn: 0, n: 0, where: '' }); w.n++;
        const dt = 0.1;
        for (let k = q.t0, i = 0; k < q.t1; k += dt, i++) {
          takePose(q, k, aspect, o);
          const top = stoneAt(W, c, W.startRot, k, o.px, o.pz, 0.2), gap = o.py - Math.max(top, 0);
          if (gap < w.gap) { w.gap = gap; w.where = `seed ${s} day ${d} t ${k.toFixed(1)} aspect ${aspect}`; }
          if (i) { const v = Math.hypot(o.px - l.px, o.py - l.py, o.pz - l.pz) / dt; w.speed = Math.max(w.speed, v); const a = [o.lx - o.px, o.ly - o.py, o.lz - o.pz], b = [l.lx - l.px, l.ly - l.py, l.lz - l.pz], m = Math.hypot(...a) * Math.hypot(...b); w.turn = Math.max(w.turn, (Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / m)) * 57.3) / dt); }
          Object.assign(l, o);
          if (!Number.isFinite(o.px + o.py + o.pz + o.lx + o.fov)) { bad++; notes.push(`NaN ${q.name}`); break; }
        }
      }
      if (t < c.length) { bad++; notes.push(`film ends early seed ${s} day ${d}`); }
    }
    W.seek(c.length - 0.01); W.update(0.02);
  }
}
for (const [k, w] of Object.entries(worst).sort((a, b) => a[1].gap - b[1].gap)) { if (w.gap < 0.2) bad++; console.log(k.padEnd(14), 'closest', w.gap.toFixed(2), 'm  fastest', w.speed.toFixed(1), 'm/s  turning', w.turn.toFixed(0), 'deg/s ', w.n, w.gap < 0.2 ? '  <-- ' + w.where : ''); }
console.log(notes.slice(0, 8).join('\n')); console.log(bad ? `${bad} problems` : 'all clear'); process.exitCode = bad ? 1 : 0;
