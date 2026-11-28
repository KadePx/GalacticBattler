// What players ask of the game's makers, kept in D1 and never shown to any other player:
//   look prompts  "describe how your colonist looks" (plan Phase F), one per colonist, read by a person
//                 and later drawn as that colonist's own sprite
//   wishes        what they want from the game, bugs, praise (Phase G), answered from the admin tool
// The colony keeper (host.ts) takes look prompts, since it knows who owns which colonist; the region
// keeper (region.ts) takes wishes and serves the admin lists. Both call in here.
//
// The owner is the same public hash claims use (founderHash of the browser's private id). No IPs are kept.
// Limits hold under parallel requests: each insert carries its own limit check in one SQL statement,
// and a keeper takes one request at a time per owner.

import { isClean } from '../../commonworld/shared/text';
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
/** Most look prompts and wishes taken in 24 hours from everyone together, so a flood stays small. */
export const ASK_LIMITS = { looksAll: 200, wishesAll: 500 };
const DAY_MS = 86_400_000;

/** Change the all-player daily caps (the worker sets them from HL_LOOKS_PER_DAY_ALL / HL_WISHES_PER_DAY_ALL when given). */
export function setAskLimits(l: { looksAll?: number; wishesAll?: number }): void {
  if (l.looksAll && l.looksAll > 0) ASK_LIMITS.looksAll = l.looksAll;
  if (l.wishesAll && l.wishesAll > 0) ASK_LIMITS.wishesAll = l.wishesAll;
}

export const WISH_KINDS = ['wish', 'bug', 'praise'] as const;
export const WISH_STATUS = ['new', 'read', 'planned', 'done', 'declined'] as const;
/**
 * pending | approved | rejected | generated | live are the plan's; the game sets two more itself:
 * replaced (a newer prompt took its place before review) and gone (the colonist died or left, or the world
 * or colony was wiped).
 */
export const LOOK_STATUS = ['pending', 'approved', 'rejected', 'generated', 'live', 'replaced', 'gone'] as const;

export interface Out { status: number; body: Record<string, unknown> }
const ok = (body: Record<string, unknown>): Out => ({ status: 200, body: { ok: true, ...body } });
const no = (status: number, error: string, extra: Record<string, unknown> = {}): Out => ({ status, body: { error, ...extra } });
/** A failure with nothing of the cause in it (the cause is logged). */
export const OOPS: Out = { status: 500, body: { error: 'Something went wrong. Try again later.' } };

/** The world a colony belongs to: its id is the world's tag, 'c', and a count (see region.ts). */
export const worldOf = (colony: string): string => colony.slice(0, Math.max(0, colony.lastIndexOf('c')));
/** The world's tag from the region seed, as used at the start of every colony id. */
export const worldTag = (seed: number): string => (seed % 46656).toString(36);
/**
 * Which colonist a prompt is for, beyond their id: when the colony started and when they were born.
 * A colony started again reuses ids; this tells its new people from the old.
 */
export const lifeOf = (colonyCreated: number, born: number): string => `${colonyCreated}.${born}`;

/** How a person check is done for a request: a function to run, 'open' (dev and tests only), or not set up (refuse). */
export type HumanCheck = (() => Promise<boolean>) | 'open' | undefined;

let ready = false;
/** Create the two tables on first use, so a fresh deploy works without running the migration. */
export async function asksSchema(db: D1): Promise<void> {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS hl_look_prompts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, world TEXT NOT NULL, colony TEXT NOT NULL, pawn INTEGER NOT NULL, owner TEXT NOT NULL,
      prompt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', note TEXT, sprite TEXT, created INTEGER NOT NULL, decided INTEGER, life TEXT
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
  // a table made before `life` was added (fails harmlessly once it exists)
  try { await db.prepare('ALTER TABLE hl_look_prompts ADD COLUMN life TEXT').run(); } catch { /* already there */ }
  ready = true;
}

/** Rows a write changed (D1 reports it under meta, node:sqlite directly). */
function changed(r: unknown): number {
  const x = r as { meta?: { changes?: number }; changes?: number | bigint } | null;
  return Number(x?.meta?.changes ?? x?.changes ?? 0);
}

/** One request at a time per owner and kind on this keeper: a burst of parallel requests gets "one moment". */
const busy = new Set<string>();
async function single(key: string, fn: () => Promise<Out>): Promise<Out> {
  if (busy.has(key)) return no(429, 'One moment, the last one is still on its way.');
  busy.add(key);
  try { return await fn(); } finally { busy.delete(key); }
}

// ---------- Words ----------

/** Characters that change how text reads or shows without being seen: C1 controls, zero-width, bidi overrides, fillers. */
const INVISIBLE = /[\u0080-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb]/g;

