// Orbit Golf daily rounds.
//   GET  /api/orbit?day=YYYY-MM-DD&player=<id>&trails=1&upto=N
//        -> { day, total, top: [{ rank, name, total, holes, me }], me: { rank, total, holes, name, below, tied } | null,
//             dist: [[total, count], ...], firsts?: [[x, y] | null per hole][], trails?: [{ name, shots, me }] }
//        (with trails=1: `firsts` is where each of up to MAX_TRAILS rounds' first shot on each hole came to rest,
//        for the hint dots; `trails`, the rounds' shots on holes before N (the holes you have finished; all of
//        them once your round is in), the best first plus yours. Copying a round still takes a round of your
//        own first; the per-network cap is the real limit on that. below = rounds yours beats, tied =
//        rounds with your total, yours included; par is the client's to work out, from the same sim.ts)
//   POST /api/orbit { player, name, day, shots } -> { ok, rank, total, strokes, players, already? }
// One round per player per day: the first finished round counts. The server replays every shot against
// the day's holes (src/orbitgolf/sim.ts) and keeps the strokes that replay gives, not what the client says.
// The table is orbit_rounds3: the rules changed under orbit_rounds2's rounds (a ball resting off the field
// is now lost), and rows gained the network hash and the first-shot rests.

import { cleanCallsign, isPlayerId } from '../../src/net/ghostRules';
import { json, type Ctx, type D1 } from '../../src/net/db';
import { dayKey, hash, isDayKey } from '../../src/daily/day';
import { HOLES, makeHoles, replayRound } from '../../src/orbitgolf/sim';

const TOP = 25;
const MAX_TRAILS = 40;
const MAX_BODY = 8_000; // 5 holes x 8 shots x two short numbers fits easily
const PER_IP = 5; // rounds a day from one network address

interface Row { player: string; name: string; total: number; holes: string; shots: string; firsts: string; created: number }

let ready = false;
async function schema(db: D1) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS orbit_rounds3 (
      day TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, total INTEGER NOT NULL,
      holes TEXT NOT NULL, shots TEXT NOT NULL, firsts TEXT NOT NULL, ip TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY (day, player)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS orbit_rounds3_rank ON orbit_rounds3 (day, total, created)'),
    db.prepare('CREATE INDEX IF NOT EXISTS orbit_rounds3_ip ON orbit_rounds3 (day, ip)'),
  ]);
  ready = true;
}

/** Rounds count for today, or for yesterday in the first two hours after midnight UTC (a round started late). */
const dayOpen = (day: string) => day === dayKey() || (day === dayKey(Date.now() - 864e5) && Date.now() % 864e5 < 2 * 36e5);

async function rankOf(db: D1, day: string, total: number, created: number) {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM orbit_rounds3 WHERE day = ?1 AND (total < ?2 OR (total = ?2 AND created < ?3))')
    .bind(day, total, created).first<{ n: number }>();
  return (r?.n ?? 0) + 1;
}

