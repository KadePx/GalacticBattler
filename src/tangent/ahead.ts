// Works out the rounds ahead of time, away from the picture.
import { type Fine, plan } from './plan';

self.onmessage = (e: MessageEvent<{ index: number; fine: Fine; whole: boolean }>) => {
  const { index, fine, whole } = e.data, p = plan(index, fine, whole);
  (self as unknown as Worker).postMessage(p, [p.w.buffer, p.s.buffer, p.home.buffer, p.kind.buffer, p.seed.buffer, p.land.buffer, p.part.buffer, p.near.buffer, p.order.buffer] as Transferable[]);
};
