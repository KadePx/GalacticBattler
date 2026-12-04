// Daily Descent runs.
//   GET  /api/descent?day=YYYY-MM-DD&player=<id>
//        -> { day, total, top: [{ rank, name, score, room, died, boss, me }], me: { rank, score, room, died, boss, name } | null,
//             fates: { died: number[10], out: number[10], boss: number } }   (fates: where every run ended, room by room)
//   POST /api/descent { player, name, day, actions } -> { ok, rank, score, players } (already: true if you'd posted today)
// One run per player per day: the first finished run counts. The server replays the action list against
// the day's dungeon (src/dailydescent/sim.ts) and keeps the score that replay gives, not what the client says.

import { cleanCallsign, isPlayerId } from '../../src/net/ghostRules';
import { json, type Ctx, type D1 } from '../../src/net/db';
import { dayKey, hash, isDayKey } from '../../src/daily/day';
import { ROOMS, endRoom, makeDungeon, over, replay, score } from '../../src/dailydescent/sim';

const TOP = 25;
const MAX_BODY = 4_000; // ~40 short actions
const MAX_ACTIONS = 120;
const PER_IP = 5; // runs a day from one address
const GRACE = 2 * 3600e3; // a run started before midnight UTC may still post this long after it

interface Row { player: string; name: string; score: number; room: number; died: number; boss: number; created: number }

let ready = false;
async function schema(db: D1) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS descent_runs2 (
      day TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, score INTEGER NOT NULL,
      room INTEGER NOT NULL, died INTEGER NOT NULL, boss INTEGER NOT NULL,
      actions TEXT NOT NULL, created INTEGER NOT NULL, ip TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (day, player)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS descent_runs2_rank ON descent_runs2 (day, score DESC, created)'),
    db.prepare('CREATE INDEX IF NOT EXISTS descent_runs2_ip ON descent_runs2 (day, ip)'),
  ]);
  ready = true;
}

/** Runs count for today, or yesterday within the first two hours after midnight UTC. */
const dayOpen = (day: string, now = Date.now()) => day === dayKey(now) || day === dayKey(now - GRACE);

async function rankOf(db: D1, day: string, sc: number, created: number) {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM descent_runs2 WHERE day = ?1 AND (score > ?2 OR (score = ?2 AND created < ?3))')
    .bind(day, sc, created).first<{ n: number }>();
  return (r?.n ?? 0) + 1;
}

const pub = (r: Row) => ({ score: r.score, room: r.room, died: !!r.died, boss: !!r.boss });
const ROW = 'SELECT player, name, score, room, died, boss, created FROM descent_runs2';

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  const url = new URL(request.url);
  const day = url.searchParams.get('day') ?? dayKey();
  const player = url.searchParams.get('player') ?? '';
  if (!isDayKey(day)) return json({ error: 'bad day' }, 400);
  await schema(env.DB);
  const top = await env.DB.prepare(`${ROW} WHERE day = ?1 ORDER BY score DESC, created LIMIT ${TOP}`).bind(day).all<Row>();
  let me = null;
  if (isPlayerId(player)) {
    const mine = await env.DB.prepare(`${ROW} WHERE day = ?1 AND player = ?2`).bind(day, player).first<Row>();
    if (mine) me = { rank: await rankOf(env.DB, day, mine.score, mine.created), name: mine.name, ...pub(mine) };
  }
  const groups = await env.DB.prepare('SELECT room, died, boss, COUNT(*) AS n FROM descent_runs2 WHERE day = ?1 GROUP BY room, died, boss')
    .bind(day).all<{ room: number; died: number; boss: number; n: number }>();
  const fates = { died: new Array(ROOMS).fill(0), out: new Array(ROOMS).fill(0), boss: 0 };
  let total = 0;
  for (const g of groups.results) {
    const i = Math.max(1, Math.min(ROOMS, g.room)) - 1;
    total += g.n;
    if (g.boss) fates.boss += g.n;
    else if (g.died) fates.died[i] += g.n;
    else fates.out[i] += g.n;
  }
  return json({
    day,
    total,
    me,
    top: top.results.map((r, i) => ({ rank: i + 1, name: r.name, ...pub(r), me: r.player === player })),
    fates,
  });
}

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return json({ error: 'too large' }, 413);
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'too large' }, 413);
    body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  if (!isPlayerId(body.player)) return json({ error: 'bad player' }, 400);
  const name = cleanCallsign(body.name);
  if (!name) return json({ error: 'bad name' }, 400);
  if (!isDayKey(body.day) || !dayOpen(body.day)) return json({ error: 'day closed' }, 409);
  const day = body.day, player = body.player;
  const actions = body.actions;
  if (!Array.isArray(actions) || actions.length > MAX_ACTIONS || !actions.every((a) => typeof a === 'string' && a.length <= 16)) {
    return json({ error: 'bad actions' }, 422);
  }

  const run = replay(day, makeDungeon(day), actions);
  if (run.bad) return json({ error: 'illegal action' }, 422);
  if (!over(run.s)) return json({ error: 'run not finished' }, 422);
  const sc = score(run.s);
  const died = run.s.phase === 'dead' ? 1 : 0;
  const boss = run.s.boss ? 1 : 0;

  await schema(env.DB);
  const mine = () => env.DB.prepare(`${ROW} WHERE day = ?1 AND player = ?2`).bind(day, player).first<Row>();
  let row = await mine();
  let fresh = false;
  const now = Date.now();
  if (!row) {
    const ip = hash((request.headers.get('cf-connecting-ip') ?? '') + '|' + day).toString(36);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM descent_runs2 WHERE day = ?1 AND ip = ?2').bind(day, ip).first<{ n: number }>();
    if ((n?.n ?? 0) >= PER_IP) return json({ error: 'slow down' }, 429);
    // Two posts at once: the first insert wins, the other does nothing and answers with the stored run.
    const added = await env.DB.prepare(`INSERT INTO descent_runs2 (day, player, name, score, room, died, boss, actions, created, ip)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT(day, player) DO NOTHING RETURNING created`)
      .bind(day, player, name, sc, endRoom(run.s), died, boss, JSON.stringify(actions), now, ip).first<{ created: number }>();
    if (added) fresh = true;
    row = await mine();
    if (!row) return json({ error: 'not saved' }, 500);
  }
  // Already played today: the first run stands. Answer with it, so a retry after a lost reply is harmless.
  const players = (await env.DB.prepare('SELECT COUNT(*) AS n FROM descent_runs2 WHERE day = ?1').bind(day).first<{ n: number }>())?.n ?? 0;
  return json({ ok: true, already: !fresh || undefined, rank: await rankOf(env.DB, day, row.score, row.created), score: row.score, players });
}
