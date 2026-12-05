// Cloudflare Worker hosting the live Commonworld. All the logic is in WorldHost
// (src/commonworld/server/host.ts); this file only connects it to Durable Object storage,
// alarms and the D1 binding.

import { DurableObject } from 'cloudflare:workers';
import { WorldHost } from '../../src/commonworld/server/host';
import type { D1 } from '../../src/net/db';

interface Env {
  WORLD: DurableObjectNamespace;
  DB: D1;
  CW_MS_PER_TICK?: string;
  CW_ADMIN_KEY?: string;
  TURNSTILE_SITEKEY?: string;
  TURNSTILE_SECRET?: string;
  VAPID_PUBLIC?: string; // base64url, the 65-byte uncompressed P-256 point
  VAPID_PRIVATE?: string; // base64url, the 32-byte private scalar
}

async function turnstile(secret: string, token: string, ip: string): Promise<boolean> {
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip !== 'local') body.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  return ((await r.json()) as { success?: boolean }).success === true;
}
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Send an empty web push (VAPID, no payload). The page's service worker fetches the text itself. */
async function webPush(pub: string, priv: string, endpoint: string): Promise<number> {
  const p = unb64u(pub);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: priv, x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://itskade.space/commonworld/' })}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)));
  const r = await fetch(endpoint, { method: 'POST', headers: { authorization: `vapid t=${unsigned}.${b64u(sig)}, k=${pub}`, ttl: '86400', 'content-length': '0' } });
  return r.status;
}
// Minimal shapes of the runtime types we use (avoids a types dependency).
interface DurableObjectNamespace { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } }
interface Storage { get<T>(k: string): Promise<T | undefined>; put(k: string, v: unknown): Promise<void>; getAlarm(): Promise<number | null>; setAlarm(t: number): Promise<void> }

export class WorldDO extends DurableObject<Env> {
  private host: WorldHost;

  constructor(ctx: { storage: Storage }, env: Env) {
    super(ctx as never, env);
    const storage = ctx.storage;
    this.host = new WorldHost(
      { get: (k) => storage.get<string>(k), put: (k, v) => storage.put(k, v) },
      env.DB,
      {
        msPerTick: Number(env.CW_MS_PER_TICK) || 60_000, maxStep: 240, civs: 0, size: [90, 68], adminKey: env.CW_ADMIN_KEY, now: Date.now,
        // The human check switches on once both Turnstile keys are set.
        turnstileSiteKey: env.TURNSTILE_SECRET ? env.TURNSTILE_SITEKEY : undefined,
        verifyHuman: env.TURNSTILE_SECRET ? (t, ip) => turnstile(env.TURNSTILE_SECRET!, t, ip) : undefined,
        // Notifications switch on once both VAPID keys are set.
        pushKey: env.VAPID_PUBLIC,
        push: env.VAPID_PUBLIC && env.VAPID_PRIVATE ? (ep) => webPush(env.VAPID_PUBLIC!, env.VAPID_PRIVATE!, ep) : undefined,
      },
    );
  }

  private get store(): Storage {
    return (this as unknown as { ctx: { storage: Storage } }).ctx.storage;
  }

  /** Catch up, then make sure an alarm will wake us for the next month. */
  private async tick(): Promise<void> {
    await this.host.advance();
    const next = this.host.nextWakeAt();
    const cur = await this.store.getAlarm();
    if (cur === null || cur > next || cur < Date.now()) await this.store.setAlarm(next);
  }

  async fetch(req: Request): Promise<Response> {
    await this.tick();
    return this.host.handle(req);
  }

  async alarm(): Promise<void> {
    await this.tick();
  }
}

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return env.WORLD.get(env.WORLD.idFromName('main')).fetch(req);
  },
};
