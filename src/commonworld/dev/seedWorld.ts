// Dev tool: grow a players' world with bots, then write it where the dev server keeps its live
// world, with one bot's people handed to a real browser identity. For looking at a lived-in
// world without waiting days. Stop the dev server first.
// Run: npm run world:seed -- <founder id from the browser> [players] [years] [seed] [ms per tick]

import { founderHash } from '../shared/text';
import { createWorld, serializeDynamic, serializeStatic, step } from '../sim/index';
import { Rand } from '../sim/rng';
import { botInputs, makeBots } from './bots';

declare const process: { argv: string[]; cwd(): string };

async function main(): Promise<void> {
  const { mkdirSync, writeFileSync } = (await import('node:' + 'fs')) as { mkdirSync(p: string, o: { recursive: boolean }): void; writeFileSync(p: string, d: string): void };
  const id = process.argv[2];
  const n = Number(process.argv[3]) || 12;
  const years = Number(process.argv[4]) || 120;
  const seed = Number(process.argv[5]) || 11;
  const ms = Number(process.argv[6]) || 1500;
  const w = createWorld({ seed, civs: 0, W: 90, H: 68 });
  const r = new Rand(seed, 0xb07);
  const bots = makeBots(n, r);
  if (id) bots[0].f = await founderHash(id);
  for (let t = 0; t < years * 12; t++) step(w, botInputs(w, bots, r));
  const drop = Math.max(0, w.log.length - 300);
  w.log.splice(0, drop);
  w.logBase += drop;
  const dir = `${process.cwd()}/.vite/cw`;
  mkdirSync(dir, { recursive: true });
  const now = Date.now();
  writeFileSync(`${dir}/meta.txt`, JSON.stringify({ id: `w${seed.toString(36)}${now.toString(36)}`, seed, epoch: now - w.tick * ms, created: now, msPerTick: ms }));
  writeFileSync(`${dir}/static.txt`, serializeStatic(w));
  writeFileSync(`${dir}/dyn.txt`, serializeDynamic(w));
  writeFileSync(`${dir}/pending.txt`, '[]');
  writeFileSync(`${dir}/seq.txt`, '0');
  const mine = w.civs.find((c) => c.founder === bots[0].f && c.died < 0);
  console.log(`year ${years}: ${w.civs.filter((c) => c.died < 0).length} peoples, ${w.setts.filter((s) => s.died < 0).length} towns, ${w.wars.filter((x) => x.end < 0).length} wars, ${w.armies.length} armies; yours: ${mine ? `the ${mine.name}` : 'none (fallen)'}`);
}

void main();
