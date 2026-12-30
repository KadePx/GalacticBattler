// Everybody else in the shared world, as this page sees them: who is here, what they ask of each other, what goes out
// to the keeper, and the sheet on which one writes one's name. What is allowed is decided in commons.ts, not here.
import { again, hang, paper } from '../ui-paper';
import { type Commons, CREWS, type Entry, OBJECT, type Order, type Tear } from './commons';
import { hand } from './figures';
import type { Deed, Hands } from './hands';
import type { Link } from './link';
import type { Sign } from './marks';
import type { Panels } from './panels';
import { type Say, siteOf, up } from './say';
import { safe } from './sheet';
import type { Sound } from './sound';
import { type Action, type Job, works } from './world';

/** The check whether somebody is a person, as Cloudflare's script offers it. */
interface Check { render(el: HTMLElement, o: object): string; reset(id: string): void; remove(id: string): void }
const check = (): Check | undefined => (window as unknown as { turnstile?: Check }).turnstile;
/** What starts something new; everything else in an order is about people, or takes something away. */
const NEW = new Set(['well', 'store', 'harbour', 'big', 'works', 'site', 'found', 'invent', 'road', 'steam', 'pump', 'cranes', 'water', 'sewers', 'gas', 'school']);
/** One question for a name: of a person, or of a village. */
interface Naming { title: string; text: string; had: string; yes: string; no: string; most: number; check: boolean; send(name: string, token?: string): Promise<string> }
export interface Person { n: number; here: boolean; began: number; gave: number }

export class Others implements Hands {
  /** How many things were begun from this page. */ count = 0; /** How often crews were sent to a job from here. */ sent = 0; /** From now on it is told what the others do. */ ready = false; panels!: Panels;
  /** Where everybody's balloon hangs right now, and how high its top is. */ readonly bags = new Map<number, { x: number; y: number; up: number }>();
  private box: HTMLElement | null = null; private shut: ((done: boolean) => void) | null = null;
  constructor(private link: Link, private say: Say, private sound: Sound) {}
  private get w(): Commons { return this.link.world; }

  // ---------- who is who ----------
  /** One's own number, or 0 before one has a name here. */
  get me(): number { return this.w.s.who[this.link.me] ? this.link.me : 0; }
  name(n: number): string { return !n ? 'the villages' : n === this.me ? 'you' : this.w.s.who[n]?.name ?? 'somebody'; }
  /** Everybody who has ever had a name here, by their number. */
  get all(): Commons['s']['who'] { return this.w.s.who; }
  known(n: number): boolean { return !!this.w.s.who[n]; }
  /** The same, to be written into the page. */
  who(n: number): string { return safe(this.name(n)); }
  /** Everybody whose crews are here: oneself first, then those who are looking, then those who have done the most. */
  people(): Person[] {
    const { w, me } = this, eyes = this.link.eyes; return w.folk().map((n): Person => { const p = w.s.who[n]; return { n, here: n === me || eyes.has(n), began: p.done, gave: p.gave }; }).sort((a, b) => Number(b.n === me) - Number(a.n === me) || Number(b.here) - Number(a.here) || b.began - a.began || b.gave - a.gave);
  }
  /** Goes to where somebody is looking. */
  visit(n: number): void { const e = this.link.eyes.get(n); if (e) this.panels.fly(e.x, e.y); }
  /** Whether one built it oneself. */
  mine(a: Tear): boolean { const { me } = this; return !!me && this.w.whose(a) === me; }
  /** Somebody else's work where help would do the most good. */
  get other(): Job | undefined { const { w, me } = this; return w.s.jobs.filter((j) => j.by && j.by !== me && j.what !== 'invent').sort((a, b) => a.crews - b.crews || a.id - b.id)[0]; }