/**
 * A player's text made plain: line breaks unified (and kept only with `lines`), invisible and control
 * characters dropped, runs of spaces collapsed, trimmed.
 */
export function plain(s: string, lines: boolean): string {
  let t = s.replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(/\t/g, ' ').replace(INVISIBLE, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '');
  if (!lines) return t.replace(/\s+/g, ' ').trim();
  t = t.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
  return t.trim();
}

/** Beyond the shared list: words that have no place in a picture of a colonist. */
const LOOK_BANNED = ['naked', 'nude', 'nudity', 'topless', 'sexy', 'sexual', 'boob', 'breast', 'nipple', 'genital', 'butt', 'lingerie', 'bikini', 'swastika', 'kkk', 'gore'];
/** Ordinary words that contain something on a list. */
const ALLOW = ['cockade', 'cockerel', 'cockle', 'cockatoo', 'cocked', 'cockney', 'cocktail', 'cockpit', 'peacock', 'woodcock', 'gamecock', 'hancock', 'dickens', 'dickon', 'shitake', 'shiitake',
  'therapist', 'scunthorpe', 'butter', 'button', 'buttress', 'buttercup', 'breastplate', 'gorget', 'gorgeous'];
const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
/** Cyrillic and Greek letters that look like Latin ones. */
const LOOKALIKE: Record<string, string> = {
  'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ї': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'ɡ': 'g', 'ӏ': 'l',
  'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ω': 'w', 'ϲ': 'c',
};

/** Capital Greek and Cyrillic look-alikes (looked up before lower-casing: a capital eta is an H, a small one an n). */
const LOOKALIKE_CAP: Record<string, string> = { 'Α': 'a', 'Β': 'b', 'Ε': 'e', 'Ζ': 'z', 'Η': 'h', 'Ι': 'i', 'Κ': 'k', 'Μ': 'm', 'Ν': 'n', 'Ο': 'o', 'Ρ': 'p', 'Τ': 't', 'Υ': 'y', 'Χ': 'x', 'А': 'a', 'В': 'b', 'Е': 'e', 'К': 'k', 'М': 'm', 'Н': 'h', 'О': 'o', 'Р': 'p', 'С': 'c', 'Т': 't', 'Х': 'x', 'І': 'i', 'Ѕ': 's', 'Ј': 'j' };

/** Text folded for matching: compatibility forms and accents undone, look-alike letters and number swaps made Latin. */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u0370-\u03ff\u0400-\u052f]/g, (ch) => LOOKALIKE_CAP[ch] ?? ch).toLowerCase()
    .replace(/[\u0370-\u03ff\u0400-\u052f\u0261]/g, (ch) => LOOKALIKE[ch] ?? ch)
    .replace(/[013457@$!]/g, (ch) => SWAPS[ch]);
}

const badWord = (w: string): boolean => !ALLOW.some((a) => w.includes(a)) && (!isClean(w) || LOOK_BANNED.some((b) => w.startsWith(b)));

/**
 * A basic filter for a look prompt: each word is checked on its own, so "peacock feathers" passes
 * where the name filter (which joins all the letters) would refuse it; letters spelt out with gaps
 * ("n a k e d", "s.w.a.s.t.i.k.a") are joined up and checked too. A person reads every prompt anyway.
 */
export function cleanPrompt(text: string): boolean {
  if (/https?:|www\.|[<>{}\\]/i.test(text)) return false;
  const t = fold(text.replace(INVISIBLE, ''));
  for (const w of t.split(/[^\p{L}]+/u)) if (w && badWord(w)) return false;
  for (const run of t.match(/(?<!\p{L})(?:\p{L}[^\p{L}\n]{1,3}){3,}\p{L}(?!\p{L})/gu) ?? []) {
    const joined = run.replace(/[^\p{L}]/gu, '');
    if (!isClean(joined) || LOOK_BANNED.some((b) => joined.includes(b))) return false;
  }
  return true;
}

/** A player's text, made plain; null when it is not text or outside [min, max] once plain. */
function textIn(s: unknown, min: number, max: number, lines = false): string | null {
  if (typeof s !== 'string' || s.length > max * 8) return null;
  const t = plain(s, lines);
  return t.length >= min && t.length <= max ? t : null;
}

// ---------- Look prompts ----------

interface LookRow { id: number; world: string; colony: string; pawn: number; owner: string; prompt: string; status: string; note: string | null; sprite: string | null; created: number; decided: number | null; life: string | null }

