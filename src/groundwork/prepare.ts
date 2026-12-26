// Gets a land ready to draw: fetches its file, unpacks it, and works out its maps and shapes. A helper thread
// runs this, so the page stays awake meanwhile; where there is none, the page runs it itself.
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js'; // not fetched on demand: the site's build cannot split a helper thread's code
import { unpack } from './file';
import { fibres } from './gfx/fibres';
import { type Shapes, shapes } from './gfx/shapes';
import { type Life, life } from './life';
import { blockMap, climateMaps, drawn, lampMap, pavingMap, softLakes, waterMap } from './maps';
import { setField } from './paper';
import { LOST, type Plan } from './types';

type U8 = Uint8Array<ArrayBuffer>;
export interface Ready {
  field: Float32Array<ArrayBuffer>; water: U8; climates: { wt: [U8, U8]; id: [U8, U8] }; paving: U8; lamps: U8; blocks: U8; paper: U8;
  shapes: Shapes; life: Life;
  /** What a land that is to be played on needs besides. */
  more?: unknown;
  /** How long each part took, in milliseconds. */
  laps: Record<string, number>;
}

async function inflate(b: ArrayBuffer): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  return unzlibSync(new Uint8Array(b)); // browsers from before 2023
}
/** Fetches a file. Gives up once nothing has come for twenty seconds. */
async function bring(url: string): Promise<ArrayBuffer> {
  const stop = new AbortController(); let t: ReturnType<typeof setTimeout> | undefined; const wait = () => { clearTimeout(t); t = setTimeout(() => stop.abort(), 20000); }; wait();
  try {
    const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw new Error(String(r.status)); if (!r.body) return await r.arrayBuffer();
    const from = r.body.getReader(), parts: BlobPart[] = []; for (;;) { wait(); const { done, value } = await from.read(); if (done) return await new Blob(parts).arrayBuffer(); parts.push(value); }
  } catch (e) { throw new Error(`${LOST}: ${stop.signal.aborted ? 'nothing came for a while' : e instanceof Error ? e.message : e}`); } finally { clearTimeout(t); }
}
/** Another use of a land than looking at it may leave things out, and take something along. */
export interface Other { plan(p: Plan): Plan; life(l: Life): Life; /** all: the whole plan, now: what is left of it. */ more(all: Plan, water: U8, now: Plan): unknown; /** A last look over everything. */ last?(r: Ready): void }
/** tell hears how much is done, from 0 to 1. */
export async function prepare(url: string, tell: (done: number) => void, other?: Other): Promise<Ready> {
  const laps: Record<string, number> = {}, parts = 9; let n = 0, t = performance.now(); const lap = (k: string) => { const now = performance.now(); laps[k] = Math.round(now - t); t = now; tell(++n / parts); };
  const file = await bring(url); lap('fetch');
  const all = unpack(await inflate(file)), plan = other?.plan(all) ?? all, m = plan.maps; setField(m.field); lap('unpack');
  const water = waterMap(drawn(m.rivers), softLakes(m.lake)), more = other?.more(all, water, plan); lap('water'); const climates = climateMaps(m.clim, m.channel); lap('climates');
  const paving = pavingMap(plan.towns), blocks = blockMap(plan.towns); lap('paving'); const lamps = lampMap(plan.houses, plan.lamps); lap('lamplight'); const paper = fibres(); lap('paper');
  const alive = other?.life(life(plan)) ?? life(plan); lap('life'); const things = shapes(plan, alive); lap('shapes');
  const ready: Ready = { more, field: m.field as Float32Array<ArrayBuffer>, water, climates, paving, lamps, blocks, paper, shapes: things, life: alive, laps }; other?.last?.(ready); return ready;
}
/** Everything in there that can change hands without being copied. */
export function parcels(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> { if (ArrayBuffer.isView(o)) out.add(o.buffer as ArrayBuffer); else if (o && typeof o === 'object') for (const v of Object.values(o)) parcels(v, out); return out; }