  // ---------- what one can do ----------
  /** Crews that would go to something new at once: one's own that nothing else keeps, and those that nobody needs just now. */
  get free(): number {
    const { w, me } = this, idle = Math.max(0, w.crews() - w.busy()); if (!me) return Math.max(w.each(w.folk().length + 1), CREWS + idle); const all = w.crewsOf(me), { pick } = w.s.who[me]; let at = 0, bound = 0;
    for (const j of w.s.jobs) { const c = j.team?.find((t) => t[0] === me)?.[1] ?? 0; at += c; if (j.by === me || j.id === pick) bound += c; } return Math.max(0, all - bound) + Math.max(0, idle - Math.max(0, all - at));
  }
  /** Why one cannot begin it just now, or nothing. */
  bars(a: Action): string { return a.do === 'first' ? '' : this.w.trust(this.me || -1, a); }
  /** What one has not built enough for yet, or nothing. */
  early(a: Action): string { return a.do === 'first' ? '' : this.w.early(this.me || -1, a); }
  async do(a: Deed | Order): Promise<string> {
    if (!this.me && !(await this.join())) return 'Everything here carries the name of whoever builds it, so choose yours first'; const { w, me } = this, act: Order = a.do === 'first' ? { do: 'pick', id: w.s.who[me].pick === a.id ? 0 : a.id } : a;
    const no = w.why(me, act) || (await this.link.order(act)); if (!no && NEW.has(act.do)) this.count++; else if (!no && act.do === 'pick' && act.id) this.sent++; return no;
  }

