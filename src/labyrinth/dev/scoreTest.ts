// Headless check of the score: node test over many seeds (npm run lab:score -- [seeds] [first seed]).
//  - the little sun never touches a standing stone
//  - every ring's gate really is open on the east line when the rings have locked
//  - blocks never have overlapping moves; everything is down at the end
declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(code: number): never; exitCode?: number };
import { GROUPS, RINGS, TAU, angDiff, buildBlocks, corrR, mod, ringN, ringR, COURSES, CORR_N, PITCH } from '../layout';
import { type OrbState, buildCycle, groupN, orbAt, raiseAt, rotAt, topOf } from '../score';

const seeds = Number(process.argv[2] ?? 40), first = Number(process.argv[3] ?? 1);
const B = buildBlocks(false);
let bad = 0, worst = 9;
const lens: number[] = [], runs: number[] = [], paths: number[] = [];
const used: Record<string, number> = {};
const t00 = performance.now();
for (let s = first; s < first + seeds; s++) {
  let rot = new Array<number>(GROUPS).fill(0);
  for (let idx = 0; idx < 2; idx++) {
    const c = buildCycle(B, s, idx, rot);
    const fail = (m: string) => { bad++; if (bad < 20) console.log(`seed ${s}/${idx}: ${m}`); };
    lens.push(c.length); runs.push(c.ph.runEnd - c.ph.run); paths.push(c.night.length);
    c.names.forEach((n) => { used[n] = (used[n] ?? 0) + 1; });
    c.keys.forEach((l, b) => { for (let i = 1; i < l.length; i++) if (l[i].t < l[i - 1].t + l[i - 1].d - 1e-6) fail(`block ${b} moves overlap`); if (l.length && l[l.length - 1].to !== 0) fail(`block ${b} left up`); });
    c.turns.forEach((l, g) => { for (let i = 1; i < l.length; i++) if (l[i].t < l[i - 1].t + l[i - 1].d - 1e-6) fail(`group ${g} turns overlap`); });
    const topAt = (x: number, z: number, t: number) => {
      const r = Math.hypot(x, z), th = Math.atan2(z, x);
      for (let i = 0; i < RINGS; i++) if (Math.abs(r - ringR(i)) < 0.45) {
        const n = ringN(i), k = mod(Math.round((th / TAU) * n - rotAt(c, i, t, rot)), n), b = B.ringStart[i] + k;
        return topOf(B, b, raiseAt(c, b, t));
      }
      for (let q = 0; q < COURSES; q++) if (Math.abs(r - corrR(q)) < PITCH / 2 - 0.45) {
        const n = CORR_N[q], k = mod(Math.round((th / TAU) * n - rotAt(c, RINGS + q, t, rot)), n), b = B.corrStart[q] + k;
        return topOf(B, b, raiseAt(c, b, t));
      }
      return -0.22;
    };
    const o = {} as OrbState;
    for (let t = c.ph.run - 2; t < c.ph.release + 2.2; t += 0.04) {
      orbAt(c, t + Number(process.env.SHIFT ?? 0), o);
      if (Math.hypot(o.x, o.z) > 34) continue;
      for (const [dx, dz] of [[0, 0], [0.36, 0], [-0.36, 0], [0, 0.36], [0, -0.36]]) {
        const top = topAt(o.x + dx, o.z + dz, t);
        worst = Math.min(worst, 0.5 - top);
        if (top > 0.5) { fail(`orb in stone at t=${t.toFixed(2)} (${o.x.toFixed(1)}, ${o.z.toFixed(1)}) top ${top.toFixed(2)} run ${c.ph.run.toFixed(1)}..${c.ph.runEnd.toFixed(1)}`); t = 1e9; break; }
      }
    }
    for (let r = 1; r < 31; r += 0.15) if (topAt(r, 0, c.ph.alignEnd + 0.9) > -0.1) { fail(`line blocked at r=${r.toFixed(1)}`); break; }
    for (let i = 0; i < c.locks.length; i++) if (i && c.locks[i] < c.locks[i - 1]) fail(`lock ${i} out of order`);
    void angDiff; void groupN;
    rot = c.endRot;
  }
}
const st = (l: number[]) => `min ${Math.min(...l).toFixed(1)} avg ${(l.reduce((a, b) => a + b, 0) / l.length).toFixed(1)} max ${Math.max(...l).toFixed(1)}`;
console.log(`${lens.length} days in ${(performance.now() - t00).toFixed(0)} ms, problems: ${bad}, clearance ${worst.toFixed(2)}`);
console.log('day length', st(lens)); console.log('walk', st(runs)); console.log('route m', st(paths));
console.log(used);
