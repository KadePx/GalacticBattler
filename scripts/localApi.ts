// Dev only: serve the Pages Functions in functions/api/ from the Vite dev server, with a
// local SQLite file standing in for the D1 database, so the online features (ghosts, daily
// board, run logs) work in `npm run dev`. The live site uses Cloudflare instead.

import type { Plugin, ViteDevServer } from 'vite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Row = Record<string, unknown>;

/**
 * The small slice of the D1 API the functions use, on top of node:sqlite. Loaded lazily so
 * production builds (which may run on an older Node) never touch node:sqlite.
 */
async function fakeD1(file: string) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  class Stmt {
    constructor(private sql: string, private params: unknown[] = []) {}
    bind(...values: unknown[]) { return new Stmt(this.sql, values); }
    private args() { return this.params as (string | number | null)[]; }
    async first<T>() { return (db.prepare(this.sql).get(...this.args()) as T | undefined) ?? null; }
    async all<T>() { return { results: db.prepare(this.sql).all(...this.args()) as T[] }; }
    async run() { return db.prepare(this.sql).run(...this.args()); }
  }
  return {
    prepare: (sql: string) => new Stmt(sql),
    batch: async (stmts: Stmt[]) => Promise.all(stmts.map((s) => s.run())),
  };
}

/** Key-value store in files, standing in for Durable Object storage. */
function fileKV(dir: string) {
  mkdirSync(dir, { recursive: true });
  const file = (k: string) => resolve(dir, `${k.replace(/[^a-z0-9_-]/gi, '_')}.txt`);
  return {
    get: async (k: string) => (existsSync(file(k)) ? readFileSync(file(k), 'utf8') : undefined),
    put: async (k: string, v: string) => writeFileSync(file(k), v),
  };
}

interface DevWorld { advance(): Promise<number>; handle(r: Request): Promise<Response> }

export function localApi(): Plugin {
  let db: Awaited<ReturnType<typeof fakeD1>> | null = null;
  // The live Commonworld, ticking inside the dev server. CW_MS_PER_TICK speeds it up for testing.
  let world: DevWorld | null = null;
  async function devWorld(server: ViteDevServer): Promise<DevWorld> {
    if (world) return world;
    const dir = resolve(server.config.root, '.vite');
    mkdirSync(dir, { recursive: true });
    db ??= await fakeD1(resolve(dir, 'local-api.sqlite'));
    const mod = (await server.ssrLoadModule('/src/commonworld/server/host.ts')) as { WorldHost: new (...a: unknown[]) => DevWorld };
    const msPerTick = Number(process.env.CW_MS_PER_TICK) || 60_000;
    // Cloudflare's always-pass Turnstile test keys, so the founding screen's human check runs locally.
    const verifyHuman = async (token: string) => {
      const body = new FormData();
      body.append('secret', '1x0000000000000000000000000000000AA');
      body.append('response', token);
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body }).catch(() => null);
      return r ? ((await r.json()) as { success?: boolean }).success === true : true;
    };
    world = new mod.WorldHost(fileKV(resolve(dir, 'cw')), db, {
      msPerTick, maxStep: 2400, civs: Number(process.env.CW_CIVS ?? 0), size: [90, 68], adminKey: process.env.CW_ADMIN_KEY ?? 'dev', now: Date.now,
      turnstileSiteKey: '1x00000000000000000000AA', verifyHuman,
    });
    setInterval(() => { world?.advance().catch((e) => console.error('[cw]', e)); }, Math.min(msPerTick, 30_000));
    return world;
  }
  // The live Hollow Lands colony, the same way. HL_MS_PER_DAY speeds it up for testing.
  let colony: DevWorld | null = null;
  async function devColony(server: ViteDevServer): Promise<DevWorld> {
    if (colony) return colony;
    const dir = resolve(server.config.root, '.vite');
    mkdirSync(dir, { recursive: true });
    db ??= await fakeD1(resolve(dir, 'local-api.sqlite'));
    const mod = (await server.ssrLoadModule('/src/hollowlands/server/local.ts')) as { LocalWorld: new (...a: unknown[]) => DevWorld };
    const msPerDay = Number(process.env.HL_MS_PER_DAY) || 1_440_000;
    colony = new mod.LocalWorld((name: string) => fileKV(resolve(dir, 'hl', name)), db, {
      host: { msPerDay, maxStep: 3000, pop: 40, preDays: 120, adminKey: process.env.HL_ADMIN_KEY ?? 'dev', now: Date.now },
      region: { pop: 35, preDays: 120, now: Date.now, adminKey: process.env.HL_ADMIN_KEY ?? 'dev' },
    });
    setInterval(() => { colony?.advance().catch((e) => console.error('[hl]', e)); }, Math.min(msPerDay / 240, 30_000));
    return colony;
  }
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (url.pathname.startsWith('/api/cw/') || url.pathname.startsWith('/api/hl/')) {
          try {
            const w = url.pathname.startsWith('/api/hl/') ? await devColony(server) : await devWorld(server);
            await w.advance();
            const chunks: Buffer[] = [];
            for await (const c of req) chunks.push(c as Buffer);
            const out = await w.handle(new Request(url, {
              method: req.method,
              headers: req.headers as Record<string, string>,
              body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
            }));
            res.statusCode = out.status;
            out.headers.forEach((v, k) => res.setHeader(k, v));
            res.end(Buffer.from(await out.arrayBuffer()));
          } catch (e) {
            console.error('[cw]', e);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(e) }));
          }
          return;
        }
        const m = url.pathname.match(/^\/api\/([a-z]+)$/);
        if (!m || !existsSync(resolve(server.config.root, `functions/api/${m[1]}.ts`))) return next();
        try {
          if (!db) {
            const dir = resolve(server.config.root, '.vite');
            mkdirSync(dir, { recursive: true });
            db = await fakeD1(resolve(dir, 'local-api.sqlite'));
          }
          const mod = (await server.ssrLoadModule(`/functions/api/${m[1]}.ts`)) as Row;
          const handler = mod[req.method === 'POST' ? 'onRequestPost' : 'onRequestGet'] as
            | ((ctx: { request: Request; env: { DB: unknown } }) => Promise<Response>)
            | undefined;
          if (!handler) { res.statusCode = 405; return res.end(); }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const request = new Request(url, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          });
          const out = await handler({ request, env: { DB: db } });
          res.statusCode = out.status;
          out.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await out.arrayBuffer()));
        } catch (e) {
          console.error('[local-api]', e);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(e) }));
        }
      });
    },
  };
}
