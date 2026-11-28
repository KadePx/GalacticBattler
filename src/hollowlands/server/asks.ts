// What players ask of the game's makers, kept in D1 and never shown to any other player:
//   look prompts  "describe how your colonist looks" (plan Phase F), one per colonist, read by a person
//                 and later drawn as that colonist's own sprite
//   wishes        what they want from the game, bugs, praise (Phase G), answered from the admin tool
// The colony keeper (host.ts) takes look prompts, since it knows who owns which colonist; the region
// keeper (region.ts) takes wishes and serves the admin lists. Both call in here.
//
// The owner is the same public hash claims use (founderHash of the browser's private id). No IPs are kept.

import { isClean, tidy } from '../../commonworld/shared/text';
import type { D1 } from '../../net/db';

export const LOOK_MIN = 10;
export const LOOK_MAX = 240;
export const LOOKS_PER_DAY = 3;
export const WISH_MIN = 10;
export const WISH_MAX = 600;
export const WISHES_PER_DAY = 5;
export const REPLY_MAX = 600;
/** After one of their colonists gets a custom look, a player waits this long before asking for another (F7). */
export const LOOK_COOLDOWN_MS = 14 * 86_400_000;
/** Approved prompts waiting for an art run before the admin tool asks for --force (F7 batch cap). */
export const LOOK_BATCH = 20;
const DAY_MS = 86_400_000;

export const WISH_KINDS = ['wish', 'bug', 'praise'] as const;
export const WISH_STATUS = ['new', 'read', 'planned', 'done', 'declined'] as const;
/**
 * pending | approved | rejected | generated | live are the plan's; the game sets two more itself:
 * replaced (a newer prompt took its place before review) and gone (the world or colony was wiped).
 */
export const LOOK_STATUS = ['pending', 'approved', 'rejected', 'generated', 'live', 'replaced', 'gone'] as const;

export interface Out { status: number; body: Record<string, unknown> }
const ok = (body: Record<string, unknown>): Out => ({ status: 200, body: { ok: true, ...body } });
const no = (status: number, error: string, extra: Record<string, unknown> = {}): Out => ({ status, body: { error, ...extra } });

/** The world a colony belongs to: its id is the world's tag, 'c', and a count (see region.ts). */
export const worldOf = (colony: string): string => colony.slice(0, Math.max(0, colony.lastIndexOf('c')));
/** The world's tag from the region seed, as used at the start of every colony id. */
export const worldTag = (seed: number): string => (seed % 46656).toString(36);

let ready = false;
/** Create the two tables on first use, so a fresh deploy works without running the migration. */
export async function asksSchema(db: D1): Promise<void> {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS hl_look_prompts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, world TEXT NOT NULL, colony TEXT NOT NULL, pawn INTEGER NOT NULL, owner TEXT NOT NULL,
      prompt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', note TEXT, sprite TEXT, created INTEGER NOT NULL, decided INTEGER
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS hl_look_owner ON hl_look_prompts (owner, created)'),
    db.prepare('CREATE INDEX IF NOT EXISTS hl_look_status ON hl_look_prompts (status, created)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS hl_wishes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, world TEXT NOT NULL, colony TEXT, pawn INTEGER, owner TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'wish', text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', reply TEXT, created INTEGER NOT NULL, decided INTEGER
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS hl_wishes_status ON hl_wishes (status, created)'),
    db.prepare('CREATE INDEX IF NOT EXISTS hl_wishes_owner ON hl_wishes (owner, created)'),
  ]);
  ready = true;
}

// ---------- Words ----------

/** Beyond the shared list: words that have no place in a picture of a colonist. */
const LOOK_BANNED = ['naked', 'nude', 'nudity', 'topless', 'sexy', 'sexual', 'boob', 'breast', 'nipple', 'genital', 'butt', 'lingerie', 'bikini', 'swastika', 'kkk', 'gore'];
/** Ordinary words that contain something on a list. */
const ALLOW = ['cockade', 'cockerel', 'cockle', 'cockatoo', 'cocked', 'cockney', 'cocktail', 'cockpit', 'peacock', 'woodcock', 'gamecock', 'hancock', 'dickens', 'dickon', 'shitake', 'shiitake',
  'therapist', 'scunthorpe', 'butter', 'button', 'buttress', 'buttercup', 'breastplate', 'gorget', 'gorgeous'];