async function count(db: D1, table: 'hl_look_prompts' | 'hl_wishes', owner: string | null, since: number): Promise<number> {
  const r = owner
    ? await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE owner = ? AND created > ?`).bind(owner, since).first<{ n: number }>()
    : await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE created > ?`).bind(since).first<{ n: number }>();
  return r?.n ?? 0;
}

/**
 * The player's latest look prompt for their living colonist (`life` says who that is; null when they
 * have none here), with how many more they may send today.
 */
export async function lookGet(db: D1, colony: string, owner: string, life: string | null, now: number): Promise<Out> {
  await asksSchema(db);
  const row = life
    ? await db.prepare("SELECT id, pawn, prompt, status, note, created, decided FROM hl_look_prompts WHERE owner = ? AND colony = ? AND life = ? AND status NOT IN ('replaced', 'gone') ORDER BY created DESC, id DESC LIMIT 1")
      .bind(owner, colony, life).first<LookRow>()
    : null;
  const used = await count(db, 'hl_look_prompts', owner, now - DAY_MS);
  return ok({ look: row ?? null, left: Math.max(0, LOOKS_PER_DAY - used), max: LOOKS_PER_DAY });
}

const TAKEN = "('approved', 'generated', 'live')";

/**
 * A new look prompt for the player's living colonist `pawn` (born as `life`) in `colony`; the host has checked who
 * they are. One waits for review per colonist: a newer one replaces it. The person check runs after the cheap
 * checks, since it spends the token; the insert re-checks every limit itself, so parallel requests cannot pass them.
 */
export function lookPost(db: D1, o: { colony: string; pawn: number; life: string; owner: string; text: unknown; now: number; human: HumanCheck }): Promise<Out> {
  return single('look:' + o.owner, async () => {
    if (!o.human) return no(503, 'This is not open yet. Try again later.');
    const prompt = textIn(o.text, LOOK_MIN, LOOK_MAX);
    if (!prompt) return no(400, `Write between ${LOOK_MIN} and ${LOOK_MAX} characters.`);
    if (!cleanPrompt(prompt) || /[<>{}\\]/.test(String(o.text))) return no(400, 'Please describe them in other words.');
    await asksSchema(db);
    const why = await lookRefusal(db, o);
    if (why) return why;
    if (o.human !== 'open' && !(await o.human())) return no(403, 'Please complete the check that you are a person.');
    const since = o.now - DAY_MS;
    const res = await db.batch([
      db.prepare(`INSERT INTO hl_look_prompts (world, colony, pawn, owner, prompt, status, created, life)
        SELECT ?, ?, ?, ?, ?, 'pending', ?, ?
        WHERE (SELECT COUNT(*) FROM hl_look_prompts WHERE owner = ? AND created > ?) < ?
          AND (SELECT COUNT(*) FROM hl_look_prompts WHERE created > ?) < ?
          AND NOT EXISTS (SELECT 1 FROM hl_look_prompts WHERE colony = ? AND pawn = ? AND life = ? AND status IN ${TAKEN})`)
        .bind(worldOf(o.colony), o.colony, o.pawn, o.owner, prompt, o.now, o.life, o.owner, since, LOOKS_PER_DAY, since, ASK_LIMITS.looksAll, o.colony, o.pawn, o.life),
      // the one waiting before is replaced, only if the insert above went in (it is then the newest)
      db.prepare(`UPDATE hl_look_prompts SET status = 'replaced', decided = ?
        WHERE colony = ? AND pawn = ? AND owner = ? AND status = 'pending'
          AND id < (SELECT MAX(id) FROM hl_look_prompts WHERE colony = ? AND pawn = ? AND owner = ? AND status = 'pending')`)
        .bind(o.now, o.colony, o.pawn, o.owner, o.colony, o.pawn, o.owner),
    ]) as unknown[];
    if (!changed(res[0])) return (await lookRefusal(db, o)) ?? no(429, 'Please try again in a moment.');
    return lookGet(db, o.colony, o.owner, o.life, o.now);
  });
}

