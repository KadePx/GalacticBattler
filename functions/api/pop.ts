// Chain Pop daily runs.
//   GET  /api/pop?day=YYYY-MM-DD&player=<id>
//        -> { day, total, top: [{ rank, name, score, me }], me: { rank, score, name } | null,
//             hist: { lo, hi, counts[10] }, dist: [[score, players], ...], firsts: [[x, y, score], ...] }
//        (firsts, everyone's first taps, only once the asker has a run in: no peeking before playing)
//   POST /api/pop { player, name, day, taps: [[x, y] x3] } -> { ok, rank, score, players, already? }
// One run per player per day: the first one counts. The server replays the three taps against the
// day's board (src/chainpop/sim.ts: one pass per tap, cheap) and keeps the score that gives.

import { cleanCallsign, isPlayerId } from '../../src/net/ghostRules';
import { json, type Ctx, type D1 } from '../../src/net/db';
import { dayKey, hash, isDayKey } from '../../src/daily/day';
import { makeBoard, poppedCount, replay } from '../../src/chainpop/sim';

const TOP = 25;
const FIRSTS = 150;
const MAX_BODY = 2_000;
const PER_IP = 5; // runs a day from one address (a household, a café), to stop floods
const GRACE = 2 * 3600e3; // yesterday's board still takes runs this long after midnight UTC

interface Row { player: string; name: string; score: number; taps: string; created: number }

let ready = false;
async function schema(db: D1) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS pop_runs2 (
      day TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, score INTEGER NOT NULL,
      taps TEXT NOT NULL, created INTEGER NOT NULL, ip TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (day, player)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS pop_runs2_rank ON pop_runs2 (day, score, created)'),
    db.prepare('CREATE INDEX IF NOT EXISTS pop_runs2_recent ON pop_runs2 (day, created)'),
    db.prepare('CREATE INDEX IF NOT EXISTS pop_runs2_ip ON pop_runs2 (day, ip)'),
  ]);
  ready = true;
}

/** Runs count for today, or for yesterday in the first hours after midnight UTC (a run started before it). */
const dayOpen = (day: string) => day === dayKey() || (day === dayKey(Date.now() - 864e5) && Date.now() - Date.parse(dayKey() + 'T00:00:00Z') < GRACE);

async function rankOf(db: D1, day: string, score: number, created: number) {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM pop_runs2 WHERE day = ?1 AND (score > ?2 OR (score = ?2 AND created < ?3))')
    .bind(day, score, created).first<{ n: number }>();
  return (r?.n ?? 0) + 1;
}

const count = async (db: D1, day: string) =>
  (await db.prepare('SELECT COUNT(*) AS n FROM pop_runs2 WHERE day = ?1').bind(day).first<{ n: number }>())?.n ?? 0;

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  const url = new URL(request.url);
  const day = url.searchParams.get('day') ?? dayKey();
  const player = url.searchParams.get('player') ?? '';
  if (!isDayKey(day)) return json({ error: 'bad day' }, 400);
  await schema(env.DB);
  const top = await env.DB.prepare(`SELECT player, name, score, created FROM pop_runs2 WHERE day = ?1 ORDER BY score DESC, created LIMIT ${TOP}`)
    .bind(day).all<Row>();
  let me = null;
  if (isPlayerId(player)) {
    const mine = await env.DB.prepare('SELECT * FROM pop_runs2 WHERE day = ?1 AND player = ?2').bind(day, player).first<Row>();
    if (mine) me = { rank: await rankOf(env.DB, day, mine.score, mine.created), score: mine.score, name: mine.name };
  }
  // Everyone's scores, grouped (a board has at most ~120 bubbles, so at most that many rows).
  const dist = (await env.DB.prepare('SELECT score, COUNT(*) AS n FROM pop_runs2 WHERE day = ?1 GROUP BY score ORDER BY score')
    .bind(day).all<{ score: number; n: number }>()).results.map((r) => [r.score, r.n]);
  const total = dist.reduce((s, [, n]) => s + n, 0);
  const lo = dist.length ? dist[0][0] : 0, hi = dist.length ? dist[dist.length - 1][0] : 0;
  const counts = new Array(10).fill(0);
  for (const [sc, n] of dist) counts[hi > lo ? Math.min(9, Math.floor(((sc - lo) * 10) / (hi - lo + 1))) : 9] += n;
  // Where people tapped first, for a heatmap: the latest runs.
  const firsts: number[][] = [];
  if (me) {
    for (const r of (await env.DB.prepare(`SELECT taps, score FROM pop_runs2 WHERE day = ?1 ORDER BY created DESC LIMIT ${FIRSTS}`)
      .bind(day).all<Row>()).results) {
      try { const t = JSON.parse(r.taps); firsts.push([t[0][0], t[0][1], r.score]); } catch { /* skip */ }
    }
  }
  return json({
    day, total, me, hist: { lo, hi, counts }, dist, firsts,
    top: top.results.map((r, i) => ({ rank: i + 1, name: r.name, score: r.score, me: r.player === player })),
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

  const st = replay(makeBoard(day), body.taps);
  if (typeof st === 'string') return json({ error: st }, 422);
  const score = poppedCount(st);

  await schema(env.DB);
  const db = env.DB;
  const mine = () => db.prepare('SELECT * FROM pop_runs2 WHERE day = ?1 AND player = ?2').bind(day, player).first<Row>();
  let row = await mine();
  const now = Date.now();
  let already = !!row;
  if (!row) {
    const ip = hash(`${request.headers.get('cf-connecting-ip') ?? 'local'}|${day}`).toString(36);
    const fromIp = (await db.prepare('SELECT COUNT(*) AS n FROM pop_runs2 WHERE day = ?1 AND ip = ?2').bind(day, ip).first<{ n: number }>())?.n ?? 0;
    if (fromIp >= PER_IP) return json({ error: 'slow down' }, 429);
    // Two posts at once (a retry racing the first): the first insert wins, the other does nothing.
    await db.prepare('INSERT INTO pop_runs2 (day, player, name, score, taps, created, ip) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (day, player) DO NOTHING')
      .bind(day, player, name, score, JSON.stringify(body.taps), now, ip).run();
    row = await mine();
    if (!row) return json({ error: 'not saved' }, 500);
    already = row.created !== now || row.taps !== JSON.stringify(body.taps); // lost a race to another post
  }
  // Already played today: the first run stands. Answer with it, so a retry after a lost reply is harmless.
  return json({ ok: true, ...(already ? { already: true } : {}), rank: await rankOf(db, day, row.score, row.created), score: row.score, players: await count(db, day) });
}
