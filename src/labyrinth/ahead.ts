// Works out tomorrow's maze in the background, so the page never has to stop for it.
import { type Blocks, buildBlocks } from './layout';
import { buildCycle } from './score';

export interface Ask { lite: boolean; seed: number; index: number; rot: number[] }
const me = self as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage(m: unknown): void };
let B: Blocks | undefined;
me.onmessage = ({ data: q }) => { B ??= buildBlocks(q.lite); me.postMessage(buildCycle(B, q.seed, q.index, q.rot)); };