const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

/**
 * A basic filter for a look prompt: each word is checked on its own, so "peacock feathers" passes
 * where the name filter (which joins all the letters) would refuse it. A person reads every prompt anyway.
 */
export function cleanPrompt(text: string): boolean {
  const words = text.toLowerCase().replace(/[013457@$!]/g, (ch) => SWAPS[ch]).split(/[^\p{L}]+/u).filter(Boolean);
  for (const w of words) {
    if (ALLOW.some((a) => w.includes(a))) continue;
    if (!isClean(w)) return false;
    if (LOOK_BANNED.some((b) => w.startsWith(b))) return false;
  }
  // l e t t e r s spelt out with gaps
  const spaced = text.match(/(?:\b\p{L}\b[\s.\-_]*){4,}/gu);
  if (spaced && spaced.some((s) => !isClean(s))) return false;
  return !/https?:|www\.|<|>/i.test(text);
}

/** Trim and collapse a player's text (keeping line breaks with `lines`); null when it is outside [min, max] once tidied. */
function textIn(s: unknown, min: number, max: number, lines = false): string | null {
  if (typeof s !== 'string') return null;
  const t = lines
    ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    : tidy(s.replace(/\s+/g, ' '), max + 1);
  return t.length >= min && t.length <= max ? t : null;
}

// ---------- Look prompts ----------

interface LookRow { id: number; world: string; colony: string; pawn: number; owner: string; prompt: string; status: string; note: string | null; sprite: string | null; created: number; decided: number | null }

