// Makes what the server has to know of each land: npm run gw:ground -- 10 36 40 (writes), or with --check (compares)
import { packGround, openGround } from '../server/ground';
import type { Pt } from '../types';
import { fs, node as proc, zlib } from './node';
import { ready } from './ready';

const DIR = 'workers/groundwork/ground', args = proc.argv.slice(2), check = args.includes('--check'), short = (x: number) => Math.round(x * 1000) / 1000; let bad = 0; fs.mkdirSync(DIR, { recursive: true });
for (const n of args.map(Number).filter((q) => q > 0)) {
  const { plan, more } = ready(n), board = JSON.parse(JSON.stringify(more.board, (_, x) => (typeof x === 'number' ? short(x) : x))) as typeof more.board;
  const squares = more.grid.doors.map((l) => { const out: Pt[] = []; for (const { tail } of l) { const [x, y] = tail[tail.length - 1]; if (!out.some((q) => q[0] === short(x) && q[1] === short(y))) out.push([short(x), short(y)]); } return out; });
  const file = packGround({ board, squares, roads: more.roads.map((r) => r && r.map(([x, y]): Pt => [short(x), short(y)])), field: plan.maps.field, water: more.water }), small = zlib.deflateSync(file, { level: 9 }), at = `${DIR}/${n}.bin`, back = openGround(new Uint8Array(zlib.inflateSync(small)));
  const same = back.field.every((v, i) => v === plan.maps.field[i]) && back.water.every((v, i) => v === more.water[i]); if (!same) throw new Error(`Land ${n} does not come back as it was`);
  if (check) { const old = fs.existsSync(at) ? new Uint8Array(zlib.inflateSync(fs.readFileSync(at))) : null, ok = !!old && old.length === file.length && old.every((v, i) => v === file[i]); if (!ok) bad++; console.log(`land ${n}: ${ok ? 'the same' : 'DIFFERS'}`); }
  else { fs.writeFileSync(at, small); console.log(`land ${n}: ${Math.round(small.length / 1024)} KB, ${board.places.length} places with ${squares.flat().length} corners, ${board.sites.length} sites, ${more.roads.filter((r) => r).length} old roads`); }
}
if (bad) proc.exitCode = 1;
