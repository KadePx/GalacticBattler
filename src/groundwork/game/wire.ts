// How the words between a page and the keeper travel: plain requests, and a WebSocket where there can be one.
import type { Wire } from './link';

/** base: where the keeper is; on this site '/api/gw/'. */
export const wire = (base: string): Wire => ({
  now: () => performance.now(),
  after: (ms, f) => { setTimeout(f, ms); },
  ask: async (path, body) => (await (await fetch(base + path, { cache: 'no-store', signal: AbortSignal.timeout(20000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })).json()) as Record<string, unknown>,
  open: (on) => {
    let ws: WebSocket; try { const u = new URL(base + 'live', globalThis.location?.href); u.protocol = u.protocol.replace('http', 'ws'); ws = new WebSocket(u.href); } catch { return null; }
    ws.onopen = () => on.ready(); ws.onmessage = (e) => { if (typeof e.data === 'string') on.said(e.data); }; ws.onclose = (e) => on.ended(e.code);
    return { send: (text) => { if (ws.readyState === 1) ws.send(text); }, end: () => ws.close() };
  },
});