async function countSince(db: D1, table: 'hl_look_prompts' | 'hl_wishes', owner: string, since: number): Promise<number> {
  const r = await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE owner = ? AND created > ?`).bind(owner, since).first<{ n: number }>();
  return r?.n ?? 0;
}

/** The player's latest look prompt in this colony (any colonist of theirs), with how many they may still send today. */
export async function lookGet(db: D1, colony: string, owner: string, now: number): Promise<Out> {
  await asksSchema(db);
  const row = await db.prepare("SELECT id, pawn, prompt, status, note, created, decided FROM hl_look_prompts WHERE owner = ? AND colony = ? AND status NOT IN ('replaced', 'gone') ORDER BY created DESC, id DESC LIMIT 1")
    .bind(owner, colony).first<LookRow>();
  const used = await countSince(db, 'hl_look_prompts', owner, now - DAY_MS);
  return ok({ look: row ?? null, left: Math.max(0, LOOKS_PER_DAY - used), max: LOOKS_PER_DAY });
}

/**
 * A new look prompt for the player's living colonist `pawn` in `colony` (the host has checked who they are).
 * One waits for review per colonist: a newer one replaces it. `human` runs the Turnstile check last, since it spends the token.
 */
export async function lookPost(db: D1, o: { colony: string; pawn: number; owner: string; text: unknown; now: number; human?: () => Promise<boolean> }): Promise<Out> {
  const prompt = textIn(o.text, LOOK_MIN, LOOK_MAX);
  if (!prompt) return no(400, `Write between ${LOOK_MIN} and ${LOOK_MAX} characters.`);
  if (!cleanPrompt(prompt)) return no(400, 'Please describe them in other words.');
  await asksSchema(db);
  const taken = await db.prepare("SELECT status FROM hl_look_prompts WHERE colony = ? AND pawn = ? AND owner = ? AND status IN ('approved', 'generated', 'live') LIMIT 1")
    .bind(o.colony, o.pawn, o.owner).first<{ status: string }>();
  if (taken) return no(409, taken.status === 'live' ? 'They already have their own look. One per colonist.' : 'Their look is already approved and waiting to be drawn.');
  const lastLive = await db.prepare("SELECT decided FROM hl_look_prompts WHERE owner = ? AND status = 'live' AND decided > ? ORDER BY decided DESC LIMIT 1")
    .bind(o.owner, o.now - LOOK_COOLDOWN_MS).first<{ decided: number }>();
  if (lastLive) return no(429, 'One of your colonists got their own look not long ago. Give it a while before asking for another.', { wait: Math.ceil((lastLive.decided + LOOK_COOLDOWN_MS - o.now) / DAY_MS) });
  if ((await countSince(db, 'hl_look_prompts', o.owner, o.now - DAY_MS)) >= LOOKS_PER_DAY) return no(429, `That is ${LOOKS_PER_DAY} descriptions today. Try again tomorrow.`);
  if (o.human && !(await o.human())) return no(403, 'Please complete the check that you are a person.');
  await db.batch([
    db.prepare("UPDATE hl_look_prompts SET status = 'replaced', decided = ? WHERE colony = ? AND pawn = ? AND owner = ? AND status = 'pending'").bind(o.now, o.colony, o.pawn, o.owner),
    db.prepare('INSERT INTO hl_look_prompts (world, colony, pawn, owner, prompt, status, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(worldOf(o.colony), o.colony, o.pawn, o.owner, prompt, 'pending', o.now),
  ]);
  return lookGet(db, o.colony, o.owner, o.now);
}

/**
 * The world (or one colony) has been wiped: its colonists are gone, so their prompts can never be used.
 * Rows are kept (the record of what was asked, and the daily limit) but marked gone, which hides them from the review list.
 */
export async function looksGone(db: D1 | null | undefined, where: { world?: string; colony?: string }, now: number): Promise<void> {
  if (!db) return;
  await asksSchema(db);
  const [col, v] = where.colony ? ['colony', where.colony] : ['world', where.world ?? ''];
  await db.prepare(`UPDATE hl_look_prompts SET status = 'gone', note = COALESCE(note, 'the world ended'), decided = ? WHERE ${col} = ? AND status IN ('pending', 'approved', 'generated', 'live')`).bind(now, v).run();
}

/** Admin: prompts to review (pending in this world), or every prompt with `all`. */
export async function looksList(db: D1, world: string, all: boolean): Promise<LookRow[]> {
  await asksSchema(db);
  const r = all
    ? await db.prepare('SELECT * FROM hl_look_prompts ORDER BY created DESC LIMIT 500').all<LookRow>()
    : await db.prepare("SELECT * FROM hl_look_prompts WHERE status = 'pending' AND world = ? ORDER BY created LIMIT 500").bind(world).all<LookRow>();
  return r.results;
}

/** Admin: approve or reject a prompt (a reason is shown to the player when rejected). */
export async function lookDecide(db: D1, id: number, status: string, note: string | null, now: number, force = false): Promise<Out> {
  await asksSchema(db);
  if (status !== 'approved' && status !== 'rejected') return no(400, 'status must be approved or rejected');
  const row = await db.prepare('SELECT * FROM hl_look_prompts WHERE id = ?').bind(id).first<LookRow>();
  if (!row) return no(404, 'no such prompt');
  if (!['pending', 'approved', 'rejected'].includes(row.status)) return no(409, `that prompt is ${row.status}`);
  const why = note ? tidy(note, 200) : null;
  if (status === 'rejected' && !why) return no(400, 'give a reason: it is shown to the player');
  if (status === 'approved' && row.status !== 'approved' && !force) {
    const q = await db.prepare("SELECT COUNT(*) AS n FROM hl_look_prompts WHERE status = 'approved'").first<{ n: number }>();
    if ((q?.n ?? 0) >= LOOK_BATCH) return no(409, `${q?.n} approved prompts already wait for an art run (batch cap ${LOOK_BATCH}); add --force to approve anyway`);
  }
  await db.prepare('UPDATE hl_look_prompts SET status = ?, note = ?, decided = ? WHERE id = ?').bind(status, status === 'rejected' ? why : null, now, id).run();
  return ok({ id, status, note: status === 'rejected' ? why : null });
}

// ---------- Wishes ----------

interface WishRow { id: number; world: string; colony: string | null; pawn: number | null; owner: string; kind: string; text: string; status: string; reply: string | null; created: number; decided: number | null }

/** The player's own wishes, newest first, with what became of them. */
export async function wishGet(db: D1, owner: string, now: number): Promise<Out> {
  await asksSchema(db);
  const r = await db.prepare('SELECT id, kind, text, status, reply, created, decided FROM hl_wishes WHERE owner = ? ORDER BY created DESC, id DESC LIMIT 50').bind(owner).all<WishRow>();
  const used = await countSince(db, 'hl_wishes', owner, now - DAY_MS);
  return ok({ wishes: r.results, left: Math.max(0, WISHES_PER_DAY - used), max: WISHES_PER_DAY });
}

export async function wishPost(db: D1, o: { world: string; colony: string | null; pawn: number | null; owner: string; kind: unknown; text: unknown; now: number; human?: () => Promise<boolean> }): Promise<Out> {
  const kind = typeof o.kind === 'string' && (WISH_KINDS as readonly string[]).includes(o.kind) ? o.kind : null;
  if (!kind) return no(400, 'Choose a wish, a bug or praise.');
  const text = textIn(o.text, WISH_MIN, WISH_MAX, true);
  if (!text) return no(400, `Write between ${WISH_MIN} and ${WISH_MAX} characters.`);
  await asksSchema(db);
  if ((await countSince(db, 'hl_wishes', o.owner, o.now - DAY_MS)) >= WISHES_PER_DAY) return no(429, `That is ${WISHES_PER_DAY} today, thank you! Try again tomorrow.`);
  if (o.human && !(await o.human())) return no(403, 'Please complete the check that you are a person.');
  await db.prepare('INSERT INTO hl_wishes (world, colony, pawn, owner, kind, text, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(o.world, o.colony, o.pawn, o.owner, kind, text, 'new', o.now).run();
  return wishGet(db, o.owner, o.now);
}

/** Admin: wishes with this status ('new' by default), or every one with 'all' (oldest first for 'new', newest first otherwise). */
export async function wishesList(db: D1, status: string): Promise<WishRow[]> {
  await asksSchema(db);
  if (status === 'all') return (await db.prepare('SELECT * FROM hl_wishes ORDER BY created DESC, id DESC LIMIT 5000').all<WishRow>()).results;
  if (!(WISH_STATUS as readonly string[]).includes(status)) return [];
  return (await db.prepare('SELECT * FROM hl_wishes WHERE status = ? ORDER BY created LIMIT 1000').bind(status).all<WishRow>()).results;
}

/** Admin: set a wish's status, and optionally a reply the player sees (an empty reply clears it; none leaves it). */
export async function wishMark(db: D1, id: number, status: string, reply: unknown, now: number): Promise<Out> {
  await asksSchema(db);
  if (!(WISH_STATUS as readonly string[]).includes(status)) return no(400, `status must be one of ${WISH_STATUS.join(', ')}`);
  const row = await db.prepare('SELECT id FROM hl_wishes WHERE id = ?').bind(id).first<{ id: number }>();
  if (!row) return no(404, 'no such wish');
  if (typeof reply === 'string') {
    const r = textIn(reply, 0, REPLY_MAX, true);
    if (r === null) return no(400, `a reply is at most ${REPLY_MAX} characters`);
    await db.prepare('UPDATE hl_wishes SET status = ?, reply = ?, decided = ? WHERE id = ?').bind(status, r || null, now, id).run();
  } else await db.prepare('UPDATE hl_wishes SET status = ?, decided = ? WHERE id = ?').bind(status, now, id).run();
  return ok({ id, status });
}
