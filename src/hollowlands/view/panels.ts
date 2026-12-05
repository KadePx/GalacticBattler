// Everything on the page that is not the map: the top bar, the feed / people / colony panel
// and the card drawer. Plain DOM. Each part is rebuilt as HTML text a couple of times a
// second and only written to the page when the text actually changed. Read-only: nothing
// here touches the colony.

import { levelOf, recordsHtml, standings } from './sheet';
import { festivalName } from '../sim/festivals';
import { SEASON_NAMES, TICKS_PER_DAY, when } from '../config';
import { CROPS, TPL } from '../sim/data/buildings';
import { PROFS, PROF_LIST } from '../sim/data/professions';
import { RACES } from '../sim/data/races';
import { foodDays } from '../sim/econ';
import { FAITHS, mainFaith } from '../sim/faith';
import { GOVS, approval, rulerTitle } from '../sim/gov';
import { awayById, fullName, pawnById, person, stage } from '../sim/pawn';
import { RELIC_CAP, RELIC_KINDS, awayPawns } from '../sim/exped';
import { NB_INFO, roadPawns } from '../sim/neigh';
import { isBeast } from '../sim/visit';
import type { Colony, Dead, Ev, Id, Pawn } from '../sim/types';
import { WEIGHT, clockText, dateText, dangerWord, evText, outcomeWord, promiseWord, raceName, roleWord, siteWord, wareName } from '../text';
import type { LookInfo } from './asks';
import { NUDGES } from '../sim/player';
import { NAME_RE } from '../sim/create';
import { petAsk } from './petView';
import { bldCard, deadCard, face, guestCard, guestFace, linkNames, pawnCard, shortDate, type CardUi } from './card';
import { VIS_INFO, guests } from '../sim/visit';
import { MARKET_POP, WARES, daysToMarket, marketOpen, priceMult, priceOf } from '../sim/market';
import { TECHS, TECH_LIST } from '../sim/data/tech';
import { costOf, nextTech } from '../sim/tech';
import { RES_NAMES, WEATHER, actText, awayWhere, causeText, esc, moodColor } from './words';

export type Sel = { k: 'pawn'; id: Id } | { k: 'dead'; id: Id } | { k: 'bld'; id: number } | { k: 'guest'; id: number } | null;
export type Tab = 'feed' | 'people' | 'colony';

/** What the controller tells the panels about the current view. */
export interface ViewState { /** kinds of item my colonists have ever held */ seen?: number; sel: Sel; follow: Id; speed: number; /** my own colonist (living, or the last one lost), 0 for none */ me: Id }

/** What the panels ask the controller to do. */
export interface Hooks {
  speed(s: number): void;
  /** Open someone's card: a colonist, or a memorial if they are dead or gone. */
  person(id: Id): void;
  building(id: number): void;
  /** Open a visitor's card. */
  guest(id: number): void;
  /** Centre the map on the visitor whose card is open. */
  findGuest(): void;
  /** Centre the map on a tile. */
  tile(i: number): void;
  /** Toggle following the selected colonist. */
  follow(): void;
  /** Centre the map on the selected colonist. */
  find(): void;
  close(): void;
  /** Panels opened, closed or resized: the visible part of the map changed. */
  layout(): void;
  /** Lean on my colonist: a kind of nudge and who or what it is about. */
  nudge(k: string, v: number, o?: number, s?: string): Promise<string | null>;
  /** Show every item there is, and which I have found. */
  collection(): void;
  /** Answer the question my colonist has been asked. */
  answer(v: string): void;
  /** Copy a link to the person whose card is open. */
  share(): void;
  /** Show what has happened to my colonist lately. */
  recap(): void;
  /** Open the "describe how they look" box for my colonist. */
  look(): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

// Event kinds whose number is a person (elsewhere it is a count of guests or listeners).
const N_IS_ID = new Set(['birth', 'bastard_plain', 'found_out', 'defend', 'gossip']);

/** My colonist and the people closest to them: partner, parents and children, living or dead. */
function myCircle(c: Colony, me: Id): Set<Id> {
  const out = new Set<Id>([me]);
  const p = person(c, me);
  if (p) for (const id of [p.sp, p.mo, p.fa]) if (id) out.add(id);
  for (const o of c.pawns) if (o.mo === me || o.fa === me) out.add(o.id);
  for (const o of c.dead) if (o.mo === me || o.fa === me) out.add(o.id);
  return out;
}

const clock = (tick: number): string => clockText(tick);

/** A day heading in the feed: today and yesterday by name, older days by date. */
function dayHead(now: number, tick: number): string {
  const ago = Math.floor(now / TICKS_PER_DAY) - Math.floor(tick / TICKS_PER_DAY);
  const date = dateText(tick);
  return ago === 0 ? `Today <span>· ${date}</span>` : ago === 1 ? `Yesterday <span>· ${date}</span>` : date;
}

/** Which feed was last read (the notable events, until they choose). */
function savedFilter(): 'all' | 'notable' | 'mine' {
  try { const f = localStorage.getItem('hl.feed'); return f === 'all' || f === 'mine' ? f : 'notable'; } catch { return 'notable'; }
}

export class Panels {
  tab: Tab = 'feed';
  shut = false;
  private filter: 'all' | 'notable' | 'mine' = savedFilter();
  private sort: 'mood' | 'name' | 'player' | 'renown' = 'mood';
  private ui: CardUi = { open: new Set(), allRel: false, following: false };
  private last = new Map<HTMLElement, string>();
  private holding = false;
  private dirty = true;
  private nextTop = 0;
  private nextBody = 0;
  private selKey = '';
  private tabJump = false;
  /** What I have pressed that the colony has not yet acted on: shown on the button until it has. */
  /** the colony as last drawn (for the pet dialog) */
  private c: Colony | null = null;
  private pend: { key: string; k: string; o: number; v: number; cost: number; ack: boolean; seen: boolean; tick: number }[] = [];
  /** Why the last press was turned down, shown beside its button for a few seconds. */
  private refused: { key: string; text: string; until: number } | null = null;
  private shownKey = '';
  private feedKey = '';
  private feedHtml = '';
  private side = $('side');
  private sbody = $('sbody');
  private card = $('card');
  private cbody = $('cbody');

