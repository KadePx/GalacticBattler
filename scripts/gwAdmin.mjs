// Groundwork: for whoever looks after the shared land. It only ever does what it is told here.
//
//   npm run gw:admin -- status                                how the land is doing
//   npm run gw:admin -- people                                everybody who has a name there, with their number
//   npm run gw:admin -- log [--who Mob] [--from 120]          the newest 200 orders
//   npm run gw:admin -- back --who Mob [--since 5h]           shows what this person did (in the last 5 hours);
//                                              ... --confirm  and with --confirm takes all of it back
//   npm run gw:admin -- back --seqs 12,14,15 --confirm        takes back single orders, by the numbers from the log
//   npm run gw:admin -- back --who Mob --undo --confirm       puts back what was taken back
//   npm run gw:admin -- ban Mob | unban Mob                   whether somebody may build
//   npm run gw:admin -- shut "Back in an hour" | open         nobody can build for a while, but everybody can look
//   npm run gw:admin -- do '{"do":"stop","id":123}'           an order in nobody's name
//   Somebody is called by their number or their name. --local asks the dev server (http://localhost:5191, key "dev"),
//   --room test~60000~10 a test land on it, --json shows the bare answers.
//
// The key comes from GW_ADMIN_KEY or the git-ignored file .gw-admin-key. Taking back works out the land anew from the
// last copy before, without those orders: what others have built on them goes where it no longer fits, everything else
// stays. Open pages get the land anew. Nothing is lost by it: --undo brings the orders back.

import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2), cmd = args[0], flag = (name) => args.includes(`--${name}`), opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const local = flag('local') || opt('room') !== undefined, base = `${opt('url') ?? (local ? 'http://localhost:5191' : 'https://itskade.space')}/api/gw/${opt('room') ? `~${opt('room')}/` : ''}`;
const key = process.env.GW_ADMIN_KEY ?? (local ? 'dev' : existsSync('.gw-admin-key') ? readFileSync('.gw-admin-key', 'utf8').trim() : ''), fail = (text) => { console.error(text); process.exit(1); };
if (!key) fail('No admin key: set GW_ADMIN_KEY or put it into the file .gw-admin-key');

