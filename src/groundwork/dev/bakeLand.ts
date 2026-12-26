// Makes lands and writes each as one file for the page: npm run gw:bake -- 10 12 22
// npm run gw:map makes every shipped land again, compares it with its file and writes nothing.
// Both list whatever stands where it should not, and end as failed if there is any. One process per land, side by side.
import { pack, unpack } from '../file';
import { wholeLand } from '../land/maker';
import { survey } from '../land/survey';
import { plan } from '../plan/index';
import { each, fs, node, zlib } from './node';
import { rules } from './rules';

const DIR = 'public/groundwork/lands', args = node.argv.slice(2), check = args.includes('--check'), one = args.indexOf('--one');
function bake(seed: number): boolean {
  const t0 = performance.now(), { plan: p, missed } = plan(survey(wholeLand(seed))), raw = pack(p), path = `${DIR}/${seed}.bin`, out: string[] = []; let good = true;
  if (check) { const old = zlib.inflateSync(fs.readFileSync(path)); good = old.length === raw.length && old.every((b, i) => b === raw[i]); out.push(good ? 'its file is up to date' : 'ITS FILE IS NOT WHAT THIS CODE MAKES: npm run gw:bake -- ' + seed); }
  const { facts, faults } = rules(unpack(raw)), z = zlib.deflateSync(raw, { level: 9 }); if (!check) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path, z); }
  out.push(facts, `no road found: ${missed.join('; ') || 'none'}`); for (const [k, l] of Object.entries(faults)) if (l.length) good = false, out.push(`${String(l.length).padStart(4)}  ${k}: ${l.slice(0, 5).join(' | ')}`);
  console.log(`\nland ${seed}, ${((performance.now() - t0) / 1000).toFixed(1)} s, ${Math.round(z.length / 1024)} KB\n  ${out.join('\n  ')}`); return good;
}
if (one >= 0) node.exitCode = bake(+args[one + 1]) ? 0 : 1;
else {
  const all = check ? fs.readdirSync(DIR).filter((f) => /^\d+\.bin$/.test(f)).map((f) => parseInt(f, 10)) : args.map(Number).filter((n) => Number.isInteger(n) && n > 0); if (!all.length) throw new Error(check ? 'No lands in ' + DIR : 'Which lands? Give their numbers.');
  node.exitCode = (await each(all.map((n) => ['--one', String(n), ...(check ? ['--check'] : [])]))) ? 0 : 1;
}
