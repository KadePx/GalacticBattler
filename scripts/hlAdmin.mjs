// Owner tools for the live Hollow Lands world.
//   npm run hl:admin -- region                      list the colonies
//   npm run hl:admin -- status <colony>             a colony's state
//   npm run hl:admin -- raid <colony> <kind> [n]    send trouble (bandit, slaver, orc, wolf, ghoul, troll, boar)
//   npm run hl:admin -- rename <colony> pawn <id> "<first>" ["<family>"]   put a colonist's name right
//   npm run hl:admin -- rename <colony> pet <animal id> "<name>"           put a pet's name right
//   npm run hl:admin -- pet <colony> <pawn id> <dog|cat|lizard> ["<name>"] give a colonist a pet (one each; not held to the town's limit)
//   npm run hl:admin -- pace <colony> <msPerDay>    change how long a game day lasts (1440000 = one year per real day)
//   npm run hl:admin -- wipe --confirm [seed]       end this world and start a new one (every colony and colonist is lost)
//   npm run hl:admin -- owner <colony> <pawn> <mark>  hand a living colonist to the player with that public mark (a lost browser id)
//   npm run hl:admin -- looks [all]                 look prompts waiting for review in this world (all: every prompt ever)
//   npm run hl:admin -- looks approve <id> [--force] approve one for the next art run (--force past the batch cap)
//   npm run hl:admin -- looks reject <id> "<reason>" turn one down; the reason is shown to the player
//   npm run hl:admin -- wishes [new|all|read|planned|done|declined]   players' wishes, bugs and praise (default: new)
//   npm run hl:admin -- wishes mark <id> <status> ["reply"]           new, read, planned, done or declined; the reply is shown to the player
//   npm run hl:admin -- wishes export [file.csv]    every wish to a CSV file (default hl-wishes-<date>.csv)
// Add --local to talk to the dev server (http://localhost:5173, key "dev"), or --url <base>.
// The key comes from HL_ADMIN_KEY or the git-ignored file .hl-admin-key.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const local = args.includes('--local');
if (args.includes('--confirm')) args.splice(args.indexOf('--confirm'), 1);
if (local) args.splice(args.indexOf('--local'), 1);
const force = args.includes('--force');
if (force) args.splice(args.indexOf('--force'), 1);
const base = flag('--url') ?? (local ? 'http://localhost:5173' : 'https://itskade.space');
const key = local ? (process.env.HL_ADMIN_KEY ?? 'dev') : (process.env.HL_ADMIN_KEY ?? (existsSync('.hl-admin-key') ? readFileSync('.hl-admin-key', 'utf8').trim() : ''));
const [cmd, colony, a, b] = args;

