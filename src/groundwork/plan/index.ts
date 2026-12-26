// Plans a whole land, from the survey to everything that stands on it. The parts keep what they work on in
// their own modules, so one process plans one land: run it ahead of time, never in the page or on a server.
import type { Survey } from '../land/survey';
import { BAY, F } from '../paper';
import type { Plan, Town } from '../types';
import { beds, channel, clim, lake, makeClimates, makeField, makeWater, setLand } from './ground';
import { lights, shoreThings } from './lights';
import { plots } from './plots';
import { arch, rails, routes, spans, tidyLines } from './rails';
import { lay, missed, ways } from './roads';
import { FIELDS, HOUSES, LAMPS, SMOKE, towns } from './stand';
import { sites } from './towns';
import { fleet, openSea, seaways, skySpots, walks } from './traffic';
import { woods } from './woods';

let done = false;
/** The plan, and the links no road could be found for. */
export function plan(survey: Survey): { plan: Plan; missed: string[] } {
  if (done) throw new Error('One process plans one land.'); done = true;
  setLand(survey); tidyLines(); makeField(sites()); makeClimates(); makeWater(); routes(); plots(); lay(); shoreThings(); lights(); walks();
  for (const p of rails) { p.arch = []; for (let k = 0; k * BAY < p.total - 0.05; k++) if (arch(p, k)) p.arch.push(k); p.spans = spans(p); }
  return {
    missed,
    plan: {
      seed: survey.seed, maps: { field: F, clim, channel, lake, rivers: beds },
      towns: towns.map(({ x, y, k, kind, cx, cy, rot, k1, k2, level, reach, blocks, bay, stn }): Town => ({ x, y, k, kind, cx, cy, rot, k1, k2, level, reach, blocks, bay, stn })),
      rails, roads: ways, houses: HOUSES, fields: FIELDS, lamps: LAMPS, smoke: SMOKE, woods: woods(), ships: fleet(), seaways: seaways(), clouds: skySpots(8), rose: openSea(),
    },
  };
}
