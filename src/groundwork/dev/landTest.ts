// Does the same number always give the same land? npm run gw:land
// Makes a few lands on a small grid and one at full size, compares them with the fingerprints written down here, and
// looks whether each land makes sense. After a change that is meant to move the land: npm run gw:land -- --print
// The maker uses Math.sin, Math.exp and the like, whose last digits are allowed to differ between versions of Node and
// between browsers. That is why lands are only made here, ahead of time, and why the files in public/groundwork/lands
// are what counts. Should a new Node give other fingerprints with the code unchanged, keep the files.
import { wholeLand, type Land } from '../land/maker';
import { survey, type Survey } from '../land/survey';
import { each, node, print } from './node';

const SMALL: [number, number][] = [[128, 60], [256, 14]];
const KNOWN: Record<string, string> = {
  'small 1': 'a25695773fd3631c', 'small 2': 'c77b9b2a44713b5f', 'small 10': '147b3126752c0ee1', 'small 36': 'e0d501992c09e6f4', 'small 40': 'b68c001af38eb5ad', 'small 77': '2a30cb7710646f25',
  'full 10': 'ec8a5885528569fc',
};
const args = node.argv.slice(2), show = args.includes('--print'), one = args.indexOf('--one');

const mark = (L: Land, S: Survey): string => {
  const words = new TextEncoder(), all = [L.h, L.sea, L.T, L.rain, L.flow, L.lake, L.B, S.hM, S.dep, words.encode(JSON.stringify([L.res, L.towns, S.rivers, S.mines, S.chains]))].map(print).join(); return print(words.encode(all));
};
/** What has to be true of any land. */
function sense(L: Land, S: Survey, full: boolean): string[] {
  const { W, H } = L, bad: string[] = [], at = (x: number, y: number) => y * W + x, need = (ok: boolean, what: string) => { if (!ok) bad.push(what); };
  const step = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1, inside = (x: number, y: number) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < W && y < H;
  for (const [k, a] of Object.entries({ height: L.h, warmth: L.T, rain: L.rain, flow: L.flow })) need(a.every(Number.isFinite), `${k} has numbers that are none`);
  let dry = 0, odd = 0; for (let i = 0; i < L.B.length; i++) { if (!L.sea[i]) dry++; if ((L.B[i] === 0) !== !!L.sea[i] || L.B[i] > 18 || (S.hM[i] < 0) !== !!L.sea[i]) odd++; } need(odd === 0, `${odd} cells where sea, climate and height do not agree`);
  need(dry > 0.2 * W * H && dry < 0.6 * W * H, `${Math.round((100 * dry) / W / H)}% of the map is land`);
  for (let i = 0; i < W; i++) if (!L.sea[at(i, 0)] || !L.sea[at(i, H - 1)]) { bad.push('land runs over the edge of the map'); break; }
  need(L.towns.length === (full ? 14 : L.towns.length) && L.towns.length > 5, `${L.towns.length} towns`); need(L.towns.every((t) => inside(t.x, t.y) && !L.sea[at(t.x, t.y)] && !L.lake[at(t.x, t.y)]), 'a town stands in water');
  need(new Set(L.res.map((r) => r.k)).size >= (full ? 8 : 5), 'few kinds of minerals'); need(L.res.every((r) => inside(r.x, r.y) && (!L.sea[at(r.x, r.y)] || r.k === 'fish' || r.k === 'oil') && (r.k !== 'fish' || !!L.sea[at(r.x, r.y)])), 'a mineral lies where it cannot');
  need(S.rivers.length > 0, 'no rivers'); need(S.rivers.every((r) => r.every((p, i) => !i || (step(r[i - 1], p) && p[2] >= r[i - 1][2]))), 'a river jumps or loses water'); need(S.rivers.every((r) => r.slice(0, -1).every((p) => !L.sea[at(p[0], p[1])])), 'a river runs on through the sea');
  const met = new Set(S.rivers.flatMap((r) => r.slice(0, -1).map((p) => at(p[0], p[1])))); need(S.rivers.every((r) => { const e = r[r.length - 1], i = at(e[0], e[1]); return !!L.sea[i] || met.has(i) || L.rec[i] === i; }), 'a river ends nowhere');
  const ends = new Set(S.chains.flatMap((c) => [c[0], c[c.length - 1]].map((q) => at(q[0], q[1])))); need(S.chains.every((c) => c.length > 1 && c.every((p, i) => !i || step(c[i - 1], p))), 'a railway jumps'); need(S.mines.every((m) => ends.has(at(m.x, m.y))), 'a mine without a railway');
  return bad;
}
function look(name: string, seed: number, full: boolean): boolean {
  const t0 = performance.now(), L = full ? wholeLand(seed) : wholeLand(seed, SMALL), S = survey(L), got = mark(L, S), bad = sense(L, S, full); if (show) { console.log(`  '${name}': '${got}',`); return !bad.length; }
  const same = got === KNOWN[name]; console.log(`${same && !bad.length ? 'ok  ' : 'FAIL'} ${name}  ${((performance.now() - t0) / 1000).toFixed(1)} s${same ? '' : `  the land has changed: ${got} instead of ${KNOWN[name] ?? 'nothing written down'}`}${bad.map((b) => '\n       ' + b).join('')}`); return same && !bad.length;
}
if (one >= 0) {
  const what = args[one + 1]; let good = true;
  if (what === 'full') good = look('full 10', 10, true);
  else if (what === 'twice') { // nothing a land leaves behind may change the next one
    const make = (n: number) => { const L = wholeLand(n, SMALL); return mark(L, survey(L)); }, a = make(3), b = make(4), c = make(3); good = a === c && a !== b; if (!show) console.log(`${good ? 'ok  ' : 'FAIL'} the same land again after another one`);
  } else for (const n of what.split(',').map(Number)) good = look(`small ${n}`, n, false) && good;
  node.exitCode = good ? 0 : 1;
} else node.exitCode = (await each([['full'], ['1,2,10'], ['36,40,77'], ['twice']].map((w) => ['--one', ...w, ...(show ? ['--print'] : [])]))) ? 0 : 1;
