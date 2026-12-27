// /api/gw/* -> the shared land of Groundwork: a Durable Object in the worker "groundwork-world" (workers/groundwork).
// /api/gw/live is a WebSocket; the request goes on as it is, and with it the line. See src/groundwork/server/keeper.ts.

/** The land everybody builds on. A new world later is another name here, and the old one stays as it is. */
const LAND = 'world-1';

interface NS { idFromName(n: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } }
interface Env { GROUND?: NS }

export const onRequest = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  if (env.GROUND) try { return await env.GROUND.get(env.GROUND.idFromName(LAND)).fetch(request); } catch (e) { console.error('[groundwork]', e); }
  return new Response(JSON.stringify({ error: 'the land is offline' }), { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};