  constructor(private hooks: Hooks) {
    this.shut = this.phone(); // on a phone, start with the map in full view
    document.body.addEventListener('click', (e) => this.click(e));
    // names and fold-open rows are not real buttons: Enter or Space on one is a click
    document.body.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const t = e.target as HTMLElement;
      if (!t.matches?.('[data-kb]')) return;
      e.preventDefault(); e.stopPropagation(); t.click();
    });
    this.card.tabIndex = -1;
    // While a finger or the mouse is down on a panel, hold off redrawing it: replacing the
    // element under the pointer would swallow the click.
    for (const el of [this.side, this.card]) el.addEventListener('pointerdown', () => { this.holding = true; });
    const release = (): void => { if (this.holding) { this.holding = false; this.dirty = true; } };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    $('sfold').addEventListener('click', () => this.fold(!this.shut));
    $('cclose').addEventListener('click', () => this.hooks.close());
    // The panels start below the top bar, however many lines it wraps to.
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--top', `${Math.round($('top').getBoundingClientRect().bottom + 8)}px`);
      this.hooks.layout();
    }).observe($('top'));
    this.syncTabs();
  }

  phone(): boolean {
    return window.innerWidth <= 760;
  }

  /** Show one of the left-hand panels by name. */
  open(name: string, toggle = false): void {
    if (name !== 'feed' && name !== 'people' && name !== 'colony') return;
    if (toggle && this.tab === name && !this.shut) { this.fold(true); return; }
    this.tab = name;
    this.shut = false;
    this.sbody.scrollTop = 0;
    this.syncTabs();
  }

  private fold(shut: boolean): void {
    this.shut = shut;
    this.syncTabs();
  }

  private syncTabs(): void {
    this.side.classList.toggle('shut', this.shut);
    document.querySelectorAll<HTMLElement>('#tabs [data-tab]').forEach((b) => b.classList.toggle('on', !this.shut && b.dataset.tab === this.tab));
    $('sfold').textContent = this.shut ? '+' : '–';
    this.dirty = true;
    this.hooks.layout();
  }

  /** Screen space the panels cover, so the map can centre things in what is left. */
  insets(): { left: number; right: number; top: number; bottom: number } {
    const top = $('top').getBoundingClientRect().bottom;
    const cardOn = !this.card.classList.contains('hidden');
    if (this.phone()) {
      const a = this.side.getBoundingClientRect().top;
      const b = cardOn ? this.card.getBoundingClientRect().top : window.innerHeight;
      return { left: 0, right: 0, top, bottom: Math.max(0, window.innerHeight - Math.min(a, b)) };
    }
    return { left: this.shut ? 0 : this.side.getBoundingClientRect().right, right: cardOn ? window.innerWidth - this.card.getBoundingClientRect().left : 0, top, bottom: 0 };
  }

  private click(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-speed],[data-tab],[data-p],[data-g],[data-b],[data-open],[data-ctab],[data-act],[data-tile],[data-filter],[data-sort]');
    if (!t) return;
    const d = t.dataset;
    if (d.speed !== undefined) this.hooks.speed(Number(d.speed));
    else if (d.tab) this.open(d.tab, true);
    else if (d.p) this.hooks.person(Number(d.p));
    else if (d.g) this.hooks.guest(Number(d.g));
    else if (d.b) this.hooks.building(Number(d.b));
    else if (d.tile) this.hooks.tile(Number(d.tile));
    else if (d.ctab) { this.ui.tab = d.ctab; this.tabJump = true; }
    else if (d.open) { if (!this.ui.open.delete(d.open)) this.ui.open.add(d.open); }
    else if (d.act === 'follow') this.hooks.follow();
    else if (d.act === 'find') this.hooks.find();
    else if (d.act === 'findguest') this.hooks.findGuest();
    else if (d.act === 'allrel') this.ui.allRel = !this.ui.allRel;
    else if (d.act === 'nudge' && d.k) this.act(t, d.k, Number(d.v), d.o !== undefined ? Number(d.o) : undefined);
    else if (d.act === 'petdlg' && d.k) this.petDialog(t, d.k, Number(d.v));
    else if (d.act === 'collection') this.hooks.collection();
    else if (d.act === 'answer' && d.v) this.hooks.answer(d.v);
    else if (d.act === 'share') this.hooks.share();
    else if (d.act === 'recap') this.hooks.recap();
    else if (d.act === 'look') this.hooks.look();
    else if (d.filter === 'all' || d.filter === 'notable' || d.filter === 'mine') { this.filter = d.filter; this.feedKey = ''; try { localStorage.setItem('hl.feed', d.filter); } catch { /* private mode */ } }
    else if (d.sort === 'mood' || d.sort === 'name' || d.sort === 'player' || d.sort === 'renown') this.sort = d.sort;
    this.dirty = true;
  }

  /** A press on something my colonist can do: it shows at once, where it was pressed. */
  private act(t: HTMLElement, k: string, v: number, o?: number, s?: string): void {
    const key = `${k}:${o ?? ''}:${v}`;
    if (this.pend.some((x) => x.key === key)) return;
    const cost = NUDGES[k]?.cost ?? 0;
    const e = { key, k, o: o ?? v, v, cost, ack: false, seen: false, tick: -1 };
    this.pend.push(e);
    this.refused = null;
    const r = t.getBoundingClientRect();
    const host = document.getElementById('floats');
    if (host) {
      const f = document.createElement('div');
      f.className = 'float ' + (cost ? 'spend' : 'gold');
      f.textContent = cost ? `−${cost} Resolve` : 'Sent';
      f.style.left = `${Math.round(r.left + r.width / 2)}px`;
      f.style.top = `${Math.round(r.top - 8)}px`;
      host.appendChild(f);
      window.setTimeout(() => f.remove(), 2600);
    }
    const redraw = (): void => { this.last.delete(this.cbody); this.dirty = true; };
    void this.hooks.nudge(k, v, o, s).then((err) => {
      if (err) {
        this.pend = this.pend.filter((x) => x !== e);
        this.refused = { key, text: err, until: performance.now() + 7000 };
        window.setTimeout(redraw, 7100);
      } else e.ack = true;
      redraw();
    }, () => {
      this.pend = this.pend.filter((x) => x !== e);
      this.refused = { key, text: 'It did not go through. Try again in a moment.', until: performance.now() + 7000 };
      window.setTimeout(redraw, 7100);
      redraw();
    });
    redraw();
  }

  /** Ask for a pet's name (and send the action with it): a dialog of its own, so the card can redraw underneath. */
  private petDialog(t: HTMLElement, k: string, v: number): void {
    const c = this.c;
    const p = c && this.ui.meId ? c.pawns.find((x) => x.id === this.ui.meId) : undefined;
    if (!c || !p) return;
    document.getElementById('petdlg')?.remove();
    const q = petAsk(c, p, k, v);
    const el = document.createElement('div');
    el.id = 'petdlg';
    el.innerHTML = `<div class="wbox panel" role="dialog" aria-modal="true" aria-labelledby="petdlgt" style="width:min(380px,100%)"><div class="whead"><b id="petdlgt">${esc(q.title)}</b><button class="icon" data-x title="Close" aria-label="Close">&times;</button></div><p class="hint">${esc(q.text)}</p><input class="petin" maxlength="16" autocomplete="off" spellcheck="false" placeholder="${q.must ? 'A name' : 'A name, or leave blank'}" aria-label="Name"><p class="hint petbad" role="alert" hidden></p><div class="nudges"><button class="btn sm go" data-ok>${k === 'petname' ? 'Name' : k === 'petbuy' ? 'Buy' : 'Ask around'}</button><button class="btn sm" data-x>Cancel</button></div></div>`;
    document.body.appendChild(el);
    const input = el.querySelector<HTMLInputElement>('.petin')!;
    const bad = el.querySelector<HTMLElement>('.petbad')!;
    input.value = q.was;
    const close = (): void => { el.remove(); t.focus(); };
    const ok = (): void => {
      const s = input.value.trim();
      if ((q.must || s) && !NAME_RE.test(s)) { bad.textContent = 'A name is 2 to 16 letters (a hyphen or an apostrophe is fine).'; bad.hidden = false; input.focus(); return; }
      el.remove();
      this.act(t, k, v, undefined, s);
    };
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-x],[data-ok]');
      if (e.target === el || b?.dataset.x !== undefined) close();
      else if (b?.dataset.ok !== undefined) ok();
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
      else if (e.key === 'Enter') ok();
    });
    input.focus();
    input.select();
  }

  /** Drop what the colony has now acted on (it was in the queue and has left it, or enough time has gone by). */
  private settle(c: Colony): void {
    if (!this.pend.length) return;
    const n = this.pend.length;
    this.pend = this.pend.filter((e) => {
      if (!e.ack) return true;
      if (e.tick < 0) e.tick = c.tick;
      const queued = c.inq.some((i) => i.k === 'nudge' && String(i.kind) === e.k && Number(i.o) === e.o && Number(i.v) === e.v);
      if (queued) { e.seen = true; return true; }
      // (the server gives every press a dozen ticks' notice; one never seen in the queue is given that long and a little more)
      return !e.seen && c.tick <= e.tick + 15;
    });
    if (this.pend.length !== n) this.last.delete(this.cbody);
  }

  /** Mark the buttons that are waiting or were turned down, on the card as it now stands. */
  private mark(): void {
    const ref = this.refused && this.refused.until > performance.now() ? this.refused : null;
    if (!this.pend.length && !ref) return;
    const noteAfter = (b: HTMLElement, cls: string, text: string): void => {
      const box = b.closest<HTMLElement>('.nudges, .boons, .quests3, .items, .gifts') ?? b;
      if (box.nextElementSibling?.classList.contains('actnote')) return;
      const n = document.createElement('div');
      n.className = 'actnote ' + cls;
      n.setAttribute('role', 'status');
      n.textContent = text;
      box.after(n);
    };
    let paid = 0;
    for (const e of this.pend) paid += e.cost;
    for (const b of Array.from(this.cbody.querySelectorAll<HTMLButtonElement>('button[data-act="nudge"], button[data-act="petdlg"]'))) {
      const d = b.dataset;
      const key = `${d.k}:${d.o ?? ''}:${d.v}`;
      const e = this.pend.find((x) => x.key === key);
      if (e) {
        b.disabled = true;
        b.classList.add('sent');
        if (!b.querySelector('.sentl')) b.insertAdjacentHTML('beforeend', `<span class="sentl">${e.ack ? 'Sent' : '…'}</span>`);
        noteAfter(b, 'wait', e.ack ? 'Sent. They act on it in about a minute; this card will change when they do.' : 'Sending…');
      } else if (this.pend.some((x) => x.k === d.k && (d.k === 'boon' || d.k === 'quest'))) {
        b.disabled = true; // one boon, one quest: the others wait on the one chosen
      } else if (ref && ref.key === key) {
        b.classList.add('shake');
        noteAfter(b, 'no', ref.text);
      }
    }
    // Resolve being spent: the last lit pips go hollow until it is
    const pips = Array.from(this.cbody.querySelectorAll<HTMLElement>('.pips i.on'));
    for (let i = 0; i < paid && i < pips.length; i++) pips[pips.length - 1 - i].classList.add('going');
  }

  /** Write HTML into an element only if it differs from what is there. */
  private put(el: HTMLElement, html: string): void {
    if (this.last.get(el) === html) return;
    this.last.set(el, html);
    // redrawing must not drop the keyboard's place: find the same control again afterwards
    const at = document.activeElement instanceof HTMLElement && el.contains(document.activeElement) ? document.activeElement : null;
    const sig = (x: HTMLElement): string => x.tagName + JSON.stringify(x.dataset);
    const want = at ? sig(at) : '';
    const nth = at ? Array.from(el.querySelectorAll<HTMLElement>('[data-kb],button')).filter((x) => sig(x) === want).indexOf(at) : -1;
    el.innerHTML = html;
    for (const x of Array.from(el.querySelectorAll<HTMLElement>('a.who:not([href]), div[data-open], div[data-p], div[data-b], div[data-g], li[data-p]'))) {
      if (x.closest('a.who') !== x && x.querySelector('a.who')) continue; // a row with its own name link: the link is the stop
      x.tabIndex = 0; x.dataset.kb = '1'; x.setAttribute('role', x.tagName === 'A' ? 'link' : 'button');
    }
    if (at) {
      const again = Array.from(el.querySelectorAll<HTMLElement>('[data-kb],button')).filter((x) => { const d = { ...x.dataset }; if (!at.dataset.kb) delete d.kb; return x.tagName + JSON.stringify(d) === want; });
      (again[nth] ?? again[0])?.focus({ preventScroll: true });
    }
  }

  /** What became of my look prompt (shown on my colonist's card); undefined hides the box. */
  setLook(info: LookInfo | null | undefined): void {
    this.ui.look = info;
    this.dirty = true;
  }

  /** Ask for a redraw on the next frame (selection changed, time jumped). */
  touch(): void {
    this.dirty = true;
    this.feedKey = '';
  }

  /** Called every frame; does real work a few times a second. `now` is real milliseconds. */
  update(c: Colony, v: ViewState, now: number): void {
    this.c = c;
    if (this.dirty || now >= this.nextTop) {
      this.nextTop = now + 200;
      this.top(c, v);
    }
    if (this.holding) return;
    if (this.dirty || now >= this.nextBody) {
      this.nextBody = now + 500;
      this.dirty = false;
      if (!this.shut) this.put(this.sbody, this.tab === 'feed' ? this.feed(c, v.me) : this.tab === 'people' ? this.people(c, v) : this.colony(c, v.me));
      this.drawCard(c, v);
    }
  }

  // ---------- Top bar ----------

  private top(c: Colony, v: ViewState): void {
    const fd = foodDays(c);
    this.put($('cname'), esc(c.name));
    this.put($('cdate'), dateText(c.tick, true));
    const cd = $('cdate');
    if (cd && !cd.title) cd.title = 'Game time. A game day passes in about 24 real minutes, so a whole game year passes in one real day.';
    // `alarm` is newer than this bar: set while raiders or beasts are in the colony
    const alarm = (c as unknown as { alarm?: number }).alarm;
    this.put($('cstats'),
      (alarm ? '<span class="down"><b>Under attack</b></span>' : '') +
      `<span><b>${WEATHER[c.weather] ?? ''}</b> ${Math.round(c.temp)}°</span>` +
      `<span><b>${c.pawns.length}</b> ${c.pawns.length === 1 ? 'person' : 'people'}</span>` +
      `<span class="${fd < 3 ? 'down' : ''}"><b>${fd < 10 ? fd.toFixed(1) : Math.round(fd)}</b> days of food</span>`);
    document.querySelectorAll<HTMLElement>('#speed [data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === v.speed));
  }

  // ---------- Feed ----------

  private feed(c: Colony, me: Id): string {
    if (this.filter === 'mine' && !me) this.filter = 'notable';
    const circle = this.filter === 'mine' ? myCircle(c, me) : null;
    const key = `${c.log.length}|${c.logBase}|${this.filter}|${me}|${circle ? circle.size : 0}|${Math.floor(c.tick / TICKS_PER_DAY)}`;
    if (key === this.feedKey) return this.feedHtml;
    this.feedKey = key;
    const chip = (k: string, label: string): string => `<button class="chip${this.filter === k ? ' on' : ''}" data-filter="${k}">${label}</button>`;
    let h = `<div class="filters">${chip('notable', 'Notable')}${chip('all', 'Everything')}${me ? chip('mine', 'My colonist') : '<button class="chip" disabled title="Make a colonist first">My colonist</button>'}</div>`;
    let n = 0;
    let day = -1;
    for (let i = c.log.length - 1; i >= 0 && n < 250; i--) {
      const e = c.log[i];
      const w = WEIGHT[e.k] ?? 1;
      if (this.filter === 'notable' && w < 2) continue;
      if (circle && !circle.has(e.a ?? 0) && !circle.has(e.b ?? 0) && !(N_IS_ID.has(e.k) && circle.has(e.n ?? 0))) continue;
      const d = Math.floor(e.t / TICKS_PER_DAY);
      if (d !== day) { day = d; h += `<div class="cen">${dayHead(c.tick, e.t)}</div>`; }
      h += `<div class="ln w${w}" title="${dateText(e.t, true)}"><span class="y">${clock(e.t)}</span><span class="t">${linkNames(c, evText(c, e), [e.a, e.b, N_IS_ID.has(e.k) ? e.n : undefined])}</span></div>`;
      n++;
    }
    if (!n) h += `<div class="hint">${this.filter === 'mine' ? 'Nothing has happened to them or theirs yet.' : this.filter === 'notable' ? 'Nothing of note yet. Give them time.' : 'Nothing has happened yet.'}</div>`;
    return (this.feedHtml = h);
  }

  // ---------- People ----------

  private people(c: Colony, v: ViewState): string {
    const chip = (k: string, label: string): string => `<button class="chip${this.sort === k ? ' on' : ''}" data-sort="${k}">${label}</button>`;
    let h = `<div class="filters"><span class="hint" style="margin:0 4px 0 0">Sort by</span>${chip('mood', 'Mood, lowest first')}${chip('name', 'Name')}${chip('renown', 'Renown')}${chip('player', '◆ Players first')}</div>`;
    const byName = (a: Pawn, b: Pawn): number => a.first.localeCompare(b.first) || a.id - b.id;
    // by renown: the grown in order of standing, children after them
    const st = this.sort === 'renown' ? standings(c) : null;
    const list = st ? [...st.order, ...c.pawns.filter((p) => !st.renown.has(p.id)).sort(byName)]
      : c.pawns.slice().sort(this.sort === 'mood' ? (a, b) => a.mood - b.mood || a.id - b.id : this.sort === 'player' ? (a, b) => (a.id === v.me ? -1 : b.id === v.me ? 1 : 0) || (b.owner ? 1 : 0) - (a.owner ? 1 : 0) || byName(a, b) : byName);
    const selId = v.sel && v.sel.k === 'pawn' ? v.sel.id : 0;
    // visitors first, marked as guests: they are not counted among the colony's people
    const here = guests(c);
    if (here.length) {
      const gSel = v.sel && v.sel.k === 'guest' ? v.sel.id : 0;
      h += `<h3>Guests <span class="legend">passing through, not counted</span></h3>`;
      for (const g of here) {
        const n = c.vis!.l.filter((x) => x.g === g.id && !isBeast(x.k)).length;
        const doing = g.m === 0 ? 'Coming up the road' : g.m === 2 ? 'Leaving' : c.tick < g.ta ? 'Walking about' : 'In the colony';
        h += `<div class="row guest${g.id === gSel ? ' sel' : ''}" data-g="${g.id}">${guestFace(c, g, 38)}<div class="n"><b><i class="gm">✦</i>${esc(g.first + ' ' + g.fam)}</b><small>${esc(VIS_INFO[g.k]?.name ?? (NB_INFO[g.k] ? `${NB_INFO[g.k].name}, ${g.f}` : g.k))}${n > 1 ? ` · party of ${n}` : ''}</small><small class="plain">${doing}</small></div><div class="v"><span class="tie guest">Guest</span></div></div>`;
      }
    }
    // away with an expedition: still the colony's own, but not here to be counted
    // (the given up for lost are not listed, but for a player's own colonist, shown to that player)
    const away = [...awayPawns(c).filter((p) => p.id === v.me || !c.exp!.late.some((l) => l.pw === p)), ...roadPawns(c)];
    if (away.length) {
      const w0 = awayWhere(c, away[0].id);
      h += `<h3>Away <span class="legend">${w0 && w0.day ? `day ${w0.day} · ` : ''}not counted until they are home</span></h3>`;
      for (const p of away) {
        const w = awayWhere(c, p.id);
        const q = c.exp?.l.find((o) => o.ids.includes(p.id));
        const on = c.nb?.away.find((a) => a.pw === p);
        const role = on ? (on.k === 'tourney' ? 'knight' : on.k === 'relief' ? 'rider' : on.k === 'wed' ? 'to be married' : 'envoy') : q ? roleWord(q.ro[q.ids.indexOf(p.id)]) : '';
        const mine = p.id === v.me;
        h += `<div class="row away${p.id === selId ? ' sel' : ''}" data-p="${p.id}">${face(c, p, 38)}<div class="n"><b class="${mine ? 'mine' : p.owner ? 'player' : ''}">${mine || p.owner ? '<i class="pm">◆</i>' : ''}${esc(fullName(p))}</b><small>${esc(raceName(p.race))}${role ? ' · ' + esc(role) : ''}</small><small class="plain wrap">${esc(w ? w.where : 'Away')}</small></div><div class="v"><span class="tie away">${w && w.day ? `Day ${w.day}` : 'Missing'}</span></div></div>`;
      }
    }
    if (here.length || away.length) h += `<h3>People of ${esc(c.name)}</h3>`;
    let place = 0;
    for (const p of list) h += this.personRow(c, p, p.id === selId, p.id === v.me, st?.renown.has(p.id) ? [++place, st.renown.get(p.id)!] : undefined);
    return h;
  }

  private personRow(c: Colony, p: Pawn, sel: boolean, mine: boolean, rank?: [number, number]): string {
    const trade = PROFS[p.prof]?.name ?? (stage(c, p) < 2 ? 'Child' : '');
    return `<div class="row${sel ? ' sel' : ''}" data-p="${p.id}">${rank ? `<i class="rk${rank[0] <= 3 ? ' top' : ''}">${rank[0]}</i>` : ''}${face(c, p, 38)}<div class="n"><b class="${mine ? 'mine' : p.owner ? 'player' : ''}"${mine ? ' title="Your colonist"' : p.owner ? ' title="Made by a player"' : ''}>${mine || p.owner ? '<i class="pm">◆</i>' : ''}${esc(fullName(p))}${stage(c, p) >= 2 ? ` <i class="lv">Lv ${levelOf(p).lv}</i>` : ''}</b><small>${esc(raceName(p.race))}${trade ? ' · ' + esc(trade) : ''}</small><small class="plain">${esc(actText(c, p))}</small></div>` +
      (rank ? `<div class="v" title="Renown">${rank[1]}</div></div>` : `<div class="v" title="Mood"><i class="dot" style="background:${moodColor(p)}"></i>${Math.round(p.mood)}</div></div>`);
  }

  // ---------- Colony ----------

  private colony(c: Colony, me: Id = 0): string {
    const fd = foodDays(c);
    let mood = 0;
    for (const p of c.pawns) mood += p.mood;
    // who the colony mostly is
    const folk: Record<string, number> = {};
    for (const p of c.pawns) folk[p.race] = (folk[p.race] ?? 0) + 1;
    const ranked = Object.entries(folk).sort((a, b) => b[1] - a[1]);
    const peoples = ranked.map(([k, n]) => `${n} ${esc((n === 1 ? RACES[k as keyof typeof RACES]?.name : RACES[k as keyof typeof RACES]?.plural)?.toLowerCase() ?? k)}`).join(', ');
    const mostly = ranked[0] && ranked[0][1] / Math.max(1, c.pawns.length) >= 0.45 ? `Mostly ${esc(RACES[ranked[0][0] as keyof typeof RACES]?.plural.toLowerCase() ?? ranked[0][0])}: ` : '';
    let h = `<div class="stats"><div class="stat"><b>${c.pawns.length}</b><span>people</span></div><div class="stat"><b class="${fd < 3 ? 'down' : ''}">${fd < 10 ? fd.toFixed(1) : Math.round(fd)}</b><span>days of food</span></div><div class="stat"><b>${c.pawns.length ? Math.round(mood / c.pawns.length) : 0}</b><span>average mood</span></div></div><div class="hint" title="Each colony was founded mostly by one people; others join, and children are born, over the years.">${mostly}${peoples}.</div>`;
    if (c.gath) {
      const a = person(c, c.gath.a ?? 0);
      const o = person(c, c.gath.o ?? 0);
      const what = c.gath.k === 'wedding' ? `The wedding of ${a?.first ?? 'someone'} and ${o?.first ?? 'someone'}` : c.gath.k === 'funeral' ? `The funeral of ${a ? fullName(a) : 'someone'}` : c.gath.k === 'trial' ? `The trial of ${a ? fullName(a) : 'someone'}` : c.gath.k === 'sermon' ? `${a?.first ?? 'The priest'} will preach` : c.gath.k === 'feast' ? 'A feast in the hall' : c.gath.k === 'festival' ? festivalName(c, c.gath.f === 'summer' ? 'summer' : 'spring').replace(/^the /, 'The ') : c.gath.k === 'audience' ? `${a?.first ?? 'The ruler'} will hear petitions` : 'A gathering';
      h += `<div class="note">${linkNames(c, what, [c.gath.a, c.gath.o])}: ${dateText(c.gath.t0, true)}.</div>`;
    }
    const tn = c.nb?.tn;
    if (tn && tn.st < 2) h += `<div class="note">${tn.st === 1 ? 'The tournament is being ridden now, on the green' : `A tournament will be held here: ${dateText(tn.t0, true)}`}${tn.guests.length ? `. Knights of ${tn.guests.map((g) => esc(g.name)).join(', ').replace(/, ([^,]*)$/, ' and $1')} are bidden` : ''}.</div>`;

    // who is passing through
    const here = guests(c);
    if (here.length) h += `<div class="note">Guests in the colony: ${here.map((g) => `<a class="who" data-g="${g.id}">${esc(g.first + ' ' + g.fam)}</a> (${esc((VIS_INFO[g.k]?.name ?? (NB_INFO[g.k] ? `${NB_INFO[g.k].name}, ${g.f}` : g.k)).replace(/^[A-Z]/, (m) => m.toLowerCase()))})`).join(', ')}.</div>`;

    // who rules, and how
    const ruler = pawnById(c, c.gov.ruler);
    const gov = GOVS[c.gov.k];
    h += `<h3>Rule <span class="legend">${esc(gov?.name ?? '')}</span></h3>`;
    if (ruler) {
      const app = Math.round(approval(c));
      const years = Math.max(0, Math.floor((c.tick - c.gov.since) / (TICKS_PER_DAY * 60)));
      h += `<div class="th"><span>${esc(rulerTitle(c, ruler))}</span><b><a class="who" data-p="${ruler.id}">${esc(fullName(ruler))}</a></b></div>`;
      h += `<div class="th"><span>Has ruled</span><b>${years < 1 ? 'under a year' : years + (years === 1 ? ' year' : ' years')}</b></div>`;
      h += `<div class="th"><span title="Average opinion of the ruler among adults">Standing with the colony</span><b class="${app > 5 ? 'up' : app < -5 ? 'down' : ''}">${app > 0 ? '+' : ''}${app}</b></div>`;
      const regent = pawnById(c, c.gov.regent);
      if (regent) h += `<div class="th"><span>Regent</span><b><a class="who" data-p="${regent.id}">${esc(fullName(regent))}</a></b></div>`;
      if (c.gov.k === 'lord') {
        const heir = c.pawns.filter((p) => p.mo === ruler.id || p.fa === ruler.id).sort((a, b) => a.born - b.born)[0];
        h += `<div class="th"><span>Heir</span><b>${heir ? `<a class="who" data-p="${heir.id}">${esc(heir.first)}</a>` : 'None'}</b></div>`;
      }
      if (c.gov.k === 'council') h += `<div class="th"><span>Next vote</span><b>${dateText(c.gov.next)}</b></div>`;
      for (const f of ['spring', 'summer'] as const) {
        const t = c.trad?.[f];
        if (t) h += `<div class="th" title="Held every ${f}${t.n >= 3 ? '; a tradition now' : ''}"><span>${f === 'spring' ? 'Spring festival' : 'Summer festival'}</span><b>${esc(t.name.replace(/^the /, 'The '))} <small>(${t.n} ${t.n === 1 ? 'year' : 'years'})</small></b></div>`;
      }
      const wars = Object.entries(c.wars ?? {});
      for (const [, w] of wars) h += `<div class="th" title="${w.ours ? 'We declared it' : 'They declared it'} on ${esc(dateText(w.since))}. War bands sent: ${w.sent}. Raids suffered: ${w.came}."><span class="down">At war with</span><b>${esc(w.name)} <small>(${w.lost} of ours dead, ${w.slain} of theirs)</small></b></div>`;
      const bad = Object.entries(c.grudge ?? {}).filter(([id, n]) => n >= 8 && !c.wars?.[id]).map(([id]) => c.near?.find((x) => x.id === id)?.name).filter(Boolean);
      if (bad.length) h += `<div class="th" title="Raids leave bad blood; enough of it and a ruler goes to war."><span>Bad blood with</span><b>${bad.map((n) => esc(n!)).join(', ')}</b></div>`;
      for (const [title, id] of Object.entries(c.gov.titles)) {
        const who = pawnById(c, id);
        if (who) h += `<div class="th"><span>${esc(title[0].toUpperCase() + title.slice(1))}</span><b><a class="who" data-p="${who.id}">${esc(fullName(who))}</a></b></div>`;
      }
      const laws: string[] = [c.gov.laws.harsh >= 2 ? 'Harsh justice' : c.gov.laws.harsh === 0 ? 'Lenient justice' : 'Even-handed justice'];
      if (c.gov.laws.ration) laws.push('Food is rationed');
      if (c.gov.laws.tax) laws.push('The ruler takes a cut of all wages');
      h += `<div class="hint">${laws.join(' · ')}. ${esc(gov?.blurb ?? '')}</div>`;
    } else h += '<div class="hint">Nobody rules here.</div>';
    if (c.plot) {
      const lead = pawnById(c, c.plot.lead);
      if (lead) h += `<div class="note">Unknown to the ruler, <a class="who" data-p="${lead.id}">${esc(lead.first)}</a> is gathering people against them: ${c.plot.mem.length} so far.</div>`;
    }
    let chained = 0;
    let sworn = 0;
    for (const p of c.pawns) { if (p.thrall) chained++; if (p.cult) sworn++; }
    const bits: string[] = [];
    if (chained) bits.push(`${chained} held in thrall`);
    if (sworn) bits.push(`${sworn} secretly sworn to the Hollow Mother`);
    if (c.ruins) bits.push(`built over the ruins of ${esc(c.ruins)}`);
    if (bits.length) h += `<div class="hint">${bits.join(' · ')}.</div>`;
    h += neighboursBlock(c);
    if (c.trials.length) {
      const tr = c.trials[0];
      const acc = pawnById(c, tr.a);
      if (acc) h += `<div class="note"><a class="who" data-p="${acc.id}">${esc(acc.first)}</a> stands accused of ${tr.k === 'assault' ? 'attempted murder' : tr.k}${c.trials.length > 1 ? ` (and ${c.trials.length - 1} more waiting)` : ''}.</div>`;
    }
    const mf = FAITHS[mainFaith(c)];
    if (mf) {
      const faiths = new Map<string, number>();
      for (const p of c.pawns) if (stage(c, p) >= 2) faiths.set(p.faith, (faiths.get(p.faith) ?? 0) + 1);
      h += `<h3>Faith <span class="legend">${esc(mf.name)}</span></h3>`;
      for (const [k, n] of [...faiths].sort((a, b) => b[1] - a[1])) h += `<div class="th"><span title="${esc(FAITHS[k]?.blurb ?? '')}">${esc(FAITHS[k]?.name ?? k)}</span><b>${n}</b></div>`;
      const saints = c.dead.filter((d) => d.saint);
      if (saints.length) h += `<div class="hint">Prayed to here: ${saints.map((d) => `<a class="who" data-p="${d.id}">${esc(d.first + ' ' + d.fam)}</a>`).join(', ')}.</div>`;
    }

    // who lives here, by people and by age
    const byRace = new Map<string, number>();
    const ages = [0, 0, 0];
    for (const p of c.pawns) {
      byRace.set(p.race, (byRace.get(p.race) ?? 0) + 1);
      const st = stage(c, p);
      ages[st < 3 ? 0 : st === 3 ? 1 : 2]++;
    }
    h += recordsHtml(c, me);
    h += `<h3>Peoples <span class="legend">${ages[0]} young · ${ages[1]} grown · ${ages[2]} old</span></h3>`;
    for (const [k, n] of [...byRace].sort((a, b) => b[1] - a[1])) {
      const R = RACES[k as keyof typeof RACES];
      h += `<div class="th"><span title="${esc(R?.blurb ?? '')}">${esc(n === 1 ? R?.name ?? k : R?.plural ?? k)}</span><b>${n}</b></div>`;
    }

    h += '<h3>Trades</h3>';
    let trades = '';
    for (const def of PROF_LIST) {
      const who = c.pawns.filter((p) => p.prof === def.k);
      const shown = who.slice(0, 3).map((p) => `<a class="who" data-p="${p.id}">${esc(p.first)}</a>`).join(', ');
      const more = who.length > 3 ? ` <span class="more" title="${esc(who.slice(3).map((p) => p.first).join(', '))}">+${who.length - 3} more</span>` : '';
      if (who.length) trades += `<div class="th trade"><span title="${esc(def.blurb)}">${esc(def.name)}${who.length > 1 ? ` <small>${who.length}</small>` : ''}</span><b>${shown}${more}</b></div>`;
    }
    h += trades || '<div class="hint">Nobody holds a trade yet.</div>';

    h += discoveriesBlock(c);
    h += expeditionsBlock(c, this.ui);

    h += marketBlock(c);

    h += '<h3>Stores</h3><div class="store">';
    for (const k in c.stock) {
      const n = c.stock[k as keyof typeof c.stock];
      if (n >= 0.5) h += `<div class="th"><span>${esc(RES_NAMES[k] ?? k)}</span><b>${Math.round(n)}</b></div>`;
    }
    h += '</div>';

    h += `<h3>Buildings <span class="legend">${c.blds.length}</span></h3>`;
    for (const b of c.blds) {
      const name = b.name ?? TPL[b.k]?.name ?? b.k;
      const living = b.beds.filter((x) => x).length;
      const sub = !b.built ? `Being built, ${Math.round(b.prog * 100)}%` : b.k === 'field' ? CROPS[b.crop ?? '']?.name ?? 'Fallow' : b.beds.length ? `${living} of ${b.beds.length} beds taken` : b.dmg > 25 ? 'Needs repair' : '';
      h += `<div class="row" data-b="${b.id}"><div class="n"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div><div class="v">${b.built ? '' : '<span class="tie kin">building</span>'}</div></div>`;
    }

    h += `<h3>The dead and departed <span class="legend">${c.dead.length}</span></h3>`;
    if (!c.dead.length) h += '<div class="hint">Nobody yet.</div>';
    for (let i = c.dead.length - 1; i >= 0; i--) h += this.deadRow(c, c.dead[i]);
    return h;
  }

  private deadRow(c: Colony, d: Dead): string {
    return `<div class="row gone" data-p="${d.id}">${face(c, d, 34)}<div class="n"><b>${esc(fullName(d))}</b><small class="plain">${esc(causeText(c, d))}</small></div><div class="v"><small>${shortDate(d.died)}</small></div></div>`;
  }

  // ---------- Card drawer ----------

  private drawCard(c: Colony, v: ViewState): void {
    const s = v.sel;
    let title = '';
    let body = '';
    if (s?.k === 'pawn') {
      const p = pawnById(c, s.id) ?? awayById(c, s.id);
      if (p) { this.ui.following = v.follow === p.id; this.ui.mine = v.me === p.id; this.ui.meId = v.me; this.ui.seen = v.seen; title = p.first; body = pawnCard(c, p, this.ui); }
    } else if (s?.k === 'dead') {
      const d = c.dead.find((x) => x.id === s.id);
      if (d) { title = d.left ? 'Gone from the colony' : 'In memory'; body = deadCard(c, d); }
    } else if (s?.k === 'guest') {
      const g = c.vis?.l.find((x) => x.id === s.id);
      if (g) { title = 'A guest'; body = guestCard(c, g); }
    } else if (s?.k === 'bld') {
      const b = c.blds.find((x) => x.id === s.id);
      if (b) { title = b.name ?? TPL[b.k]?.name ?? 'Building'; body = bldCard(c, b); }
    }
    const was = this.card.classList.contains('hidden');
    this.card.classList.toggle('hidden', !body);
    if (!body) { if (!was) this.hooks.layout(); return; }
    const key = s ? s.k + s.id : '';
    if (key !== this.selKey) {
      // a different subject: start at the top with everything folded
      this.selKey = key;
      this.ui.open.clear();
      this.ui.allRel = false;
      if (s?.k === 'pawn') { const p = pawnById(c, s.id) ?? awayById(c, s.id); if (p) body = pawnCard(c, p, this.ui); }
      this.cbody.scrollTop = 0;
    }
    this.settle(c);
    const fresh = key !== this.shownKey;
    this.shownKey = key;
    const inUi = document.activeElement instanceof HTMLElement && !!document.activeElement.closest('#side, #card');
    this.put($('ctitle'), esc(title));
    this.put(this.cbody, body);
    this.mark();
    // a card opened from the lists: the keyboard goes with it
    if (fresh && inUi && !this.cbody.contains(document.activeElement)) this.card.focus({ preventScroll: true });
    if (this.tabJump) {
      this.tabJump = false;
      const bar = this.cbody.querySelector<HTMLElement>('.ctabs');
      const page = bar?.nextElementSibling;
      if (bar && page) { const y = page.getBoundingClientRect().top - this.cbody.getBoundingClientRect().top + this.cbody.scrollTop - bar.offsetHeight; if (this.cbody.scrollTop > y) this.cbody.scrollTop = Math.max(0, y); }
    }
    if (was) this.hooks.layout();
  }
}

