// Plays the shared land ahead for some days, so that one can look at it, and go on, at its real pace.
// npm run gw:ahead -- a land=10 people=6 days=3 seed=1
// While the dev server runs, the land "a" is at /groundwork/world/?room=ahead-a~60000~10 and goes on from the moment it
// was made. With &as=ada one is Ada, who has built there; any other name is somebody new. A land that is there already is
// never written over: take another name for the next.
import { founderHash } from '../../commonworld/shared/text';
import { rng } from '../paper';
import { LANDS } from '../lands';
import { node } from './node';
import { copyOf, Player } from './player';
import { ready } from './ready';
import { Stand } from './stand';

const args = node.argv.slice(2), opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('='))), name = args.find((a) => !a.includes('=')) ?? 'a', land = +(opt.land ?? 10), days = +(opt.days ?? 3), MIN = 60000, R = rng(+(opt.seed ?? 1) * 131 + land);
const names = ['Ada', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Ida', 'Jon', 'Kit', 'Leo', 'Nan'].slice(0, +(opt.people ?? 6)), here = new Map<string, { p: Player; off: () => void; left: number }>();
if (!/^[a-z0-9-]+$/.test(name)) throw new Error('A name of small letters and numbers, please');
const st = new Stand(land, MIN), { more } = ready(land), leave = (n: string): void => { here.get(n)?.off(); here.delete(n); }; let visits = 0, acts = 0, /** The day the first train set off. */ train = 0;
/** A page that is open runs the land on. */
const open = (p: Player): (() => void) => { let on = true; const frame = (): void => { if (!on) return; p.link.run(); p.link.world.news.length = 0; st.clock.after(1000, frame); }; frame(); return () => { on = false; p.link.end(); }; };
for (let m = 0; m < days * 1440; m++) {
  // everybody looks in about three times a day, for ten minutes or so, and does up to one thing a minute
  for (const n of names) if (!here.has(n) && (m === 0 ? n === names[0] : R() < 3 / 1440)) { const q = { p: new Player(st.link(n), n, copyOf(more)), off: (): void => undefined, left: 6 + Math.floor(R() * 10) }; here.set(n, q); visits++; void q.p.come().then(() => { q.off = open(q.p); }, () => leave(n)); }
  for (const [n, q] of [...here]) { if (!q.p.world || q.p.link.state !== 'live') continue; if (q.left-- <= 0) { leave(n); continue; } void q.p.act().then((r) => { if (r && !r.no) acts++; }); }
  await st.clock.run(MIN); for (const { p } of here.values()) if (p.world?.s.train && !train) train = (m + 1) / 1440;
}
for (const n of [...here.keys()]) leave(n); while (((await st.admin('status')).left as number) > 0); const k = await st.admin('status'), file = `.vite/groundwork-ahead-${name}.sqlite`, late = Date.now() - st.clock.now;
st.sql("UPDATE meta SET v = CAST(CAST(v AS INTEGER) + ? AS TEXT) WHERE k = 'born'", late); st.sql('UPDATE people SET born = born + ?', late); for (const n of names) st.sql('UPDATE people SET id = ? WHERE name = ?', await founderHash(`${n.toLowerCase()}-groundwork-test-person`), n);
try { st.sql(`VACUUM INTO '${file}'`); console.log(`${LANDS.find((l) => l.n === land)?.name ?? land} after ${days} days: ${visits} visits, ${acts} orders, ${k.people} people, ${k.villages} villages, ${k.works} works, ${k.jobs} jobs${train ? `, first train on day ${train.toFixed(3)}` : ''}\nhttp://localhost:5191/groundwork/world/?room=ahead-${name}~${MIN}~${land}&as=ada`); } catch (e) { console.log(`Not written: ${String(e)}`); node.exitCode = 1; }
