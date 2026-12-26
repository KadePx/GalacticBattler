// A land and its board the way the game gets them ready, for the tools in this folder.
import { unpack } from '../file';
import { early, type More } from '../game/early';
import type { Board } from '../game/net';
import { drawn, softLakes, waterMap } from '../maps';
import { setField } from '../paper';
import type { Plan } from '../types';
import { fs, zlib } from './node';

const HERE = 'public/groundwork';
export function ready(n: number): { plan: Plan; more: More } {
  const all = unpack(new Uint8Array(zlib.inflateSync(fs.readFileSync(`${HERE}/lands/${n}.bin`)))); setField(all.maps.field); const board = JSON.parse(new TextDecoder().decode(fs.readFileSync(`${HERE}/boards/${n}.json`))) as Board, e = early(board), plan = e.plan(all);
  return { plan, more: e.more(all, waterMap(drawn(all.maps.rivers), softLakes(all.maps.lake)), plan) as More };
}
