// Orbit Golf daily rounds.
//   GET  /api/orbit?day=YYYY-MM-DD&player=<id>&trails=1
//        -> { day, total, top: [{ rank, name, total, holes, me }], me: { rank, total, holes, name, below, tied } | null,
//             dist: [[total, count], ...], trails?: [{ name, shots, me }] }
//        (trails = up to MAX_TRAILS rounds' shots, the best first, plus yours; below = rounds yours beats, tied =
//        rounds with your total, yours included; par is the client's to work out, from the same sim.ts)
//   POST /api/orbit { player, name, day, shots } -> { ok, rank, total, strokes, players }
// One round per player per day: the first finished round counts. The server replays every shot against
// the day's holes (src/orbitgolf/sim.ts) and keeps the strokes that replay gives, not what the client says.
// The table is orbit_rounds2: the physics changed under the first table's rounds, so those can't be replayed.

import { cleanCallsign, isPlayerId } from '../../src/net/ghostRules';
import { json, type Ctx, type D1 } from '../../src/net/db';
import { dayKey, isDayKey } from '../../src/daily/day';
import { HOLES, makeHoles, replayRound } from '../../src/orbitgolf/sim';

const TOP = 25;
const MAX_TRAILS = 80;
const MAX_BODY = 8_000; // 5 holes x 8 shots x two short numbers fits easily

interface Row { player: string; name: string; total: number; holes: string; shots: string; created: number }

let ready = false;
async function schema(db: D1) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS orbit_rounds2 (
      day TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, total INTEGER NOT NULL,
      holes TEXT NOT NULL, shots TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY (day, player)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS orbit_rounds2_rank ON orbit_rounds2 (day, total, created)'),
  ]);
  ready = true;
}

/** Rounds count for today, or yesterday (one started before midnight UTC). */
const dayOpen = (day: string) => day === dayKey() || day === dayKey(Date.now() - 864e5);

async function rankOf(db: D1, day: string, total: number, created: number) {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM orbit_rounds2 WHERE day = ?1 AND (total < ?2 OR (total = ?2 AND created < ?3))')
    .bind(day, total, created).first<{ n: number }>();
  return (r?.n ?? 0) + 1;
}

const count = async (db: D1, day: string) =>
  (await db.prepare('SELECT COUNT(*) AS n FROM orbit_rounds2 WHERE day = ?1').bind(day).first<{ n: number }>())?.n ?? 0;

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  const url = new URL(request.url);
  const day = url.searchParams.get('day') ?? dayKey();
  const player = url.searchParams.get('player') ?? '';
  if (!isDayKey(day)) return json({ error: 'bad day' }, 400);
  await schema(env.DB);
  const top = await env.DB.prepare(`SELECT player, name, total, holes, created FROM orbit_rounds2 WHERE day = ?1 ORDER BY total, created LIMIT ${TOP}`)
    .bind(day).all<Row>();
  let me: { rank: number; total: number; holes: number[]; name: string; below: number; tied: number } | null = null;
  let mine: Row | null = null;
  if (isPlayerId(player)) {
    mine = await env.DB.prepare('SELECT * FROM orbit_rounds2 WHERE day = ?1 AND player = ?2').bind(day, player).first<Row>();
    if (mine) me = { rank: await rankOf(env.DB, day, mine.total, mine.created), total: mine.total, holes: JSON.parse(mine.holes), name: mine.name, below: 0, tied: 0 };
  }
  // Everyone's totals, for the bar chart (and how many you beat).
  const dist = await env.DB.prepare('SELECT total, COUNT(*) AS n FROM orbit_rounds2 WHERE day = ?1 GROUP BY total ORDER BY total')
    .bind(day).all<{ total: number; n: number }>();
  if (me && mine) {
    for (const d of dist.results) {
      if (d.total > mine.total) me.below += d.n;
      else if (d.total === mine.total) me.tied += d.n;
    }
  }
  const out: Record<string, unknown> = {
    day,
    total: await count(env.DB, day),
    me,
    dist: dist.results.map((d) => [d.total, d.n]),
    top: top.results.map((r, i) => ({ rank: i + 1, name: r.name, total: r.total, holes: JSON.parse(r.holes), me: r.player === player })),
  };
  if (url.searchParams.get('trails') === '1') {
    const rows = await env.DB.prepare(`SELECT player, name, shots FROM orbit_rounds2 WHERE day = ?1 ORDER BY total, created LIMIT ${MAX_TRAILS}`)
      .bind(day).all<Row>();
    const trails = rows.results.map((r) => ({ name: r.name, shots: JSON.parse(r.shots), me: r.player === player }));
    if (mine && !trails.some((t) => t.me)) trails.push({ name: mine.name, shots: JSON.parse(mine.shots), me: true });
    out.trails = trails;
  }
  return json(out);
}

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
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

  const holes = makeHoles(day, false); // par isn't needed here, only the rules
  const result = replayRound(holes, body.shots);
  if (typeof result === 'string') return json({ error: result }, 422);
  if (result.strokes.length !== HOLES) return json({ error: 'round not finished' }, 422);
  const total = result.strokes.reduce((a, b) => a + b, 0);

  await schema(env.DB);
  const old = await env.DB.prepare('SELECT * FROM orbit_rounds2 WHERE day = ?1 AND player = ?2').bind(day, player).first<Row>();
  if (old) {
    // Already played today: the first round stands. Answer with it, so a retry after a lost reply is harmless.
    return json({ ok: true, already: true, rank: await rankOf(env.DB, day, old.total, old.created), total: old.total, strokes: JSON.parse(old.holes), players: await count(env.DB, day) });
  }
  const now = Date.now();
  await env.DB.prepare('INSERT INTO orbit_rounds2 (day, player, name, total, holes, shots, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(day, player, name, total, JSON.stringify(result.strokes), JSON.stringify(body.shots), now).run();
  return json({ ok: true, rank: await rankOf(env.DB, day, total, now), total, strokes: result.strokes, players: await count(env.DB, day) });
}
