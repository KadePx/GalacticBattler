// Cloudflare Worker that keeps the shared land of Groundwork. Everything it does is in src/groundwork/server/keeper.ts;
// this file only joins that to the database, the alarm and the open lines of a Durable Object. Lines are held by the
// platform while the object sleeps, so a land with a hundred quiet pages costs next to nothing.

import { DurableObject } from 'cloudflare:workers';
import { founderHash } from '../../src/commonworld/shared/text';
import { Keeper, type Ear, type Mark } from '../../src/groundwork/server/keeper';
import land10 from './ground/10.bin';
import land36 from './ground/36.bin';
import land40 from './ground/40.bin';

const LANDS: Record<number, ArrayBuffer> = { 10: land10, 36: land36, 40: land40 };
/** How long the land may go without anybody asking for it before it runs on by itself, so that nobody who comes has to wait. */
const DOZE = 12 * 3600_000;

interface Env {
  GROUND: Namespace;
  GW_LAND?: string;
  GW_MS_PER_MINUTE?: string;
  GW_ADMIN_KEY?: string;
  TURNSTILE_SITEKEY?: string;
  TURNSTILE_SECRET?: string;
  /** sites a Turnstile token may come from (default itskade.space and the Pages previews) */
  TURNSTILE_HOSTS?: string;
}
// Minimal shapes of the runtime types we use (avoids a types dependency).
interface Namespace { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } }
interface Line extends WebSocket { serializeAttachment(v: unknown): void; deserializeAttachment(): unknown }
interface State { storage: { sql: { exec(q: string, ...v: unknown[]): { toArray(): Record<string, unknown>[] } }; getAlarm(): Promise<number | null>; setAlarm(t: number): Promise<void> }; acceptWebSocket(ws: WebSocket): void; getWebSockets(): Line[]; setWebSocketAutoResponse(p: unknown): void }
declare const WebSocketPair: new () => { 0: WebSocket; 1: Line };
declare const WebSocketRequestResponsePair: new (ask: string, answer: string) => unknown;

/** Cloudflare's documented Turnstile test secrets (always pass, always fail, already spent): they answer for example.com. */
const TEST_SECRET = /^[123]x0+AA$/;
/** Asks Cloudflare whether a Turnstile token is good: it must succeed, in time, and have been solved on one of our own sites. Any failure counts as no. */
async function turnstile(env: Env, token: string): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET ?? '';
  try {
    const body = new FormData();
    body.append('secret', secret);
    body.append('response', token);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return false;
    const out = (await r.json()) as { success?: boolean; hostname?: string };
    if (out.success !== true) return false;
    if (TEST_SECRET.test(secret)) return true;
    const host = String(out.hostname ?? '').toLowerCase();
    const hosts = (env.TURNSTILE_HOSTS ?? 'itskade.space,galactic-battler.pages.dev').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
    return hosts.some((h) => host === h || host.endsWith('.' + h));
  } catch {
    return false;
  }
}

export class GroundDO extends DurableObject<Env> {
  private keeper: Keeper;
  private state: State;
  private known = new WeakMap<WebSocket, Ear>();

  constructor(ctx: State, env: Env) {
    super(ctx as never, env);
    this.state = ctx;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking the object
    this.keeper = new Keeper({
      sql: (q, ...v) => ctx.storage.sql.exec(q, ...v).toArray(),
      now: Date.now,
      ears: () => ctx.getWebSockets().filter((ws) => ws.readyState === 1).map((ws) => this.ear(ws)),
      bring: async (n) => LANDS[n],
      land: Number(env.GW_LAND) in LANDS ? Number(env.GW_LAND) : 10,
      minute: Number(env.GW_MS_PER_MINUTE) || 60_000,
      key: env.GW_ADMIN_KEY,
      human: env.TURNSTILE_SECRET && env.TURNSTILE_SITEKEY ? { site: env.TURNSTILE_SITEKEY, ask: (token) => turnstile(env, token) } : undefined,
    });
  }

  /** What is known of somebody who listens is kept with their line, so it outlasts the object's sleep. */
  private ear(ws: Line): Ear {
    let e = this.known.get(ws);
    if (!e) {
      e = {
        get mark() { return ws.deserializeAttachment() as Mark; },
        set mark(m: Mark) { ws.serializeAttachment(m); },
        send: (text) => ws.send(text),
        close: (code, why) => ws.close(code, why),
      };
      this.known.set(ws, e);
    }
    return e;
  }

  private async doze(soon = false): Promise<void> {
    const { storage } = this.state;
    if (soon) await storage.setAlarm(Date.now() + 1000);
    else if ((await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + DOZE);
  }

  async fetch(req: Request): Promise<Response> {
    const net = (await founderHash('ip:' + (req.headers.get('cf-connecting-ip') ?? 'local'))).slice(1), path = new URL(req.url).pathname;
    if (path.endsWith('/live')) {
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('This is a line for pages of the game', { status: 426 });
      if (!this.keeper.room(net)) return new Response('Too many windows', { status: 429 });
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ net } satisfies Mark);
      return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
    }
    const res = await this.keeper.handle(req, net);
    await this.doze(path.includes('/admin/') && req.method === 'POST'); // after a rollback the land runs on by itself until it is back in the present
    return res;
  }

  async webSocketMessage(ws: Line, text: string | ArrayBuffer): Promise<void> {
    if (typeof text !== 'string') { ws.close(1003, 'Only words'); return; }
    try { await this.keeper.hear(this.ear(ws), text); } catch (e) { console.error('[groundwork] a message', e); try { ws.close(1011, 'Something went wrong'); } catch { /* it is closed already */ } }
  }
  webSocketClose(ws: Line): void { this.keeper.left(this.ear(ws)); }
  webSocketError(ws: Line): void { this.keeper.left(this.ear(ws)); }

  async alarm(): Promise<void> {
    const left = await this.keeper.tick().catch((e: unknown) => { console.error('[groundwork] the land stands still', e); return 0; });
    await this.state.storage.setAlarm(Date.now() + (left > 0 ? 1000 : DOZE));
  }
}

export default {
  /** The site hands everything over through functions/api/gw and names the land it means. The worker's own address keeps
   *  another one for practice: there, things can be tried out where they really run, and nothing is left on everybody's. */
  fetch(req: Request, env: Env): Promise<Response> {
    return env.GROUND.get(env.GROUND.idFromName('land-1')).fetch(req);
  },
};
