// Headless check of the packing and the plan of a round (npm run tan:pack).
//  - every ball at the start has a size of one over a whole number
//  - wherever the view goes, balls stay in the bowl, never overlap, and touching ones are never of the same kind
//  - every golden step brings the pattern back to itself; what is worked out first is the start of the whole
//  - balls land in order, and nothing lands before what it lies on
declare const process: { exitCode?: number };
import { ACT, type Fine, type Place, type Plan, motion, plan } from '../plan';
import { START, round, see, touching } from '../pack';

const FINE: Record<string, Fine> = { ultra: { flat: 420, deep: 45, skin: 100, near: 24 }, high: { flat: 320, deep: 42, skin: 88, near: 24 }, low: { flat: 160, deep: 28, skin: 52, near: 8 } };
let bad = 0; const fail = (m: string) => { if (++bad < 20) console.log('FAIL ' + m); }, t0 = performance.now();

const start = see(START(), 160); for (const b of start) if (Math.abs(b.bend - Math.round(b.bend)) > 1e-9) fail(`a bend of ${b.bend}`);
console.log(`start: ${start.length} balls, bends ${[...new Set(start.map((b) => Math.round(b.bend)))].sort((a, b) => a - b).slice(0, 9).join(' ')} ...`);

/** Every ball there is at a place on the way, as x, y, z, radius. */
function at(p: Plan, to: Place, most: number) { const M = p.homes.map((h) => motion(p.legs, h, to)), out: number[] = [], who: number[] = []; for (let i = 0; i < p.n; i++) { const m = M[p.home[i]], q = i * 4, w = [0, 1, 2, 3].map((r) => m[r] * p.w[q] + m[r + 4] * p.w[q + 1] + m[r + 8] * p.w[q + 2] + m[r + 12] * p.w[q + 3]), e = w[3] + p.s[i]; if (e <= 0 || e > most) continue; out.push(...round(w, p.s[i])); who.push(i); } return { b: Float64Array.from(out), who }; }
for (const [name, fine] of Object.entries(FINE)) {
  const p = plan(0, fine, true), first = plan(0, fine, false); if (p.n >= 65535) fail(`${name}: ${p.n} balls, more than can be numbered`);
  for (let i = 0; i < first.n; i++) if (first.kind[i] !== p.kind[i] || first.seed[i] !== p.seed[i] || (first.land[i] >= 0 && first.land[i] < 1e8 && first.land[i] !== p.land[i])) { fail(`${name}: ball ${i} is not the same in the quick plan`); break; }
  let pairs = 0, same = 0, deepest = 0, out = 0; const places: Place[] = [[0, 0], [0, 3.37], [0, 9], [1, 0], [1, 1.5], [1, 3.8], [1, 5], [2, 1.2], [2, 3.4]].map(([leg, d]) => ({ leg, d }));
  for (const w of name === 'low' ? places : [places[0], places[4]]) {
    const { b, who } = at(p, w, fine.deep); for (let q = 0; q < b.length; q += 4) out = Math.max(out, Math.hypot(b[q], b[q + 1], b[q + 2]) + b[q + 3] - 1);
    touching(b, who.length, (i, j) => { pairs++; if (p.kind[who[i]] === p.kind[who[j]]) same++; deepest = Math.max(deepest, b[i * 4 + 3] + b[j * 4 + 3] - Math.hypot(b[i * 4] - b[j * 4], b[i * 4 + 1] - b[j * 4 + 1], b[i * 4 + 2] - b[j * 4 + 2])); }, 1e-7);
  }
  if (same) fail(`${name}: ${same} touching pairs of one kind`); if (deepest > 1e-6) fail(`${name}: balls overlap by ${deepest}`); if (out > 1e-6) fail(`${name}: a ball sticks out of the bowl by ${out}`);
  const sizes = (d: number) => { const { b, who } = at(p, { leg: 0, d }, 100); return who.map((k, i) => (p.part[k] ? 0 : b[i * 4 + 3])).filter((r) => r > 0).sort((x, y) => y - x); }, a = sizes(0); for (let d = 1; d <= 9; d++) { const c = sizes(d); if (c.length !== a.length || c.some((r, i) => Math.abs(r - a[i]) > 1e-7)) fail(`${name}: after step ${d} the pattern is another one`); }
  let last = ACT.fill - 1e-6; for (const i of p.order) { if (p.land[i] < last) fail(`${name}: order`); last = p.land[i]; } if (last > ACT.whole + 1e-6) fail(`${name}: still landing at ${last}`);
  const { b, who } = at(p, places[0], 400); for (let i = 0; i < who.length; i++) if (p.part[who[i]] === 1 && b[i * 4 + 3] > 1 / 19.99) for (let j = 0; j < who.length; j++) if (i !== j && p.part[who[j]] < 2 && b[j * 4 + 3] > 1 / 19.99 && b[i * 4 + 1] < b[j * 4 + 1] && Math.hypot(b[i * 4] - b[j * 4], b[i * 4 + 2] - b[j * 4 + 2]) < b[i * 4 + 3] + b[j * 4 + 3] - 1e-9 && p.land[who[i]] > p.land[who[j]] + 1e-6) fail(`${name}: ${who[j]} lands before ${who[i]}, which lies under it`);
  console.log(`${name}: ${p.n} balls, ${p.order.length} land, ${pairs} touching pairs, deepest overlap ${deepest.toExponential(1)}`);
}
console.log(bad ? `${bad} problems` : 'all good', `(${((performance.now() - t0) / 1000).toFixed(1)} s)`); if (bad) process.exitCode = 1;
