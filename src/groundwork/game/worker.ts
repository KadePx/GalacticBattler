// The helper thread of the game: gets a land of 1800 ready and hands it over.
import { parcels, prepare } from '../prepare';
import { early } from './early';
import { bring } from './net';

const page = self as unknown as { onmessage: ((e: MessageEvent<{ land: string; board: string }>) => void) | null; postMessage(m: unknown, give?: Transferable[]): void };
page.onmessage = async (e) => {
  try { const { life, more, ...ready } = await prepare(e.data.land, (done) => page.postMessage({ done }), early(await bring(e.data.board))); page.postMessage({ ready: { ...ready, life, more } }, [...parcels(ready)]); }
  catch (x) { page.postMessage({ failed: String(x instanceof Error ? x.message : x) }); }
};