/** Neighbours in the colony panel: each town near us and how we stand with it, with who of theirs is here and who of ours is there. */
function neighboursBlock(c: Colony): string {
  const nb = c.nb;
  const list: { id: string; name: string }[] = (c.near ?? []).slice();
  if (nb) for (const id in nb.ties) if (!list.some((n) => n.id === id)) list.push({ id, name: nb.ties[id].name });
  if (!list.length) return '';
  let h = `<h3>Neighbours <span class="legend">${list.length} ${list.length === 1 ? 'town' : 'towns'} within a few days' road</span></h3>`;
  const since = (d: number): string => { const w = when(d * TICKS_PER_DAY); return `${SEASON_NAMES[w.season].toLowerCase()} of year ${w.year}`; };
  for (const n of list) {
    const t = nb?.ties[n.id];
    const war = c.wars?.[n.id];
    const sore = (c.grudge?.[n.id] ?? 0) >= 8;
    const tag = war ? '<span class="tie bad">At war</span>' : t?.ally !== undefined ? '<span class="tie kin">Allies</span>' : t?.kin !== undefined ? '<span class="tie love">Kin by marriage</span>'
      : t?.trib === 2 ? '<span class="tie player">Pays us tribute</span>' : t?.trib === 1 ? '<span class="tie bad">We pay tribute</span>' : t?.trade !== undefined ? '<span class="tie good">Trading</span>' : sore ? '<span class="tie bad">Bad blood</span>' : '<span class="tie">No dealings</span>';
    const lines: string[] = [];
    if (war) lines.push(`${war.ours ? 'We declared war' : 'They declared war'} on ${dateText(war.since)}`);
    if (t?.ally !== undefined) lines.push(`Allied since ${since(t.ally)}: if either is besieged, the other rides`);
    if (t?.kin !== undefined) lines.push(`Our houses were joined by marriage in ${since(t.kin)}`);
    if (t?.trib === 2) lines.push(`They send us tribute every season${t.tb ? ` (${t.tb} ${t.tb === 1 ? 'cart' : 'carts'} so far)` : ''}`);
    if (t?.trib === 1) lines.push(`We send them tribute every season${t.tb ? ` (${t.tb} ${t.tb === 1 ? 'cart' : 'carts'} so far)` : ''}`);
    if (t?.trade !== undefined) lines.push(`Trade agreement since ${since(t.trade)}${t.cv ? `: ${t.cv} ${t.cv === 1 ? 'caravan has' : 'caravans have'} come in from them` : ''}`);
    if (!war && sore) lines.push('There is bad blood between us');
    // who of theirs is here, and who of ours is there
    const here = (c.vis?.l ?? []).filter((v) => v.g === v.id && NB_INFO[v.k] && v.f === n.name);
    for (const v of here) lines.push(`Here now: <a class="who" data-g="${v.id}">${esc(v.first + (v.fam ? ' ' + v.fam : ''))}</a>, ${esc(NB_INFO[v.k].name.toLowerCase())}`);
    for (const a of nb?.away ?? []) if (a.to === n.name) lines.push(`There now: <a class="who" data-p="${a.pw.id}">${esc(fullName(a.pw))}</a>, ${a.k === 'tourney' ? 'riding in their tournament' : a.k === 'relief' ? 'gone to their aid' : a.k === 'wed' ? 'on the road, to marry there' : 'our envoy'}`);
    if (!lines.length) lines.push('Nothing stands between us yet, for good or ill');
    h += `<div class="xcard past"><div class="xhead"><b>${esc(n.name)}</b>${tag}</div>${lines.map((l) => `<small class="plain">${l}.</small>`).join('')}</div>`;
  }
  return h;
}