  // ---------- what the others do ----------
  /** Tells what has happened while nobody was looking. since: the hour of the land when this page was last left. */
  greet(since?: number): void {
    if (since === undefined) return; const l = this.w.s.built.filter((q) => q.hour > since), mine = l.filter((q) => q.by && q.by === this.me).length; if (this.w.s.done > since) this.panels.finale(); if (this.w.s.train > since) this.panels.opening(); if (this.w.s.cities[0]?.hour > since) this.panels.charter(); this.panels.risen(since); if (!l.length) return;
    this.panels.tell(`While you were away ${l.length === 1 ? 'one thing was' : `${l.length} things were`} finished${mine === l.length ? (mine > 1 ? ', all of them yours' : ', and it is yours') : mine ? `, ${mine} of them yours` : ''}`, () => this.panels.toggle({ k: 'land' }), 2);
  }
  /** What is being asked and what one could still take back, in words: once it has gone nobody can tell any more what it was. */
  private past = { asks: new Map<number, { by: number; of: number; text: string }>(), young: new Map<number, string>() };
  private recall(): void {
    const { s, b } = this.w, { say, me } = this; this.past = { asks: new Map(s.asks.map((q) => [q.id, { by: q.by, of: q.of, text: this.tearing(q.act, q.of === me) }])), young: new Map(s.young.map((q) => { const shop = q.what === 'works' ? s.shops.find((x) => x.id === q.id) : undefined, it = shop ? works(shop.w).name.toLowerCase() : q.what === 'site' ? siteOf(b.sites[q.i].good) : { store: 'storehouse', cranes: 'steam cranes', water: q.i ? 'aqueduct' : 'waterworks', gas: 'gasworks' }[q.what as 'gas'] ?? q.what; return [q.id, q.what === 'road' ? 'a road' : `the ${it} at ${say.name(q.what === 'site' ? b.sites[q.i].node : q.n)}`]; })) };
  }
  /** An order has reached the land. */
  hear(e: Entry, no: string): void {
    if (!this.ready || no) return; const { asks, young } = this.past; this.recall(); if (!e.who || e.who === this.link.me) return; const { s } = this.w, a = e.act, who = this.name(e.who), { panels, say, me } = this, open = (j: Job) => () => panels.show({ k: 'job', id: j.id });
    if (a.do === 'join') { if (!s.who[e.who]?.done) panels.tell(`${who} builds here now`); return; } if (a.do === 'pick') { const j = s.jobs.find((x) => x.id === a.id); if (j && j.by === me && me) panels.tell(`${who} sends crews to ${say.job(j).replace(/^the (new )?/, 'your ')}`, open(j), 2); return; }
    if (a.do === 'yes' || a.do === 'no') { const q = asks.get(a.id); if (q && me && (q.by === me || (q.of === me && q.by === e.who))) panels.tell(`${who} ${a.do === 'yes' ? 'agrees to' : q.by === me ? 'does not want to' : 'no longer wants to'} ${q.text}`, undefined, 2); return; }
    if (a.do === 'undo') { const it = young.get(a.id); if (it) panels.tell(`${who} has taken back ${it}`); return; }
    const q = s.asks.find((x) => x.id === e.seq); if (q) { if (q.of === me && me) { this.sound.play('open'); panels.tell(`${who} would like to ${this.tearing(q.act, true)}`, () => panels.unfold(), 2); } return; }
    const j = s.jobs.find((x) => x.id === e.seq); if (j) panels.tell(`${who} ${j.what === 'invent' ? 'works out' : 'has begun'} ${say.job(j)}`, open(j));
  }
  /** What somebody wants taken away, in words. */
  private tearing(a: Tear, your: boolean): string {
    const { w, say } = this, the = your ? 'your' : 'the'; if (a.do === 'close') { const q = w.s.shops.find((x) => x.id === a.id); return q ? `close ${the} ${works(q.w).name.toLowerCase()} at ${say.name(q.n)}` : 'close something'; } if (a.do === 'stop') { const j = w.s.jobs.find((x) => x.id === a.id); return `give up ${j ? say.job(j).replace(/^the (new )?/, `${the} `) : 'some work'} before it is finished`; }
    const { good, node } = w.b.sites[a.i], it = `${the} ${siteOf(good)} at ${say.name(node)}`; return w.s.level[a.i] > 1 ? `make ${it} smaller` : `give up ${it}`;
  }
  /** The first thing somebody would like to take away from oneself, for a place with room for one line. */
  plea(): { who: string; what: string } | null { const { w, me } = this, q = me ? w.s.asks.find((x) => x.of === me) : undefined; return q ? { who: `${up(this.who(q.by))} asks`, what: safe(`${up(this.tearing(q.act, true))}?`) } : null; }
  /** What is being asked, for the wanted list, or about one thing alone for its card. on: makes a button that gives an order; see: one that leads to what it is about. */
  asks(on: (o: Order) => string, see?: (a: Tear) => string, only?: Tear): string {
    const { w, me } = this; this.recall(); if (!me) return ''; const it = only && JSON.stringify(only), l = w.s.asks.filter((q) => (!it || JSON.stringify(q.act) === it) && (q.by === me || !w.why(me, { do: 'no', id: q.id }))).sort((a, b) => Number(b.of === me) - Number(a.of === me) || a.id - b.id).slice(0, 2);
    return l.map((q) => { const own = q.of === me, by = q.by === me, id = q.id, left = this.say.time((OBJECT - (w.s.tick - q.at)) / 60), what = safe(this.tearing(q.act, own)); return `<div class="asked" data-k="ask${id}"><p><b>${by ? 'You' : up(this.who(q.by))}</b> would like to ${see ? `<button class="in-text"${see(q.act)}>${what}</button>` : what}. ${own ? `Unless you say no, it happens in ${left}.` : `It happens in ${left}, unless somebody says no.`}</p><div class="acts">${own ? `<button class="do scrap b"${on({ do: 'yes', id })}>Agree</button>` : ''}<button class="do scrap ${by ? 'b' : 'lit'}"${on({ do: 'no', id })}>${by ? 'Never mind' : 'Keep it'}</button></div></div>`; }).join('');
  }
  /** The small button beside the year: how many people are looking, or that nobody answers. */
  private badge = '';
  status(b: HTMLElement): void {
    const { state, here } = this.link, bad = state === 'lost' ? 'No connection' : state === 'new' ? 'Connecting' : '', html = `${hand(true)}<b>${bad || (state === 'slow' ? '' : here)}</b>`; if (this.badge !== html) { this.badge = html; b.innerHTML = html; } b.classList.toggle('lost', state === 'lost'); const t = bad ? `${bad}. Who builds here` : `${here === 1 ? 'You are the only one here right now' : `${here} people are looking at this land right now`}. Who builds here`; if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); }
  }
  /** The name of everybody who is looking, on their balloon. */
  signs(): Sign[] { return Array.from(this.bags, ([n, { x, y, up: h }]): Sign => ({ id: `eye${n}`, x, y, up: h, rank: 30, cls: 'fly', html: `<span class="scrap"><b>${this.who(n)}</b></span>`, label: `Go to where ${this.name(n)} is looking`, act: () => this.visit(n) })); }

  // ---------- names ----------
  /** Asks who somebody is, before the first thing they build. Gives whether they have a name now. */
  join(): Promise<boolean> { return this.ask({ title: 'What is your name?', text: 'It stands on everything you build, for everybody to read. There is no password: this browser remembers you.', had: '', yes: 'Build with this name', no: 'Not now', most: 20, check: !!this.link.human, send: (name, token) => this.link.order({ do: 'join', name }, token) }); }
  /** Another name: for a village one has founded, or for oneself. */
  rename(n = -1): void {
    const { w, link, say } = this; void this.ask(n < 0 ? { title: 'Another name for you', text: 'Everything you have built carries it from now on.', had: w.s.who[this.me]?.name ?? '', yes: 'Take this name', no: 'Leave it', most: 20, check: false, send: (name) => link.order({ do: 'join', name }) } : { title: `Another name for ${safe(say.name(n))}`, text: 'Whoever founds a village names it. After a day people have got used to it.', had: say.name(n), yes: 'Give it this name', no: 'Leave it', most: 24, check: false, send: (name) => link.order({ do: 'name', n, name }) });
  }
  private ask(o: Naming): Promise<boolean> {
    this.shut?.(false); const el = document.getElementById('join')!, on = document.body.classList; if (!this.box) { this.box = document.createElement('div'); this.box.className = 'in'; el.append(this.box); }
    this.box.innerHTML = `<form autocomplete="off"><h2>${o.title}</h2><p>${o.text}</p><input type="text" aria-label="Name" maxlength="${o.most}" spellcheck="false" autocapitalize="words" enterkeyhint="done" /><div class="check" hidden></div><p class="no" role="alert" hidden></p><div class="acts"><button class="do scrap lit">${o.yes}</button><button type="button" class="do scrap b">${o.no}</button></div></form>`;
    const form = this.box.firstElementChild as HTMLFormElement, input = form.querySelector('input')!, no = form.querySelector<HTMLElement>('.no')!, slot = form.querySelector<HTMLElement>('.check')!, [yes, later] = Array.from(form.querySelectorAll('button')), was = document.activeElement as HTMLElement | null; input.value = o.had;
    let token = '', id = '', over = false, busy = false; const tell = (t: string) => { no.textContent = t; no.hidden = !t; again(el); }, draw = () => { const c = check(); if (over || id || !c) return; id = c.render(slot, { sitekey: this.link.human, theme: 'dark', size: 'flexible', callback: (t: string) => { token = t; tell(''); }, 'expired-callback': () => { token = ''; } }); };
    if (o.check) { slot.hidden = false; if (check()) draw(); else { let s = document.getElementById('check-script') as HTMLScriptElement | null; if (!s) { s = document.createElement('script'); s.id = 'check-script'; s.async = true; s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; document.head.append(s); } s.addEventListener('load', draw); s.addEventListener('error', () => { s!.remove(); tell('The check whether you are a person could not be loaded. Look at your connection, then try again.'); }); } }
    el.hidden = false; on.add('naming'); paper(el, (w, h) => hang(w, h, 97, true, true)); input.focus({ preventScroll: true }); input.select();
    return new Promise<boolean>((done) => {
      const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); this.shut?.(false); } }; el.addEventListener('keydown', key);
      this.shut = (good) => { over = true; this.shut = null; el.removeEventListener('keydown', key); if (id) check()?.remove(id); el.hidden = true; on.remove('naming'); this.box!.replaceChildren(); if (was?.isConnected) was.focus({ preventScroll: true }); done(good); };
      later.addEventListener('click', () => { if (!busy) this.shut?.(false); });
      form.addEventListener('submit', (e) => { e.preventDefault(); if (busy) return; const name = input.value.trim(); if (name.length < 2) { tell('A name has at least two letters.'); input.focus(); return; } if (o.check && !token) { tell('One moment: the check whether you are a person is not through yet.'); return; }
        busy = true; yes.disabled = later.disabled = true; yes.textContent = 'One moment'; void o.send(name, token || undefined).then((bad) => { if (over) return; if (!bad) { this.sound.play('build'); this.shut?.(true); return; } busy = false; yes.disabled = later.disabled = false; yes.textContent = o.yes; tell(`${bad}.`); if (id) { token = ''; check()?.reset(id); } input.focus(); }); });
    });
  }
}
