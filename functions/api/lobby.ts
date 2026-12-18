// Brawlbox lobbies: a mailbox that lets browsers find each other. The game itself is peer to peer
// (WebRTC); this only carries the two connection handshakes per player (an offer to the host, the
// host's answer back) and remembers which room codes are open.
//   POST /api/lobby { op: 'open', key }                     -> { room }           (host: a new room code)
//   POST /api/lobby { op: 'send', room, from, to, body, key? } -> { ok }          (to 'host', or host to a player)
//   POST /api/lobby { op: 'poll', room, me, after, key? }   -> { msgs: [{ id, from, body }] }
//   POST /api/lobby { op: 'close', room, key }              -> { ok }
// `key` is a secret the host made up when it opened the room: only its holder may read the host's mail.

import { json, readBody, type Ctx, type D1 } from '../../src/net/db';

const ROOM_TTL = 6 * 3600_000; // a room nobody has polled for this long is gone
const MSG_TTL = 120_000;
const MAX_MSG = 12_000;
const MAX_PENDING = 80;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

let ready = false;
async function schema(db: D1) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS lobby_rooms (room TEXT PRIMARY KEY, key TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS lobby_msgs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, dest TEXT NOT NULL, src TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS lobby_msgs_dest ON lobby_msgs (room, dest, id)'),
  ]);
  ready = true;
}

const isRoom = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{4}$/.test(v);
const isPeer = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{4,16}$/.test(v);
const isKey = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{16,40}$/.test(v);

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  const b = await readBody(request);
  if (b instanceof Response) return b;
  const db = env.DB, now = Date.now();
  await schema(db);

  if (b.op === 'open') {
    if (!isKey(b.key)) return json({ error: 'bad key' }, 400);
    await db.prepare('DELETE FROM lobby_rooms WHERE seen < ?1').bind(now - ROOM_TTL).run();
    await db.prepare('DELETE FROM lobby_msgs WHERE created < ?1').bind(now - MSG_TTL).run();
    for (let i = 0; i < 12; i++) {
      const rnd = crypto.getRandomValues(new Uint8Array(4));
      const room = [...rnd].map((v) => LETTERS[v % LETTERS.length]).join('');
      const taken = await db.prepare('SELECT room FROM lobby_rooms WHERE room = ?1').bind(room).first();
      if (taken) continue;
      await db.prepare('INSERT INTO lobby_rooms (room, key, created, seen) VALUES (?1, ?2, ?3, ?3)').bind(room, b.key, now).run();
      return json({ room });
    }
    return json({ error: 'busy' }, 503);
  }

  if (!isRoom(b.room)) return json({ error: 'bad room' }, 400);
  const room = await db.prepare('SELECT key FROM lobby_rooms WHERE room = ?1 AND seen > ?2').bind(b.room, now - ROOM_TTL).first<{ key: string }>();
  if (!room) return json({ error: 'no such lobby' }, 404);
  const isHost = b.key === room.key;

  if (b.op === 'close') {
    if (!isHost) return json({ error: 'not the host' }, 403);
    await db.batch([db.prepare('DELETE FROM lobby_rooms WHERE room = ?1').bind(b.room), db.prepare('DELETE FROM lobby_msgs WHERE room = ?1').bind(b.room)]);
    return json({ ok: true });
  }

  if (b.op === 'send') {
    const from = isHost ? 'host' : b.from, to = b.to;
    if (!isPeer(from) || !isPeer(to) || (from === 'host' && !isHost)) return json({ error: 'bad peer' }, 400);
    if (!isHost && to !== 'host') return json({ error: 'players write to the host' }, 403);
    if (typeof b.body !== 'string' || b.body.length > MAX_MSG) return json({ error: 'bad body' }, 400);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM lobby_msgs WHERE room = ?1 AND created > ?2').bind(b.room, now - MSG_TTL).first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_PENDING) return json({ error: 'slow down' }, 429);
    await db.prepare('INSERT INTO lobby_msgs (room, dest, src, body, created) VALUES (?1, ?2, ?3, ?4, ?5)').bind(b.room, to, from, b.body, now).run();
    return json({ ok: true });
  }

  if (b.op === 'poll') {
    const me = isHost ? 'host' : b.me;
    if (!isPeer(me) || (me === 'host' && !isHost)) return json({ error: 'bad peer' }, 400);
    const after = Number(b.after) || 0;
    if (isHost) await db.prepare('UPDATE lobby_rooms SET seen = ?2 WHERE room = ?1').bind(b.room, now).run();
    const rows = await db.prepare('SELECT id, src, body FROM lobby_msgs WHERE room = ?1 AND dest = ?2 AND id > ?3 AND created > ?4 ORDER BY id LIMIT 20')
      .bind(b.room, me, after, now - MSG_TTL).all<{ id: number; src: string; body: string }>();
    return json({ msgs: rows.results.map((r) => ({ id: r.id, from: r.src, body: r.body })) });
  }
  return json({ error: 'bad op' }, 400);
}
