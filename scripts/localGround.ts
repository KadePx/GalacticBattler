// Dev only: keeps the shared land of Groundwork inside the Vite dev server, with a SQLite file in .vite/ for its
// database and a small WebSocket server for its lines. The live site has workers/groundwork for that.
// Tests can have a land of their own beside it, kept in memory: /api/gw/~name~1000~36/... is one on land 36 with a
// minute of 1000 milliseconds. A name that begins with "human" asks whether one is a person, with Cloudflare's
// public test keys, which always say yes.
// A name that begins with "ahead-" is a land that src/groundwork/dev/ahead.ts has played ahead; that one has a file.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import type { Plugin, ViteDevServer } from 'vite';
import type { Ear, Keeper, Mark } from '../src/groundwork/server/keeper';

interface Room { keeper: Keeper; ears: Ear[] }

/** The server's end of a WebSocket (RFC 6455), as much of it as is needed here: words both ways, ping and close. */
function line(req: IncomingMessage, socket: Duplex, on: { text(s: string): void; gone(): void }): { send(s: string): void; close(code: number, why: string): void } {
  const key = String(req.headers['sec-websocket-key'] ?? ''), accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let rest = Buffer.alloc(0), parts: Buffer[] = [], over = false;
  const put = (op: number, data: Buffer) => { const n = data.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])]); if (!socket.destroyed) socket.write(Buffer.concat([head, data])); };
  const end = () => { if (over) return; over = true; socket.destroy(); on.gone(); };
  socket.on('data', (b: Buffer) => {
    rest = Buffer.concat([rest, b]);
    for (;;) {
      if (rest.length < 2) return; const op = rest[0] & 15, last = !!(rest[0] & 0x80); let n = rest[1] & 127, o = 2; if (n === 126) { if (rest.length < 4) return; n = rest.readUInt16BE(2); o = 4; } else if (n === 127) { if (rest.length < 10) return; n = Number(rest.readBigUInt64BE(2)); o = 10; } if (n > 1 << 20) { end(); return; }
      const masked = !!(rest[1] & 0x80), from = o + (masked ? 4 : 0); if (rest.length < from + n) return; const data = Buffer.from(rest.subarray(from, from + n)); if (masked) for (let i = 0; i < n; i++) data[i] ^= rest[o + (i & 3)]; rest = rest.subarray(from + n);
      if (op === 8) { put(8, data.subarray(0, 2)); end(); return; } if (op === 9) { put(10, data); continue; } if (op > 2) continue; parts.push(data); if (last) { const s = Buffer.concat(parts).toString('utf8'); parts = []; if (op !== 2) on.text(s); }
    }
  });
  socket.on('close', end); socket.on('error', end);
  return { send: (s) => put(1, Buffer.from(s)), close: (code, why) => { put(8, Buffer.concat([Buffer.from([code >> 8, code & 255]), Buffer.from(why)])); end(); } };
}

export function localGround(): Plugin {
  const rooms = new Map<string, Promise<Room>>();
  async function open(server: ViteDevServer, name: string): Promise<Room> {
    const [, own, minute, land] = name.split('~'), ahead = /^ahead-[a-z0-9-]+$/.test(own ?? '') ? own : '', { DatabaseSync } = await import('node:sqlite'), dir = resolve(server.config.root, '.vite'); mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(ahead ? resolve(dir, `groundwork-${ahead}.sqlite`) : name ? ':memory:' : resolve(dir, 'groundwork.sqlite')), known = new Map<string, ReturnType<typeof db.prepare>>(), ears: Ear[] = [], mod = (await server.ssrLoadModule('/src/groundwork/server/keeper.ts')) as { Keeper: typeof Keeper };
    const keeper = new mod.Keeper({
      sql: (q, ...v) => { let s = known.get(q); if (!s) known.set(q, (s = db.prepare(q))); return s.all(...v.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x))) as Record<string, unknown>[]; },
      now: Date.now, ears: () => ears, bring: async (n) => { const b = readFileSync(resolve(server.config.root, `workers/groundwork/ground/${n}.bin`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; },
      land: Number(land) || Number(process.env.GW_LAND) || 10, minute: Number(minute) || Number(process.env.GW_MS_PER_MINUTE) || 60_000, key: process.env.GW_ADMIN_KEY ?? 'dev',
      human: name.startsWith('~human') ? { site: '1x00000000000000000000AA', ask: async (token) => { const body = new FormData(); body.append('secret', '1x0000000000000000000000000000000AA'); body.append('response', token); const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body }).catch(() => null); return !r || ((await r.json()) as { success?: boolean }).success === true; } } : undefined,
    });
    return { keeper, ears };
  }
  const room = (server: ViteDevServer, path: string): Promise<Room> => { const name = /^\/api\/gw\/(~[^/]+)\//.exec(path)?.[1] ?? ''; let r = rooms.get(name); if (!r) { rooms.set(name, (r = open(server, name))); r.catch(() => rooms.delete(name)); } return r; };
  return {
    name: 'local-ground',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost'); if (!url.pathname.startsWith('/api/gw/')) return next();
        try {
          const { keeper } = await room(server, url.pathname), chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer); url.pathname = url.pathname.replace(/\/~[^/]+/, '');
          const out = await keeper.handle(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }), 'local'); res.statusCode = out.status; out.headers.forEach((v, k) => res.setHeader(k, v)); res.end(Buffer.from(await out.arrayBuffer()));
        } catch (e) { console.error('[gw]', e); res.statusCode = 500; res.end(JSON.stringify({ error: String(e) })); }
      });
      // Vite has its own line for its own news on the same port, and leaves this one alone
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: Duplex) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname; if (!path.startsWith('/api/gw/')) return; void room(server, path).then(({ keeper, ears }) => {
          if (!path.endsWith('/live') || !keeper.room('local')) { socket.end('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return; } let turn = Promise.resolve();
          const ws = line(req, socket, { text: (s) => { if (s === 'ping') ws.send('pong'); else turn = turn.then(() => keeper.hear(ear, s)).catch((e: unknown) => { console.error('[gw]', e); }); }, gone: () => { const i = ears.indexOf(ear); if (i >= 0) ears.splice(i, 1); keeper.left(ear); } }), ear: Ear = { mark: { net: 'local' } as Mark, send: ws.send, close: ws.close }; ears.push(ear);
        }, () => { socket.destroy(); });
      });
    },
  };
}
