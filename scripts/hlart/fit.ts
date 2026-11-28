// Writes src/hollowlands/sim/data/artfit.ts: which building footprints and door faces have a picture.
//
//   npm run hl:artfit              write the table from art/hollow-lands/art.json
//   npm run hl:artfit -- --check   only compare (exit 1 if the checked-in table is out of date); run by `npm run build`
//
// The town planner (sim) reads that table to lay new buildings out at a size and door face the pixel
// view can draw. The sim never reads view files at run time, so the table is checked in. It is NOT
// rewritten by `npm run hl:art`: a change to the table changes where new buildings go, which is a sim
// change (bump SIM_V, update the golden on purpose; the golden keeps a fingerprint of the table).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { artFitSource, sameText } from '../../src/hollowlands/dev/artfitGen';

const ROOT = resolve(process.cwd());
const LIST = join(ROOT, 'art/hollow-lands/art.json');
const OUT = join(ROOT, 'src/hollowlands/sim/data/artfit.ts');

const fresh = artFitSource(readFileSync(LIST, 'utf8'));
if (process.argv.includes('--check')) {
  if (!existsSync(OUT) || !sameText(readFileSync(OUT, 'utf8'), fresh)) {
    console.error('artfit: src/hollowlands/sim/data/artfit.ts is out of date with art/hollow-lands/art.json.\n  Run npm run hl:artfit, bump SIM_V and update the golden on purpose (npm run hl -- golden --update).');
    process.exit(1);
  }
  console.log('artfit: table matches art.json');
} else {
  writeFileSync(OUT, fresh);
  console.log(`artfit: written ${OUT} (a sim change: bump SIM_V and update the golden)`);
}