const RELIC_FX: Record<string, string> = { mood: 'It lifts the heart to see it', def: 'Those who fight for the colony stand a little firmer', dev: 'People come to pray before it', lore: 'The learned study it' };

/** Expeditions in the colony panel: the party out now and its tale so far, the relics in the hall, places a map has shown, and the expeditions before. */
function expeditionsBlock(c: Colony, ui: CardUi): string {
  const x = c.exp;
  const sent = Math.round(c.stats.expeditions ?? 0);
  let h = `<h3>Expeditions <span class="legend">${sent} sent${x && x.rel.length ? ` · ${x.rel.length} of ${RELIC_CAP} relics` : ''}</span></h3>`;
  if (!x || (!x.l.length && !x.done.length && !x.rel.length)) return h + '<div class="hint">No party has gone out yet. A few times a year, when the colony is at peace and fed, a handful of the bold are sent beyond its land to search an old ruin, a cave or a tomb.</div>';
  const who = (id: Id): string => { const p = person(c, id); return p ? `<a class="who" data-p="${p.id}">${esc(fullName(p))}</a>` : 'someone now gone'; };
  const tale = (beats: Ev[]): string => beats.map((e) => `<div class="beat"><small>${SEASON_NAMES[when(e.t).season].slice(0, 3)} ${when(e.t).day}</small><span>${linkNames(c, evText(c, e), [e.a, e.b])}</span></div>`).join('');
  const place = (s: { k: string; name: string; d: number; p: string; far: number }): string => `${esc(siteWord(s.k))}, ${s.far === 1 ? 'a day' : s.far + ' days'} away · ${esc(dangerWord(s.d))} · said to hold ${esc(promiseWord(s.p))}`;
  for (const q of x.l) {
    const state = q.m === 0 ? 'Mustering at the gate' : q.m === 1 ? 'Setting out' : q.m === 3 ? 'Home, walking in from the gate' : q.od ? 'Overdue: no word' : (awayWhere(c, q.pw[0]?.id ?? 0)?.where ?? 'Away');
    const day = awayWhere(c, q.pw[0]?.id ?? 0)?.day ?? 0;
    h += `<div class="xcard"><div class="xhead"><b>${esc(q.site.name[0].toUpperCase() + q.site.name.slice(1))}</b><span class="tie away">${day ? `Day ${day}` : 'Today'}</span></div>`;
    h += `<small>${place(q.site)}</small><small class="plain">${esc(state)}</small>`;
    h += `<div class="xwho">${q.ids.map((id, i) => `${who(id)} <i>${esc(q.fallen.includes(id) ? 'fell' : roleWord(q.ro[i]))}</i>`).join(' · ')}</div>`;
    h += tale(q.beats) + '</div>';
  }
  for (const r of x.rel) {
    h += `<div class="row disc relic"${r.i >= 0 ? ` data-tile="${r.i}"` : ''}><div class="n"><b>${esc(r.name[0].toUpperCase() + r.name.slice(1))}</b><small class="wrap">Brought home from ${esc(r.from)} by ${who(r.by)} · ${r.i >= 0 ? (c.blds.find((b) => b.id === c.sb[r.i])?.k === 'hall' ? 'on show in the hall' : 'on show in the castle hall') : 'put away safe'}</small><small class="plain wrap">${esc(RELIC_FX[r.fx] ?? '')}.</small></div><div class="yr">${shortDate(r.t)}</div></div>`;
  }
  for (const s of x.sites) h += `<div class="hint">A map shows the way to <b>${esc(s.name)}</b>: ${place(s)}.</div>`;
  for (let i = x.done.length - 1; i >= 0; i--) {
    const d = x.done[i];
    const key = 'x' + d.id;
    const open = ui.open.has(key);
    h += `<div class="xcard past"><div class="xhead" data-open="${key}"><b>${esc(d.site.name[0].toUpperCase() + d.site.name.slice(1))}</b><span class="yr">${SEASON_NAMES[when(d.t0).season]} ${when(d.t0).day}, year ${when(d.t0).year} ${open ? '▾' : '▸'}</span></div>`;
    h += `<small class="plain">${esc(outcomeWord(d.out))} · led by ${who(d.lead)} · party of ${d.ids.length}</small>`;
    if (open) h += `<div class="xwho">${d.ids.map((id) => who(id)).join(' · ')}</div>` + tale(d.beats);
    h += '</div>';
  }
  void RELIC_KINDS;
  return h;
}