/** Asks the keeper. After something has been taken back it is busy with the land for a while, and is asked again. */
async function ask(what, body) {
  for (let i = 0; ; i++) {
    const res = await fetch(base + what, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => fail(`Nobody answers at ${base}`)), text = await res.text(); let r; try { r = JSON.parse(text); } catch { fail(`${res.status}: ${text.slice(0, 200)}`); }
    if (r.busy && i < 600) { if (!(i % 10)) console.log(`The land is being worked out, ${Math.round(r.left / 60)} hours of it are left`); await new Promise((ok) => setTimeout(ok, 200)); continue; } if (r.error || r.no) fail(`${res.status}: ${r.error ?? r.no}`); return r;
  }
}
const people = () => ask('admin/people'), show = (l) => (l.length ? console.table(l) : console.log('Nothing'));
/** Somebody's number, from their number or name. */
async function who(name) { if (name === undefined || name.startsWith('--')) fail('Whose? Give a number or a name'); const l = await people(), q = l.find((p) => String(p.n) === name) ?? l.find((p) => p.name.toLowerCase() === name.toLowerCase()); return q ?? fail(`Nobody is called ${name}`); }
/** A minute of the land in days and hours. */
const when = (tick) => `day ${Math.floor(tick / 1440) + 1}, ${String(Math.floor(tick / 60) % 24).padStart(2, '0')}:${String(tick % 60).padStart(2, '0')}`;
const line = (q) => { const { do: what, steps, then, ...rest } = JSON.parse(q.act.length < 400 ? q.act : '{"do":"(long)"}'); return { order: q.seq, when: when(q.tick), who: q.who, what: q.act.length < 400 ? what : (/"do":"(\w+)"/.exec(q.act)?.[1] ?? '?'), more: JSON.stringify(rest).slice(1, 70).replace(/["}]/g, ''), back: q.off ? 'taken back' : '' }; };

if (cmd === 'status') { const s = await ask('admin/status'); if (flag('json')) console.log(JSON.stringify(s, null, 2)); else { const { lost, asks, copies, ...rest } = s; console.table({ ...rest, copies: `${copies.c}, ${Math.round((copies.bytes ?? 0) / 1024)} KB`, asked: asks.length, 'no longer fitted': lost.length }); for (const q of lost.slice(0, 20)) console.log(`  order ${q.k.slice(5)}: ${q.v}`); } }
else if (cmd === 'people') { const l = await people(); if (flag('json')) console.log(JSON.stringify(l, null, 2)); else show(l.map((p) => ({ number: p.n, name: p.name, orders: p.orders, finished: p.began, 'hours given': Math.round(p.gave), 'last order': p.last === null ? '' : when(p.last), came: new Date(p.born).toLocaleString(), network: String(p.net).slice(0, 8), banned: p.off ? 'yes' : '' }))); }
else if (cmd === 'log') { const p = opt('who') === undefined ? null : await who(opt('who')), l = await ask(`admin/log?from=${opt('from') ?? 0}${p ? `&who=${p.n}` : ''}`); if (flag('json')) console.log(JSON.stringify(l, null, 2)); else show(l.map(line)); }
else if (cmd === 'ban' || cmd === 'unban') { const p = await who(args[1]); await ask('admin/ban', { who: p.n, off: cmd === 'ban' }); console.log(`${p.name} (${p.n}) ${cmd === 'ban' ? 'cannot build any more' : 'may build again'}`); }
else if (cmd === 'shut' || cmd === 'open') { const why = cmd === 'open' ? '' : args[1]; if (cmd === 'shut' && (!why || why.startsWith('--'))) fail('Say why, everybody reads it: shut "Back in an hour"'); await ask('admin/shut', { why }); console.log(why ? `Nobody can build now. Everybody reads: ${why}` : 'Everybody can build again'); }
else if (cmd === 'do') { let act; try { act = JSON.parse(args[1]); } catch { fail('The order has to be JSON, such as \'{"do":"stop","id":123}\''); } console.log(`Done, order ${(await ask('admin/do', { act })).seq}`); }
else if (cmd === 'back') {
  const undo = flag('undo'), seqs = opt('seqs')?.split(',').map(Number); if (seqs?.some((x) => !Number.isInteger(x) || x < 1)) fail('--seqs takes numbers such as 12,14,15'); const p = seqs ? null : await who(opt('who')); let since = 0;
  if (opt('since') !== undefined) { const m = /^(\d+(?:\.\d+)?)([mhd])$/.exec(opt('since')); if (!m) fail('--since takes 90m, 5h or 2d'); const { now, minute } = await ask('world'); since = Math.max(0, Math.floor(now / minute - Number(m[1]) * { m: 1, h: 60, d: 1440 }[m[2]])); }
  const l = (await ask(`admin/log?from=${seqs ? Math.min(...seqs) : 0}${p ? `&who=${p.n}` : ''}`)).filter((q) => (seqs ? seqs.includes(q.seq) : q.tick >= since) && !!q.off === undo); show(l.map(line)); if (l.length > 199) console.log('Only the newest 200 are shown.');
  if (!l.length) console.log(undo ? 'Nothing of this has been taken back.' : 'There is nothing to take back.'); else if (!flag('confirm')) console.log(`${undo ? 'These would be put back' : 'These would be taken back'}. Add --confirm to do it.`);
  else { const r = await ask('admin/back', { ...(seqs ? { seqs } : { who: p.n, since }), undo }), s = await (async () => { for (;;) { const q = await ask('admin/status'); if (!q.left) return q; await new Promise((ok) => setTimeout(ok, 200)); } })(); console.log(`${r.orders === 1 ? '1 order' : `${r.orders} orders`} ${undo ? 'put back' : 'taken back'}. ${s.lost.length ? `${s.lost.length === 1 ? '1 order of somebody else' : `${s.lost.length} orders of others`} no longer fitted (see status).` : 'Everything of the others still fits.'} Open pages get the land anew.${r.stuck || s.stuck ? ` But it stands still: ${r.stuck ?? s.stuck}` : ''}${undo || !p || p.off ? '' : ` ${p.name} can still build: ban ${p.n} would stop that.`}`); }
}
else fail('usage: status | people | log | back | ban | unban | shut | open | do   (the top of scripts/gwAdmin.mjs says more)');