async function call(path, body) {
  const r = await fetch(`${base}/api/hl/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
}
/** Players' text made safe for the terminal: no control, escape, zero-width or direction-changing characters (line breaks kept). */
const safe = (v) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '');

if (cmd === 'region') {
  const r = await call('region');
  for (const s of r.body.sites ?? []) console.log(`${s.id.padEnd(8)} ${s.name.padEnd(18)} ${String(s.pop).padStart(3)} people${s.ruler ? '  ruled by ' + s.ruler : ''}${s.dead ? '  (abandoned)' : ''}${s.from ? '  from ' + s.from : ''}`);
} else if (cmd === 'status' && colony) console.log(await call(`c/${colony}/admin/status`));
else if (cmd === 'raid' && colony && a) console.log(await call(`c/${colony}/admin/raid`, { kind: a, n: Number(b) || 3 }));
else if (cmd === 'rename' && colony && (a === 'pawn' || a === 'pet') && Number(b) && args[4]) {
  const r = await call(`c/${colony}/admin/rename`, { what: a, id: Number(b), first: args[4], fam: args[5] ?? '' });
  console.log(r.status === 200 ? `renamed: takes effect at tick ${r.body.at} (about a minute)` : `error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`);
}
else if (cmd === 'rename') { console.log('usage: rename <colony> pawn <id> "<first>" ["<family>"]  |  rename <colony> pet <animal id> "<name>"'); process.exit(1); }
else if (cmd === 'pet' && colony && Number(a) && b) {
  const r = await call(`c/${colony}/admin/pet`, { id: Number(a), kind: b, name: args[4] ?? '' });
  console.log(r.status === 200 ? `granted: the ${b} arrives at tick ${r.body.at} (about a minute)` : `error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`);
}
else if (cmd === 'pet') { console.log('usage: pet <colony> <pawn id> <dog|cat|lizard> ["<name>"]'); process.exit(1); }
else if (cmd === 'owner' && colony && a && b) console.log(await call(`c/${colony}/admin/owner`, { pawn: Number(a), owner: b }));
else if (cmd === 'pace' && colony && a) console.log(await call(`c/${colony}/admin/pace`, { msPerDay: Number(a) }));
else if (cmd === 'wipe') {
  if (!process.argv.includes('--confirm')) { console.log('This ends the whole world. Run again with --confirm.'); process.exit(1); }
  const seed = Number(args.find((a) => /^\d+$/.test(a)));
  console.log(await call('region/wipe', { confirm: 'wipe', seed: seed || undefined }));
}
else if (cmd === 'looks' && (colony === 'approve' || colony === 'reject')) {
  const id = Number(a);
  if (!id) { console.log(`usage: looks ${colony} <id>${colony === 'reject' ? ' "<reason>"' : ''}`); process.exit(1); }
  if (colony === 'reject' && !b) { console.log('Give a reason: it is shown to the player.'); process.exit(1); }
  const r = await call('region/looks', { id, status: colony === 'approve' ? 'approved' : 'rejected', note: b, force });
  console.log(r.status === 200 ? `#${id} ${r.body.status}${r.body.note ? ': ' + r.body.note : ''}` : `error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`);
}
else if (cmd === 'looks') {
  const r = await call('region/looks' + (colony === 'all' ? '?all=1' : ''));
  if (r.status !== 200) { console.log(`error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`); process.exit(1); }
  const list = r.body.looks ?? [];
  console.log(colony === 'all' ? `${list.length} prompts (newest first)` : `${list.length} waiting for review in world ${r.body.world} · ${r.body.approved} approved for the next art run (batch cap ${r.body.batch})${r.body.hidden ? ` · ${r.body.hidden} hidden (their colonist died, left or is gone)` : ''}`);
  for (const l of list) {
    const w = l.who;
    const who = w ? `${safe(w.name)}, ${w.race} ${w.sex ? 'man' : 'woman'}, ${w.age}${w.alive ? '' : ' (dead)'}` : `colonist ${l.pawn} (not found)`;
    console.log(`#${String(l.id).padEnd(5)} ${(l.colonyName ?? l.colony).padEnd(16)} ${who}  [${l.status}${l.note ? ': ' + safe(l.note) : ''}]  ${new Date(l.created).toISOString().slice(0, 16).replace('T', ' ')}`);
    console.log(`       "${safe(l.prompt)}"`);
  }
}
else if (cmd === 'wishes' && colony === 'mark') {
  const id = Number(a);
  if (!id || !b) { console.log('usage: wishes mark <id> <new|read|planned|done|declined> ["reply"]'); process.exit(1); }
  const reply = args[4];
  const r = await call('region/wishes', { id, status: b, reply });
  console.log(r.status === 200 ? `#${id} ${r.body.status}${reply !== undefined ? ' (reply ' + (reply ? 'set' : 'cleared') + ')' : ''}` : `error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`);
}
else if (cmd === 'wishes' && colony === 'export') {
  const r = await call('region/wishes?status=all');
  if (r.status !== 200) { console.log(`error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`); process.exit(1); }
  const file = a ?? `hl-wishes-${new Date().toISOString().slice(0, 10)}.csv`;
  // quoted when needed; a leading = + - @ tab or return gets a ' so a spreadsheet never reads it as a formula
  const cell = (v) => { let t = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const cols = ['id', 'created', 'kind', 'status', 'text', 'reply', 'decided', 'world', 'colony', 'colonyName', 'pawn', 'owner'];
  const rows = (r.body.wishes ?? []).map((w) => cols.map((k) => cell(k === 'created' || k === 'decided' ? (w[k] ? new Date(w[k]).toISOString() : '') : w[k])).join(','));
  // a byte-order mark so spreadsheet programs read the text as UTF-8
  writeFileSync(file, '\ufeff' + [cols.join(','), ...rows].join('\r\n') + '\r\n');
  console.log(`${rows.length} wishes written to ${file}`);
}
else if (cmd === 'wishes') {
  const status = colony ?? 'new';
  const r = await call('region/wishes?status=' + encodeURIComponent(status));
  if (r.status !== 200) { console.log(`error ${r.status}: ${r.body.error ?? JSON.stringify(r.body)}`); process.exit(1); }
  const list = r.body.wishes ?? [];
  console.log(`${list.length} ${status === 'all' ? 'wishes (newest first)' : status + ' (oldest first)'}`);
  for (const w of list) {
    console.log(`#${String(w.id).padEnd(5)} ${w.kind.padEnd(6)} ${w.status.padEnd(8)} ${new Date(w.created).toISOString().slice(0, 16).replace('T', ' ')}  ${safe(w.colonyName ?? w.colony ?? '-')}${w.pawn ? ' (colonist ' + w.pawn + ')' : ''}  ${w.owner}`);
    console.log(`       ${safe(w.text).replace(/\n/g, '\n       ')}`);
    if (w.reply) console.log(`       reply: ${safe(w.reply).replace(/\n/g, '\n              ')}`);
  }
}
else console.log('usage: region | status <colony> | raid <colony> <kind> [n] | rename <colony> pawn|pet <id> "<name>" ["<family>"] | pet <colony> <pawn id> <dog|cat|lizard> ["<name>"] | owner <colony> <pawn id> <public mark> | pace <colony> <msPerDay> | looks [all] | looks approve <id> | looks reject <id> "<reason>" | wishes [new|all|...] | wishes mark <id> <status> ["reply"] | wishes export [file]   [--local | --url <base>]');