/** The market in the colony panel: when it is, what things cost, what changed hands last time, and how full people's purses are. */
function marketBlock(c: Colony): string {
  const open = marketOpen(c);
  const d = daysToMarket(c);
  const when = open ? 'open now' : c.pawns.length < MARKET_POP ? '' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
  let h = `<h3>Market${when ? ` <span class="legend">${when}</span>` : ''}</h3>`;
  if (c.pawns.length < MARKET_POP && !c.mkt?.n) return h + `<div class="hint">A town of ${MARKET_POP} or more holds a market in its square every seventh day.</div>`;
  h += '<div class="hint">Every seventh day in the square, from eight in the morning until three. The well-off buy the best on the table; a tenth of every sale goes to the treasury.</div>';
  let last: Ev | undefined;
  for (let i = c.log.length - 1; i >= 0; i--) if (c.log[i].k === 'market') { last = c.log[i]; break; }
  if (last) h += `<div class="th"><span>Last market day</span><b>${last.n ?? 0} silver changed hands</b></div>`;
  for (const w of WARES) {
    const m = priceMult(c, w);
    const cls = m >= 1.3 ? 'down' : m <= 0.8 ? 'up' : '';
    const note = m >= 1.3 ? ' (dear)' : m <= 0.8 ? ' (cheap)' : '';
    h += `<div class="th"><span>${esc(wareName(w.k))}</span><b class="${cls}">${priceOf(c, w).toFixed(2)} silver${note}</b></div>`;
  }
  // purses: the poorest tenth, the middle, the richest tenth of the grown
  const coins = c.pawns.filter((p) => !p.thrall && stage(c, p) >= 3).map((p) => p.coin).sort((a, b) => a - b);
  if (coins.length >= 5) {
    const at = (q: number): number => Math.round(coins[Math.min(coins.length - 1, Math.floor(q * coins.length))]);
    h += `<div class="th"><span title="Silver in hand: the poorest tenth, the middle, the richest tenth">Purses</span><b>${at(0.1)} · ${at(0.5)} · ${at(0.9)} silver</b></div>`;
  }
  return h;
}

