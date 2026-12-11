// Live-save probe for a sim change (not part of the build): fetch every live colony's snapshot (read-only),
// load it under this code, and run it for some game days with a copy reloaded from a save each day.
// Checks: nothing throws, the copy never drifts, owned dogs keep their people on the first day, and nothing
// to do with the change is logged on the first day.
//   npx esbuild src/hollowlands/dev/liveSave.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/hllive.mjs && node node_modules/.cache/hllive.mjs [days]

// @ts-expect-error node's own module, run under node only (no node types in this project)
import { gunzipSync } from 'node:zlib';
import { colonyHash, deserialize, serialize, step, type Colony } from '../sim/index';
import { TICKS_PER_DAY } from '../config';

declare const process: { argv: string[]; exit(code: number): never };
declare const Buffer: { from(b: ArrayBuffer): { toString(enc: string): string } };
const DAYS = Number(process.argv[2]) || 30;
const BASE = 'https://itskade.space/api/hl/';
const NEW_ON_DAY_ONE = new Set(['petask', 'petgot', 'petnamed', 'petplay', 'petdied', 'petsaved', 'pettaken', 'catcame', 'lifted']);

async function snap(id: string): Promise<Colony> {
  const r = await fetch(`${BASE}c/${id}/snapshot`, { headers: { 'user-agent': 'hl-live-save-probe' } });
  const buf = Buffer.from(await r.arrayBuffer());
  let text: string;
  try { text = gunzipSync(buf).toString('utf8'); } catch { text = buf.toString('utf8'); }
  const j = JSON.parse(text) as { colony: unknown };
  return deserialize(typeof j.colony === 'string' ? j.colony : JSON.stringify(j.colony));
}

const region = (await (await fetch(BASE + 'region')).json()) as { sites: { id: string; name: string; dead?: number }[] };
let bad = 0;
for (const s of region.sites.filter((x) => !x.dead)) {
  const c = await snap(s.id);
  const dogs = new Map((c.herd ?? []).filter((a) => a.k === 'dog' && a.owner).map((a) => [a.id, a.owner]));
  const logAt = c.log.length;
  const day0 = Math.floor(c.tick / TICKS_PER_DAY);
  let copy = deserialize(serialize(c));
  const fail: string[] = [];
  try {
    for (let d = 0; d < DAYS; d++) {
      for (let k = 0; k < TICKS_PER_DAY; k++) { step(c); step(copy); }
      if (colonyHash(c) !== colonyHash(copy)) { fail.push(`copy drifted on day ${d + 1}`); break; }
      copy = deserialize(serialize(c));
      if (d === 0) {
        for (const [id, owner] of dogs) { const a = (c.herd ?? []).find((x) => x.id === id); if (a && a.owner !== owner && c.pawns.some((p) => p.id === owner)) fail.push(`dog ${id} changed person on day one`); }
        const early = c.log.slice(logAt).filter((e) => NEW_ON_DAY_ONE.has(e.k) && Math.floor(e.t / TICKS_PER_DAY) <= day0 + 1);
        if (early.length) fail.push(`day one logged ${early.map((e) => e.k).join(', ')}`);
      }
    }
  } catch (e) { fail.push('threw: ' + String((e as Error).stack ?? e).split('\n').slice(0, 3).join(' | ')); }
  const pets = (c.herd ?? []).filter((a) => a.k === 'dog' || a.k === 'cat' || a.k === 'lizard');
  console.log(`${fail.length ? 'FAIL' : 'ok  '} ${s.id.padEnd(5)} ${s.name.padEnd(16)} ${c.pawns.length} people, ${dogs.size} dogs owned at start, ${pets.length} pets after ${DAYS} days (${pets.filter((a) => a.k === 'cat').length} cats)${fail.length ? ': ' + fail.join('; ') : ''}`);
  if (fail.length) bad++;
}
console.log(bad ? `${bad} colonies failed` : 'every live colony loads and runs');
if (bad) process.exit(1);