const count = async (db: D1, day: string) =>
  (await db.prepare('SELECT COUNT(*) AS n FROM orbit_rounds3 WHERE day = ?1').bind(day).first<{ n: number }>())?.n ?? 0;

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  const url = new URL(request.url);
  const day = url.searchParams.get('day') ?? dayKey();
  const player = url.searchParams.get('player') ?? '';
  if (!isDayKey(day)) return json({ error: 'bad day' }, 400);
  await schema(env.DB);
  const top = await env.DB.prepare(`SELECT player, name, total, holes, created FROM orbit_rounds3 WHERE day = ?1 ORDER BY total, created LIMIT ${TOP}`)
    .bind(day).all<Row>();
  let me: { rank: number; total: number; holes: number[]; name: string; below: number; tied: number } | null = null;
  let mine: Row | null = null;
  if (isPlayerId(player)) {
    mine = await env.DB.prepare('SELECT * FROM orbit_rounds3 WHERE day = ?1 AND player = ?2').bind(day, player).first<Row>();
    if (mine) me = { rank: await rankOf(env.DB, day, mine.total, mine.created), total: mine.total, holes: JSON.parse(mine.holes), name: mine.name, below: 0, tied: 0 };
  }
  // Everyone's totals, for the bar chart, how many you beat, and how many played.
  const dist = await env.DB.prepare('SELECT total, COUNT(*) AS n FROM orbit_rounds3 WHERE day = ?1 GROUP BY total ORDER BY total')
    .bind(day).all<{ total: number; n: number }>();
  let total = 0;
  for (const d of dist.results) {
    total += d.n;
    if (me && mine) {
      if (d.total > mine.total) me.below += d.n;
      else if (d.total === mine.total) me.tied += d.n;
    }
  }
  const out: Record<string, unknown> = {
    day,
    total,
    me,
    dist: dist.results.map((d) => [d.total, d.n]),
    top: top.results.map((r, i) => ({ rank: i + 1, name: r.name, total: r.total, holes: JSON.parse(r.holes), me: r.player === player })),
  };
  if (url.searchParams.get('trails') === '1') {
    const n = Number(url.searchParams.get('upto') ?? 0);
    const upto = mine ? HOLES : Number.isInteger(n) && n > 0 ? Math.min(HOLES, n) : 0;
    const rows = await env.DB.prepare(`SELECT player, name, ${upto ? 'shots, ' : ''}firsts FROM orbit_rounds3 WHERE day = ?1 ORDER BY total, created LIMIT ${MAX_TRAILS}`)
      .bind(day).all<Row>();
    out.firsts = rows.results.filter((r) => r.player !== player).map((r) => JSON.parse(r.firsts));
    if (upto) {
      const cut = (shots: string) => (JSON.parse(shots) as unknown[]).slice(0, upto);
      const trails = rows.results.map((r) => ({ name: r.name, shots: cut(r.shots), me: r.player === player }));
      if (mine && !trails.some((t) => t.me)) trails.push({ name: mine.name, shots: cut(mine.shots), me: true });
      out.trails = trails;
    }
  }
  return json(out);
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

  const holes = makeHoles(day, false); // par isn't needed here, only the rules
  const result = replayRound(holes, body.shots, { paths: true });
  if (typeof result === 'string') return json({ error: result }, 422);
  if (result.strokes.length !== HOLES) return json({ error: 'round not finished' }, 422);
  const total = result.strokes.reduce((a, b) => a + b, 0);
  // Where the first shot on each hole came to rest (null if it went in or was lost): the hint dots.
  const firsts = result.paths.map((sh, i) => {
    const p = sh[0][sh[0].length - 1];
    return result.ends[i][0] === 'rest' ? [Math.round(p.x), Math.round(p.y)] : null;
  });

  await schema(env.DB);
  const answer = async (row: Row, already: boolean) => json({
    ok: true, ...(already ? { already: true } : {}), rank: await rankOf(env.DB, day, row.total, row.created),
    total: row.total, strokes: JSON.parse(row.holes), players: await count(env.DB, day),
  });
  const find = () => env.DB.prepare('SELECT * FROM orbit_rounds3 WHERE day = ?1 AND player = ?2').bind(day, player).first<Row>();
  // Already played today: the first round stands. Answer with it, so a retry after a lost reply is harmless.
  const old = await find();
  if (old) return answer(old, true);
  const ip = String(hash(`${request.headers.get('cf-connecting-ip') ?? 'local'}:${day}`) % 1e8);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM orbit_rounds3 WHERE day = ?1 AND ip = ?2').bind(day, ip).first<{ n: number }>();
  if ((n?.n ?? 0) >= PER_IP) return json({ error: 'slow down' }, 429);
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO orbit_rounds3 (day, player, name, total, holes, shots, firsts, ip, created)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT (day, player) DO NOTHING`)
    .bind(day, player, name, total, JSON.stringify(result.strokes), JSON.stringify(body.shots), JSON.stringify(firsts), ip, now).run();
  // Two posts at once: only one insert lands, and both answer with that row.
  const row = await find();
  if (!row) return json({ error: 'not saved' }, 500);
  return answer(row, row.created !== now);
}