/**
 * What the colony has discovered, in the order it came: who worked it out and when, what it does,
 * and whether its building stands yet; then the lore gathering toward the next, and what the
 * neighbours have told of.
 */
function discoveriesBlock(c: Colony): string {
  const t = c.tech;
  const got = t?.got ?? [];
  let h = `<h3>Discoveries <span class="legend">${got.length} of ${TECH_LIST.length}</span></h3>`;
  if (!got.length) h += "<div class=\"hint\">Nothing yet. Lore gathers from the elders, the learned, the books on people's shelves and the schoolhouse; in time someone will work something out.</div>";
  for (const g of got) {
    const d = TECHS[g.k];
    if (!d) continue;
    const who = person(c, g.a);
    // its building: standing, going up, or not yet begun
    let b = undefined as (typeof c.blds)[number] | undefined;
    for (const k of d.bld) { b = c.blds.find((x) => x.k === k && x.built) ?? c.blds.find((x) => x.k === k); if (b) break; }
    const bname = b ? (TPL[b.k]?.name ?? b.k).toLowerCase() : d.bld.length ? (g.k === 'milling' ? 'mill' : (TPL[d.bld[0]]?.name ?? '').toLowerCase()) : '';
    const where = !d.bld.length ? (g.k === 'irrigation' ? 'Ditches along the fields' : 'Clover on the headlands') : !b ? `No ${bname} yet` : b.built ? `The ${bname} stands` : `The ${bname} is going up, ${Math.round(b.prog * 100)}%`;
    const by = who ? `<a class="who" data-p="${who.id}">${esc(fullName(who))}</a>` : 'someone now gone';
    const from = g.from ? ` (heard of from ${esc(g.from)})` : '';
    h += `<div class="row disc"${b ? ` data-b="${b.id}"` : ''}><div class="n"><b>${esc(d.name)}</b><small class="wrap">Worked out by ${by}${from} · ${esc(where)}</small><small class="plain wrap">${esc(d.blurb)}</small></div><div class="yr">${shortDate(g.t)}</div></div>`;
  }
  if (t) {
    const next = nextTech(c);
    if (next) {
      const cost = costOf(c, next);
      const pct = Math.max(0, Math.min(100, Math.round((t.lore / cost) * 100)));
      h += `<div class="lore" title="Lore gathers from the elders, the learned, the books on people's shelves, the schoolhouse${t.vol || got.some((g) => g.k === 'printing') ? ' and the press' : ''}."><div class="th dimrow"><span>Toward the next discovery</span><b>${pct}%</b></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;
    } else if (got.length < TECH_LIST.length) h += '<div class="hint">Nothing new is within reach until the colony has more to build on.</div>';
    const heard = Object.entries(t.heard);
    if (heard.length) h += `<div class="hint">Talked of by the neighbours: ${heard.map(([k, from]) => `${esc((TECHS[k]?.name ?? k).toLowerCase())} (${esc(from)})`).join(', ')}. What others already know comes easier.</div>`;
    if (t.vol) h += `<div class="th"><span>The Chronicle of ${esc(c.name)}</span><b>${t.vol} ${t.vol === 1 ? 'volume' : 'volumes'}</b></div>`;
    let glazed = 0;
    for (const b of c.blds) if (b.gl) glazed++;
    if (glazed) h += `<div class="th"><span>Homes with glass in the windows</span><b>${glazed}</b></div>`;
  }
  return h;
}
