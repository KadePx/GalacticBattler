// What the server has to know of a land to check what people send it: the board they all play on, how high and how
// wet it is everywhere, where the old roads run and where every village has its square. Made by `npm run gw:ground`,
// one file for each land. The board in it is the one everybody uses: worked out in two browsers, one place on it
// can differ in the last digit, and then their worlds would drift apart.
import type { Board } from '../game/net';
import { GRAIN } from '../file';
import { FH, FW, H, W } from '../paper';
import { WS } from '../game/terrain';
import type { Pt } from '../types';

export interface Ground {
  board: Board; /** Where a way from a village begins: the corners of its square. */ squares: Pt[][]; /** The old roads, by the number of their line. */ roads: (Pt[] | null)[];
  field: Float32Array; /** See coarse() in terrain.ts. */ water: Uint8Array;
}
type Head = Pick<Ground, 'board' | 'squares' | 'roads'>;
const N = FW * FH, M = W * WS * H * WS, w = W * WS;
/** Each height is foretold from the three before it, so next to nothing is left to write down; water from the point to its left. */
const guess = (q: Int32Array, i: number): number => { const x = i % FW; return i < FW ? (x ? q[i - 1] : 0) : x ? q[i - 1] + q[i - FW] - q[i - FW - 1] : q[i - FW]; };
export function packGround(g: Ground): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify({ board: g.board, squares: g.squares, roads: g.roads } satisfies Head)), out = new Uint8Array(4 + head.length + 2 * N + M), q = Int32Array.from(g.field, (v) => Math.round(v * GRAIN)); let o = 4 + head.length; new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4);
  for (let i = 0; i < N; i++) { const d = q[i] - guess(q, i), z = (d << 1) ^ (d >> 31); if (z > 0xffff) throw new Error('Too steep to be written down'); out[o + i] = z & 255; out[o + N + i] = z >> 8; } o += 2 * N; for (let i = 0; i < M; i++) out[o + i] = g.water[i] - (i % w ? g.water[i - 1] : 255); return out;
}
/** Only the board: everything else is needed only once somebody builds. */
export const boardOf = (b: Uint8Array): Board => head(b).board;
const head = (b: Uint8Array): Head => JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true)))) as Head;
export function openGround(b: Uint8Array): Ground {
  let o = 4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true); if (b.length !== o + 2 * N + M) throw new Error('This is not the ground of a land'); const q = new Int32Array(N), field = new Float32Array(N), water = new Uint8Array(M);
  for (let i = 0; i < N; i++) { const z = b[o + i] | (b[o + N + i] << 8); q[i] = ((z >>> 1) ^ -(z & 1)) + guess(q, i); field[i] = q[i] / GRAIN; } o += 2 * N; for (let i = 0; i < M; i++) water[i] = b[o + i] + (i % w ? water[i - 1] : 255); return { ...head(b), field, water };
}
