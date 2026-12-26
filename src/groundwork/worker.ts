// The helper thread: gets one land ready and hands it over.
import { parcels, prepare } from './prepare';

const page = self as unknown as { onmessage: ((e: MessageEvent<string>) => void) | null; postMessage(m: unknown, give?: Transferable[]): void };
page.onmessage = async (e) => {
  try { const { life, ...ready } = await prepare(e.data, (done) => page.postMessage({ done })); page.postMessage({ ready: { ...ready, life } }, [...parcels(ready)]); }
  catch (x) { page.postMessage({ failed: String(x instanceof Error ? x.message : x) }); }
};
