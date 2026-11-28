-- Hollow Lands: player look prompts (plan Phase F1) and wishes (Phase G1), in the site's D1
-- database galactic-ghosts. The worker also creates these on first use (src/hollowlands/server/asks.ts),
-- so this file is for a deliberate, recorded apply:
--   npx --yes wrangler@4.154.0 d1 migrations apply galactic-ghosts -c workers/hollowlands/wrangler.toml --remote
--
-- Look prompt status: pending | approved | rejected | generated | live, plus two the game sets itself:
--   replaced  the player wrote a newer one before it was reviewed (kept so the daily limit counts it)
--   gone      the colonist died or left, or the world (or the colony) was wiped
-- `life` is one column beyond the plan's F1 table, so a prompt never passes to whoever later gets the same id.
-- Wishes are about the game, not the world: a wipe never touches them.

CREATE TABLE IF NOT EXISTS hl_look_prompts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  world TEXT NOT NULL,
  colony TEXT NOT NULL,
  pawn INTEGER NOT NULL,
  owner TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  sprite TEXT,
  created INTEGER NOT NULL,
  decided INTEGER,
  life TEXT                     -- which colonist beyond their id: '<colony start ms>.<born tick>' (ids are reused when a colony starts again)
);
CREATE INDEX IF NOT EXISTS hl_look_owner ON hl_look_prompts (owner, created);
CREATE INDEX IF NOT EXISTS hl_look_status ON hl_look_prompts (status, created);

CREATE TABLE IF NOT EXISTS hl_wishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  world TEXT NOT NULL,
  colony TEXT,
  pawn INTEGER,
  owner TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'wish',
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  reply TEXT,
  created INTEGER NOT NULL,
  decided INTEGER
);
CREATE INDEX IF NOT EXISTS hl_wishes_status ON hl_wishes (status, created);
CREATE INDEX IF NOT EXISTS hl_wishes_owner ON hl_wishes (owner, created);