/** Why a look prompt cannot be taken right now, or null. */
async function lookRefusal(db: D1, o: { colony: string; pawn: number; life: string; owner: string; now: number }): Promise<Out | null> {
  const taken = await db.prepare(`SELECT status FROM hl_look_prompts WHERE colony = ? AND pawn = ? AND life = ? AND status IN ${TAKEN} LIMIT 1`)
    .bind(o.colony, o.pawn, o.life).first<{ status: string }>();
  if (taken) return no(409, taken.status === 'live' ? 'They already have their own look. One per colonist.' : 'Their look is already approved and waiting to be drawn.');
  const lastLive = await db.prepare("SELECT decided FROM hl_look_prompts WHERE owner = ? AND status = 'live' AND decided > ? ORDER BY decided DESC LIMIT 1")
    .bind(o.owner, o.now - LOOK_COOLDOWN_MS).first<{ decided: number }>();
  if (lastLive) return no(429, 'One of your colonists got their own look not long ago. Give it a while before asking for another.', { wait: Math.ceil((lastLive.decided + LOOK_COOLDOWN_MS - o.now) / DAY_MS) });
  if ((await count(db, 'hl_look_prompts', o.owner, o.now - DAY_MS)) >= LOOKS_PER_DAY) return no(429, `That is ${LOOKS_PER_DAY} descriptions today. Try again tomorrow.`);
  if ((await count(db, 'hl_look_prompts', null, o.now - DAY_MS)) >= ASK_LIMITS.looksAll) return no(429, 'Lots of descriptions came in today. Please try again tomorrow.');
  return null;
}

/**
 * The world (or one colony) has been wiped: its colonists are gone, so their prompts can never be used.
 * Rows are kept (the record of what was asked, and the daily limit) but marked gone, which hides them from the
 * review list. Throws when the database does: the caller refuses the wipe rather than leave them live.
 */
export async function looksGone(db: D1 | null | undefined, where: { world?: string; colony?: string }, now: number): Promise<void> {
  if (!db) return;
  await asksSchema(db);
  const [col, v] = where.colony ? ['colony', where.colony] : ['world', where.world ?? ''];
  await db.prepare(`UPDATE hl_look_prompts SET status = 'gone', note = COALESCE(note, 'the world ended'), decided = ? WHERE ${col} = ? AND status IN ('pending', 'approved', 'generated', 'live')`).bind(now, v).run();
}

/** Colonists who died or left: their looks are lost with them (F6). */
export async function looksEnded(db: D1, colony: string, who: { pawn: number; life: string; why: string }[], now: number): Promise<void> {
  if (!who.length) return;
  await asksSchema(db);
  await db.batch(who.map((w) => db.prepare("UPDATE hl_look_prompts SET status = 'gone', note = COALESCE(note, ?), decided = ? WHERE colony = ? AND pawn = ? AND (life = ? OR life IS NULL) AND status IN ('pending', 'approved', 'generated', 'live')")
    .bind(w.why, now, colony, w.pawn, w.life)));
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
  const why = typeof note === 'string' ? plain(note, false).slice(0, 200) : null;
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
  const used = await count(db, 'hl_wishes', owner, now - DAY_MS);
  return ok({ wishes: r.results, left: Math.max(0, WISHES_PER_DAY - used), max: WISHES_PER_DAY });
}

export function wishPost(db: D1, o: { world: string; colony: string | null; pawn: number | null; owner: string; kind: unknown; text: unknown; now: number; human: HumanCheck }): Promise<Out> {
  return single('wish:' + o.owner, async () => {
    if (!o.human) return no(503, 'This is not open yet. Try again later.');
    const kind = typeof o.kind === 'string' && (WISH_KINDS as readonly string[]).includes(o.kind) ? o.kind : null;
    if (!kind) return no(400, 'Choose a wish, a bug or praise.');
    const text = textIn(o.text, WISH_MIN, WISH_MAX, true);
    if (!text) return no(400, `Write between ${WISH_MIN} and ${WISH_MAX} characters.`);
    await asksSchema(db);
    const since = o.now - DAY_MS;
    const refusal = async (): Promise<Out | null> => {
      if ((await count(db, 'hl_wishes', o.owner, since)) >= WISHES_PER_DAY) return no(429, `That is ${WISHES_PER_DAY} today, thank you! Try again tomorrow.`);
      if ((await count(db, 'hl_wishes', null, since)) >= ASK_LIMITS.wishesAll) return no(429, 'Lots of wishes came in today. Please try again tomorrow.');
      return null;
    };
    const why = await refusal();
    if (why) return why;
    if (o.human !== 'open' && !(await o.human())) return no(403, 'Please complete the check that you are a person.');
    const res = await db.prepare(`INSERT INTO hl_wishes (world, colony, pawn, owner, kind, text, status, created)
      SELECT ?, ?, ?, ?, ?, ?, 'new', ?
      WHERE (SELECT COUNT(*) FROM hl_wishes WHERE owner = ? AND created > ?) < ?
        AND (SELECT COUNT(*) FROM hl_wishes WHERE created > ?) < ?`)
      .bind(o.world, o.colony, o.pawn, o.owner, kind, text, o.now, o.owner, since, WISHES_PER_DAY, since, ASK_LIMITS.wishesAll).run();
    if (!changed(res)) return (await refusal()) ?? no(429, 'Please try again in a moment.');
    return wishGet(db, o.owner, o.now);
  });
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
