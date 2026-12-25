import { everything } from './synth';

const me = self as unknown as { onmessage: (e: MessageEvent<{ sr: number; light: boolean }>) => void; postMessage(m: unknown, t?: Transferable[]): void };
me.onmessage = (e) => { for (const c of everything(e.data.sr, e.data.light)) me.postMessage(c, c.ch.map((y) => y.buffer)); me.postMessage(null); };
