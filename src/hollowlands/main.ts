// Hollow Lands viewer: the controller. For now the colony runs right here in the browser
// (the shared server comes later). This file owns the clock: it is the only place that
// steps the sim. The map and the panels only ever read the colony.
//
//   /hollow-lands/?seed=1&pop=16&race=dwarf&pre=30
//     seed  world seed (default 1)        pop  starting colonists (default 40)
//     race  main people (optional)        pre  game days to fast-forward before showing

import { givePet } from './sim/herd';
import { HARD_CAP, MAX_OWNED, DEFAULT_MS_PER_DAY, TICKS_PER_DAY } from './config';
import { RACES } from './sim/data/races';
import { heirsOf } from './sim/player';
import { connect, fetchRegion, myHash, myId, regionMines, regionNames, regionPacts, regionSeed, useColony, type Live, type RegionSite } from './net';
import { WorldView } from './view/world';
import { forcePact } from './sim/neigh';
import { createColony, step, type Colony, type Ev, type Id, type RaceK } from './sim/index';
import { checkSpec, type PawnSpec } from './sim/create';
import { ageYears, awayById, fullName, ownedPawn, pawnById } from './sim/pawn';
import { startNat } from './sim/nature';
import { forceScene } from './dev/scenes';
import type { Dead, Pawn, XSite } from './sim/types';
import { callParty } from './sim/exped';
import { WEIGHT, dateText, evText, raceName } from './text';
import { askOpen, fetchLook, openLookDialog, openWishDialog, sendLook, wishButton, type LookInfo } from './view/asks';
import { Creator, randomSpec } from './view/creator';
import { PixelCreator } from './view/iso/editor';
import { MapView } from './view/map';
import { loadFaces, pixelFace } from './view/iso/faces';
import { IsoView } from './view/iso/isoView';
import { usePixelFaces } from './view/card';
import { Panels, type Sel } from './view/panels';
import { causeText, esc } from './view/words';
import { ITEMS } from './sim/data/items';
import { SKILL_NAMES } from './sim/types';
import { ITEM_TOTAL, collectionHtml } from './view/gearView';
import { bestsAfter, gains, ordinal, keepQuests, levelOf, questsOf, snapOf, type Bests, type Snap } from './view/sheet';

/** Real milliseconds per tick at 1x: the pace the shared world will run at. */
const TICK_MS = DEFAULT_MS_PER_DAY / TICKS_PER_DAY;
const SPEEDS = [0, 1, 6, 60, 600];
/** Most real milliseconds a frame may spend stepping the sim, so the page stays smooth. */
const BUDGET_MS = 12;

const q = new URLSearchParams(location.search);
const num = (k: string, d: number, lo: number, hi: number): number => {
  const v = Number(q.get(k));
  return q.has(k) && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : d;
};
const raceQ = q.get('race') ?? '';
const opts = { seed: num('seed', 1, 0, 4294967295), pop: num('pop', 40, 2, HARD_CAP), race: raceQ in RACES ? (raceQ as RaceK) : undefined };

/** Local play: a colony made in this browser from a seed. Otherwise the shared live colony, if there is one. */
const wantLocal = q.has('seed') || q.has('local') || q.has('pre');
let live: Live | null = null;
/** when a join was sent, and whether we are already asking the server about it */
let pendingAt = 0;
let asking = false;
let region: RegionSite[] = [];
/** id of the colony on screen (live play) */
let here = '';
let c: Colony = createColony(wantLocal ? opts : { seed: 1, pop: 2 });
let speed = 1;
/** Part of a tick already played, 0..1. The map draws at tick (c.tick - 1 + acc). */
let acc = 0;
let sel: Sel = null;
let follow: Id = 0;
let ui: Panels | null = null;

// the isometric pixel view is the look; the old top-down view is kept for ourselves behind ?look=classic
const map: MapView | IsoView = q.get('look') === 'classic' ? new MapView() : new IsoView();
const loading = document.getElementById('loading');
const loadMsg = document.getElementById('loadmsg');

function setSpeed(s: number): void {
  if (live) return;
  speed = SPEEDS.includes(s) ? s : 1;
  ui?.touch();
}

function setSel(next: Sel): void {
  sel = next;
  map.selected = next?.k === 'pawn' ? next.id : 0;
  map.selectedGuest = next?.k === 'guest' ? next.id : 0;
  map.selectBld(next?.k === 'bld' ? next.id : 0);
  if (!next || next.k !== 'pawn' || next.id !== follow) setFollow(0);
  ui?.touch();
}

function setFollow(id: Id): void {
  follow = id;
  map.followId = id;
  ui?.touch();
}

/** Open the card for anyone the colony has known. The dead get a memorial. */
function openPerson(id: Id, focus = true): void {
  if (pawnById(c, id) || awayById(c, id)) {
    setSel({ k: 'pawn', id });
    if (focus && follow !== id && pawnById(c, id)) map.focusPawn(id, 1.2);
  } else if (c.dead.some((d) => d.id === id)) {
    setSel({ k: 'dead', id });
  }
}

/** a tile just picked, to be brought out from under the card once it is open */
let showAt: [number, number] | null = null;
function showNow(): void {
  if (!showAt || !(map instanceof IsoView)) return;
  map.reveal(showAt[0], showAt[1]);
  showAt = null;
}

function layout(): void {
  if (!ui) return;
  const had = map.inset.right + map.inset.bottom;
  map.inset = ui.insets();
  if (map.inset.right + map.inset.bottom > had) showNow();
  // the map's own buttons keep clear of an open card
  const mc = document.getElementById('mapctl');
  if (mc) mc.style.right = `${ui.phone() ? 8 : (map.inset.right || 0) + 12}px`;
}

/** The map's buttons: zoom, back to the town, and the roofs. */
function bindMap(): void {
  const el = document.getElementById('mapctl');
  if (!el || !(map instanceof IsoView)) return;
  const iso = map;
  el.classList.remove('hidden');
  el.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (k) mapKey(iso, k);
  });
}
function mapKey(iso: IsoView, k: string): void {
  if (k === 'in') iso.zoomBy(1);
  else if (k === 'out') iso.zoomBy(-1);
  else if (k === 'home') { setFollow(0); iso.home(); }
  else if (k === 'roofs') {
    iso.roofsOff = !iso.roofsOff;
    const b = document.querySelector('#mapctl [data-k="roofs"]');
    b?.classList.toggle('on', iso.roofsOff);
    b?.setAttribute('aria-pressed', String(iso.roofsOff));
  }
}

/** A few words for someone who has never been here, once. */
function hello(): void {
  if (store.get('hl.hello') || myPawn() || myDead() || regionMines.length || q.has('who')) return;
  const el = document.createElement('div');
  el.id = 'hello';
  el.className = 'panel';
  el.innerHTML = `<b>Welcome to ${esc(c.name)}</b><span>Everyone here lives their own life, whether anyone is watching or not. Click a person or a building to look closer. Make a colonist of your own and they will live here too.</span><div><button class="btn go" data-h="make">Make your colonist</button><button class="btn" data-h="look">Look around</button></div>`;
  el.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-h]')?.dataset.h;
    if (!k) return;
    store.set('hl.hello', '1');
    el.remove();
    if (k === 'make' && !pending) openCreator();
  });
  document.body.appendChild(el);
}

// ---------- My colonist ----------
// Each browser may have one colonist of its own in a colony. Until there is a server, this
// page stands in for it: it queues the "join" input (the one write the page makes to the
// colony) and remembers who is ours in localStorage.

const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* private mode: live without it */ } },
  del(k: string): void { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
};
/** This browser's public id: colonists it makes carry it as `owner`. */
let me: string = store.get('hl_me') ?? ((): string => {
  const id = 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  store.set('hl_me', id);
  return id;
})();
/** Where the colonist made for this colony seed is remembered (spec, join tick, id). */
const mineKey = `hl_mine_${opts.seed}`;
/** A join is queued and the colonist has not walked in yet. */
let pending = false;
/** My colonist's id (living, or else the last one dead or gone), 0 for none. */
let meId: Id = 0;
/** The memorial banner the player has closed. */
let dismissed: Id = 0;
let mineHtml = '';
let nextMine = 0;
let toastTimer = 0;

const myPawn = (): Pawn | null => ownedPawn(c, me) ?? null;
function myDead(): Dead | null {
  for (let i = c.dead.length - 1; i >= 0; i--) if (c.dead[i].owner === me) return c.dead[i];
  return null;
}

// the pixel view's portraits are the map's own figures
if (map instanceof IsoView) { usePixelFaces(pixelFace); loadFaces(() => ui?.touch()); }

// the pixel view's creator by default; ?look=classic keeps the classic creator
const creatorHooks = { send: (spec: PawnSpec, want = ''): Promise<string> => { if (live) wishLook(want); return join(spec); }, looks: (): boolean => !!live, colony: (): Colony | null => c ?? null };
const creator = new URLSearchParams(location.search).get('look') !== 'classic' ? new PixelCreator(creatorHooks) : new Creator(creatorHooks);

/** Send a colonist in: they walk in off the road on the tick given (the next one by default). */
function join(spec: PawnSpec, at = c.tick + 1, remember = true): Promise<string> {
  if (live) {
    // the server decides; the colonist reaches every browser through the sync
    pending = true;
    pendingAt = performance.now();
    syncMine();
    const lv = live;
    return human().then((token) => lv.join(spec, token)).then((err) => {
      if (!err) return '';
      pending = false;
      toast(err);
      syncMine();
      return err;
    });
  }
  c.inq.push({ t: at, k: 'join', spec, owner: me });
  pending = true;
  if (remember) store.set(mineKey, JSON.stringify({ spec, t: at }));
  syncMine();
  return Promise.resolve('');
}

/** My colonists who live in other colonies than the one on screen: where, and what they are called. */
function elsewhere(): { id: string; town: string; name: string }[] {
  if (!live) return [];
  return regionMines.filter((id) => id !== here).map((id) => ({ id, town: region.find((s) => s.id === id && !s.dead)?.name ?? '', name: regionNames[id] ?? '' })).filter((x) => x.town);
}
/** Colonies with a colonist of mine, and that colonist's name (for the world map). */
function myTowns(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of regionMines) out[id] = regionNames[id] ?? '';
  const p = myPawn();
  if (p && here) out[here] = fullName(p);
  return out;
}

function goToMine(): void {
  const p = myPawn();
  if (!p) return;
  openPerson(p.id, false);
  setFollow(p.id);
  map.focusPawn(p.id, 1.6);
}

function toast(text: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('off');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add('off'), 4500);
}

/** Keep the button, the banner and the map marker in step with what has become of my colonist. */
function syncMine(): void {
  const p = myPawn();
  if (p && live && here && store.get('hl.col') !== here) store.set('hl.col', here);
  const d = p ? null : myDead();
  meId = p?.id ?? d?.id ?? 0;
  map.mineId = p?.id ?? 0;
  // nobody of mine here, but somebody elsewhere: say who and where, so they are never lost
  const others = p ? [] : elsewhere();
  const full = !p && !pending && others.length >= MAX_OWNED;
  const label = pending && !p ? 'On the road…' : p?.ask ? 'A choice awaits' : p ? 'My colonist' : full ? 'Go to my colonist' : others.length ? 'Make a second colonist' : d ? 'Make a new colonist' : 'Make your colonist';
  const away = others.map((o) => `<span class="t mine"><i class="pm">◆</i> ${o.name ? `Your colonist <b>${esc(o.name)}</b> lives` : 'You have a colonist'} in <b>${esc(o.town)}</b>.</span><button class="btn sm go" data-m="go" data-c="${o.id}">Go to ${esc(o.town)}</button><i class="brk"></i>`).join('');
  const banner = away + (!p && !pending && d && dismissed !== d.id
    ? (d.left && (d.cause === 'moved' || d.cause === 'settled') && live
      ? `<span class="t"><b>${esc(fullName(d))}</b> set out for another colony on ${dateText(d.died)}.</span><button class="btn sm go" data-m="follow">Follow them</button>`
      : `<span class="t"><b>${esc(fullName(d))}</b> ${d.left ? 'was lost to the colony' : 'died'} on ${dateText(d.died)}: ${esc(causeText(c, d).toLowerCase())}.</span>`) + `<button class="btn sm" data-m="view">Remember them</button>${heirsOf(c, me).slice(0, 3).map((x) => `<button class="btn sm go" data-m="heir" data-id="${x.id}">Carry on as ${esc(x.first)}</button>`).join('')}${full ? '' : '<button class="btn sm" data-m="new">Make a new colonist</button>'}<button class="icon" data-m="x" title="Close" aria-label="Close">&times;</button>`
    : '');
  const html = label + '|' + (p ? 'has' : '') + '|' + banner;
  if (html === mineHtml) return;
  mineHtml = html;
  const btn = document.getElementById('mine');
  if (btn) {
    btn.textContent = label;
    btn.className = p ? 'has' : pending ? 'wait' : '';
  }
  const mem = document.getElementById('memorial');
  if (mem) {
    mem.innerHTML = banner;
    mem.classList.toggle('hidden', !banner);
  }
  ui?.touch();
}

/** After each frame: has the colonist we sent arrived (or been turned away)? */
/** The level my colonist had when last looked at, to say so when it goes up. */
let myLevel = 0;
let myQuests: string[] | null = null;
let myWatched = 0;
/** What my colonist had when last looked at, to float what they gain over their head. */
let mySkills: number[] = [];
let myCoin = 0;
let myLogAt = 0;
let myItems = 0;
let myQuestOn = '';

/** Kinds of item my colonists have ever held (this browser, any town, any life). */
let seenSet: Set<string> | null = null;
function seenItems(): Set<string> {
  if (!seenSet) {
    seenSet = new Set();
    try { const j = JSON.parse(store.get('hl.items') ?? '[]') as unknown; if (Array.isArray(j)) for (const k of j) if (typeof k === 'string' && ITEMS[k]) seenSet.add(k); } catch { /* start over */ }
  }
  return seenSet;
}

/** A word that rises from my colonist and fades: what they just gained. */
function floatUp(text: string, cls = ''): void {
  const at = map.screenOf(meId);
  const host = document.getElementById('floats');
  if (!at || !host || host.childElementCount > 6) return;
  // only where they can be seen: nothing floats in from off the edge of the map
  if (at.x < 20 || at.y < 80 || at.x > window.innerWidth - 20 || at.y > window.innerHeight - 20) return;
  const el = document.createElement('div');
  el.className = 'float ' + cls;
  el.textContent = text;
  el.style.left = `${Math.round(at.x)}px`;
  el.style.top = `${Math.round(at.y - 46 - host.childElementCount * 18)}px`;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 2600);
}

/** Skills, silver, things and quests: what has my colonist gained since the last look? */
function watchGains(p: Pawn, first: boolean): void {
  const sk = p.sk.map((v) => Math.floor(v || 0));
  const coin = Math.floor(p.coin);
  const seen = seenItems();
  let fresh = false;
  for (const i of p.items ?? []) if (!seen.has(i[0])) { seen.add(i[0]); fresh = true; if (!first && ITEMS[i[0]]) { toast(`${p.first} has a new thing: ${ITEMS[i[0]].name}`); floatUp(ITEMS[i[0]].name, 'gold'); } }
  if (fresh) store.set('hl.items', JSON.stringify([...seen]));
  const qOn = p.quest && p.quest[2] > c.tick ? p.quest[0] : '';
  if (!first) {
    for (let i = 0; i < sk.length; i++) if (sk[i] > (mySkills[i] ?? sk[i])) floatUp(`+${sk[i] - mySkills[i]} ${SKILL_NAMES[i]}`, 'up');
    if (coin >= myCoin + 5) floatUp(`+${coin - myCoin} silver`, 'coin');
    if (myQuestOn && !qOn && p.bio.length && p.bio[p.bio.length - 1].k === 'quest') { toast(`${p.first} did what they set out to do`); floatUp('Quest done', 'gold'); }
  }
  // what I leaned on them to do has come about
  const logAt = c.logBase + c.log.length;
  if (!first) for (let i = Math.max(0, myLogAt - c.logBase); i < c.log.length; i++) {
    const e = c.log[i];
    if ((e.k === 'urged' || e.k === 'gave_item') && e.a === p.id) { toast('It happened: ' + evText(c, e)); floatUp(e.k === 'gave_item' ? 'Gift given' : 'Done', 'gold'); }
  }
  myLogAt = logAt;
  mySkills = sk; myCoin = coin; myItems = p.items?.length ?? 0; myQuestOn = qOn;
}

function watchLevel(): void {
  const p = myPawn();
  if (!p) { myLevel = 0; myQuests = null; myWatched = 0; return; }
  const qKey = `hl.q.${here}.${p.id}`;
  if (myWatched !== p.id) {
    // somebody new to watch (a first look, an heir, another town): nothing they already hold is news
    myWatched = p.id;
    let had: string[] = [];
    try { const j = JSON.parse(store.get(qKey) ?? '[]') as unknown; if (Array.isArray(j)) had = j.filter((x): x is string => typeof x === 'string'); } catch { /* start over */ }
    keepQuests(p.id, had);
    myQuests = questsOf(c, p).done;
    keepQuests(p.id, myQuests);
    store.set(qKey, JSON.stringify(myQuests));
    myLevel = levelOf(p).lv;
    watchGains(p, true);
    return;
  }
  watchGains(p, false);
  const lv = levelOf(p).lv;
  const done = questsOf(c, p).done;
  const fresh = done.filter((q) => !myQuests!.includes(q));
  if (fresh.length) { keepQuests(p.id, done); store.set(qKey, JSON.stringify(done)); }
  if (lv > myLevel) floatUp(`Level ${lv}`, 'gold');
  if (lv > myLevel) toast(fresh.length ? `${p.first} reached level ${lv} and passed a milestone: ${fresh[0]}` : `${p.first} reached level ${lv}`);
  else if (fresh.length) toast(`${p.first} passed a milestone: ${fresh[0]}`);
  myLevel = Math.max(myLevel, lv);
  myQuests = done;
}

function watchMine(now: number): void {
  if (pending) {
    const p = myPawn();
    if (p) {
      pending = false;
      const saved = store.get(mineKey);
      if (saved) { try { store.set(mineKey, JSON.stringify({ ...JSON.parse(saved), id: p.id })); } catch { /* keep the old record */ } }
      syncMine();
      goToMine();
      toast(`${p.first} walks in from the road`);
      void refreshLook();
    } else if (live) {
      // the server accepted them; they reach this browser with the next sync. Only if they are
      // long overdue, ask the server what became of them.
      if (now - pendingAt > 90_000 && !asking) {
        asking = true;
        void fetch(`/api/hl/c/${here}/me?f=${myId()}`, { cache: 'no-store' }).then((r) => r.json()).then((s: { status?: string }) => {
          asking = false;
          if (s.status === 'none') { pending = false; syncMine(); toast('They never arrived. Please try again.'); }
          else pendingAt = now;
        }, () => { asking = false; pendingAt = now; });
      }
    } else if (!c.inq.some((e) => e.k === 'join' && e.owner === me)) {
      // the sim took the input and made nobody: the colony is full
      pending = false;
      store.del(mineKey);
      syncMine();
      toast('The colony had no room for them. Try again later.');
    }
  }
  if (now >= nextMine) { nextMine = now + 400; syncMine(); watchLevel(); }
}

/**
 * The colony is rebuilt from its seed on every load, so a colonist made earlier is gone.
 * Send the remembered one in again, on the tick they first arrived if that is still ahead.
 */
function rejoin(): void {
  if (live || myPawn() || myDead()) return;
  try {
    const saved = JSON.parse(store.get(mineKey) ?? 'null') as { spec: PawnSpec; t: number } | null;
    if (saved && checkSpec(saved.spec).ok) join(saved.spec, Math.max(c.tick + 1, saved.t || 0), false);
  } catch { store.del(mineKey); }
}

/**
 * While you were away: what happened to my colonist since this browser last looked.
 * The colony itself only remembers a few days, so older events come from the server's archive.
 */
async function digest(force = false): Promise<void> {
  const mine = myPawn();
  if (!mine || (!live && !force)) return;
  const key = 'hl.seen.' + here;
  // first visit on this browser: look back over the last few days of their life (from arrival at most)
  let seen = force ? 0 : Number(store.get(key)) || 0;
  if (!seen) {
    const arrived = mine.bio.find((b) => b.k === 'arrived' || b.k === 'heir')?.t ?? 0;
    seen = Math.max(arrived - 1, c.tick - TICKS_PER_DAY * (force ? 10 : 5));
  }
  store.set(key, String(c.tick));
  // what they have gained since this browser last showed them (level, skills, deeds, standing, silver).
  // The look is only put away when the box is shown, so a gain is never swallowed unseen.
  watchLevel();
  const snapKey = `hl.snap.${here}.${mine.id}`;
  const nowSnap = snapOf(c, mine);
  let won: [string, boolean][] = [];
  try { const old = JSON.parse(store.get(snapKey) ?? 'null') as Snap | null; if (old && Array.isArray(old.sk)) won = gains(old, nowSnap, mine.id); else if (!old) store.set(snapKey, JSON.stringify(nowSnap)); } catch { /* a fresh start */ }
  const bigNews = won.some(([t]) => /^(Level|Milestone|New:|Their dream|Feat|Now called|Overtook|Passed by)/.test(t));
  if (!force && c.tick - seen < TICKS_PER_DAY && !bigNews) return;
  store.set(snapKey, JSON.stringify(nowSnap));
  // personal bests and the run of days visited
  const bestKey = `hl.best.${here}.${mine.id}`;
  const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let oldBest: Bests | null = null;
  try { oldBest = JSON.parse(store.get(bestKey) ?? 'null') as Bests | null; } catch { /* a fresh start */ }
  const { best, news } = bestsAfter(oldBest && typeof oldBest.streak === 'number' ? oldBest : null, nowSnap, iso(new Date()), iso(new Date(Date.now() - 864e5)));
  store.set(bestKey, JSON.stringify(best));
  // everything in the window: what is still in the colony's log, plus older events from the archive
  let events: Ev[] = c.log.slice();
  const keyOf = (e: Ev): string => e.t + e.k + (e.a ?? '') + (e.b ?? '');
  if (live && (c.log[0]?.t ?? 0) > seen) {
    try {
      for (const q of [`who=${mine.id}`, '']) {
        const r = await fetch(`/api/hl/c/${here}/events${q ? '?' + q : ''}`, { cache: 'no-store' });
        if (!r.ok) continue;
        const old = ((await r.json()) as { events?: Ev[] }).events ?? [];
        const have = new Set(events.map(keyOf));
        events = [...old.filter((e) => !have.has(keyOf(e))), ...events];
      }
    } catch { /* the archive is a bonus */ }
  }
  const inWindow = events.filter((e) => e.t > seen).sort((x, y) => x.t - y.t);
  // their people: partner, parents, children, friends
  const circle = new Set<number>([mine.sp, mine.mo, mine.fa].filter(Boolean));
  for (const o of [...c.pawns, ...c.dead]) if (o.mo === mine.id || o.fa === mine.id) circle.add(o.id);
  for (const k in mine.rel) if (mine.rel[k].f === 1 || mine.rel[k].k) circle.add(Number(k));
  const theirs = (e: Ev): boolean => e.a === mine.id || e.b === mine.id;
  const kin = (e: Ev): boolean => !theirs(e) && ((e.a !== undefined && circle.has(e.a)) || (e.b !== undefined && circle.has(e.b)));
  const own = inWindow.filter((e) => theirs(e) && (WEIGHT[e.k] ?? 0) >= 1);
  const near = inWindow.filter((e) => kin(e) && (WEIGHT[e.k] ?? 0) >= 2);
  // the colony at large: only what everyone would be talking about
  const BIG = new Set(['raid', 'death', 'looted', 'seized', 'rescued', 'hero', 'rout', 'war_declared', 'war_on_us', 'warband', 'peace_sued', 'peace_made', 'settlers', 'founded', 'ruler', 'usurped', 'coup', 'election', 'outbreak', 'fire', 'fire_spread', 'berserk_hit', 'murder', 'trial', 'saint', 'schism', 'joined', 'blight', 'raidout', 'raidback', 'match', 'discovery', 'firstbuilt']);
  const colony = inWindow.filter((e) => !theirs(e) && !kin(e) && BIG.has(e.k));
  if (!own.length && !near.length && !colony.length && !won.length) { if (force) toast('Nothing much has happened lately.'); return; }
  const count = (k: string): number => inWindow.filter((e) => e.k === k).length;
  const deaths = count('death');
  const births = count('birth');
  const raids = count('raid');
  const tally = [deaths ? `${deaths} died` : '', births ? `${births} ${births === 1 ? 'was' : 'were'} born` : '', raids ? `${raids} ${raids === 1 ? 'raid' : 'raids'}` : '', count('war_declared') + count('war_on_us') ? 'war broke out' : '', count('settlers') ? 'settlers set out' : ''].filter(Boolean).join(' · ');
  const rows = (list: Ev[], max: number): string => list.slice(-max).map((e) => `<div class="wrow"><span>${esc(dateText(e.t))}</span><b style="font-weight:500">${esc(evText(c, e))}</b></div>`).join('');
  const big = own.filter((e) => (WEIGHT[e.k] ?? 0) >= 2);
  const mineRows = rows(big.length >= 6 ? big : own, 25);
  const days = Math.round((c.tick - seen) / TICKS_PER_DAY);
  const el = document.createElement('div');
  el.id = 'world';
  el.innerHTML = `<div class="wbox panel"><div class="whead"><b>${force ? 'Lately' : 'While you were away'}</b><span>${days >= 1 ? `${days} game ${days === 1 ? 'day' : 'days'}` : 'The last few hours'} in ${esc(c.name)}${tally ? ': ' + esc(tally) : ''}</span><button class="icon" data-x title="Close" aria-label="Close">&times;</button></div><div class="wlist">` +
    `<div class="gains"><span class="glv">Level ${nowSnap.lv}</span>${nowSnap.rank ? `<span>${ordinal(nowSnap.rank)} in town</span>` : ''}${best.streak >= 2 ? `<span class="streak" title="Days in a row you have looked in">${best.streak} days running</span>` : ''}${news.map((t) => `<span class="best">${esc(t)}</span>`).join('')}${won.map(([t, good]) => `<span class="${good ? 'up' : 'down'}">${esc(t)}</span>`).join('')}${won.length || news.length ? '' : '<span>A steady stretch: nothing lost, nothing won</span>'}</div>` +
    (mineRows ? `<h3 class="wsec">${esc(mine.first)}</h3>${mineRows}` : `<h3 class="wsec">${esc(mine.first)}</h3><div class="wrow"><span></span><b style="font-weight:500">A quiet stretch for them.</b></div>`) +
    (near.length ? `<h3 class="wsec">Their people</h3>${rows(near, 15)}` : '') +
    (colony.length ? `<h3 class="wsec">In the colony</h3>${rows(colony, 20)}` : '') +
    '</div></div>';
  el.addEventListener('click', (e) => { if (e.target === el || (e.target as HTMLElement).closest('[data-x]')) el.remove(); });
  document.body.appendChild(el);
}

interface Turnstile { render(el: HTMLElement, o: object): string; remove(id: string): void }
const turnstile = (): Turnstile | undefined => (window as unknown as { turnstile?: Turnstile }).turnstile;

/**
 * Cloudflare's are-you-a-person check, shown only when the server asks for it. Resolves with the token, or '' when the
 * player closes it (the server then says the check is needed). If it cannot load or fails, it says so and offers another try.
 */
function humanCheck(siteKey: string): Promise<string> {
  return new Promise((done) => {
    const el = document.createElement('div');
    el.id = 'world'; el.className = 'humanck';
    el.innerHTML = '<div class="wbox panel" role="dialog" aria-modal="true" aria-label="Checking you are a person" style="width:min(380px,100%)"><div class="whead"><b>One moment</b><span>Checking you are a person</span><button class="icon" data-x title="Close" aria-label="Close">&times;</button></div><div class="human" style="min-height:66px"></div><div class="hfail" hidden><p class="hint" role="alert"></p><button class="btn sm go" data-again>Try again</button></div></div>';
    const box = el.querySelector('.human') as HTMLElement;
    const fail = el.querySelector('.hfail') as HTMLElement;
    const before = document.activeElement as HTMLElement | null;
    let widget = '';
    let over = false;
    let wait = 0;
    const clear = (): void => {
      clearTimeout(wait);
      if (widget) { try { turnstile()?.remove(widget); } catch { /* already gone */ } widget = ''; }
      box.innerHTML = '';
    };
    const end = (token: string): void => {
      if (over) return;
      over = true;
      clear();
      el.remove();
      window.removeEventListener('keydown', key, true);
      if (before && document.contains(before)) before.focus({ preventScroll: true });
      done(token);
    };
    const failed = (why: string): void => {
      if (over) return;
      clear();
      (fail.querySelector('p') as HTMLElement).textContent = why;
      fail.hidden = false;
      box.hidden = true;
    };
    const show = (): void => {
      if (over || !fail.hidden || widget) return;
      const ts = turnstile();
      if (!ts) { failed(BLOCKED); return; }
      clearTimeout(wait);
      try {
        widget = ts.render(box, {
          sitekey: siteKey, theme: 'dark', callback: end,
          'error-callback': () => { failed('The check did not work. Reload the page if it keeps failing.'); return true; },
          'timeout-callback': () => failed('The check ran out of time.'),
          'unsupported-callback': () => failed('This browser cannot run the check. Try another browser.'),
        });
      } catch { failed('The check did not work. Reload the page if it keeps failing.'); }
    };
    const BLOCKED = 'The check could not load. An ad blocker or a lost connection can stop it.';
    const start = (): void => {
      fail.hidden = true;
      box.hidden = false;
      if (turnstile()) { show(); return; }
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.onload = show;
      s.onerror = () => { s.remove(); if (fail.hidden) failed(BLOCKED); };
      document.head.appendChild(s);
      // (some blockers swallow the request without an error)
      wait = window.setTimeout(() => { s.remove(); failed(BLOCKED); }, 15_000);
    };
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(''); } };
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-x]')) end('');
      else if (t.closest('[data-again]')) start();
    });
    window.addEventListener('keydown', key, true);
    document.body.appendChild(el);
    (el.querySelector('[data-x]') as HTMLElement).focus({ preventScroll: true });
    start();
  });
}

/** The person check, when the live world asks for one (resolves undefined when it does not). */
const human = (): Promise<string | undefined> => (live?.humanKey ? humanCheck(live.humanKey) : Promise.resolve(undefined));

// ---------- My look prompt and my wishes (private notes to the makers of the game; view/asks.ts) ----------

let lookInfo: LookInfo | null = null;
let lookFor: Id = 0;
/** Ask the colony what became of my description of how my colonist looks (live world only). */
async function refreshLook(): Promise<void> {
  const p = myPawn();
  if (!live || !here || !p) { lookInfo = null; lookFor = 0; ui?.setLook(undefined); return; }
  lookFor = p.id;
  const r = await fetchLook(here);
  if (r.ok) { lookInfo = r.v; ui?.setLook({ ...r.v, draft: store.get(DRAFT) ?? '' }); }
  void sendDraft();
}

/**
 * How the player asked (in the creator) for their colonist to look. The request needs a living colonist, so it is
 * kept in this browser and sent once they have walked in; if it cannot go through, it waits in the dialog on their card.
 */
const DRAFT = 'hl.lookdraft';
/** It has been tried once, and waits for the player to send it themselves. */
const TRIED = 'hl.lookdraft.tried';
function wishLook(text: string): void {
  store.del(TRIED);
  if (text) store.set(DRAFT, text);
  else store.del(DRAFT);
}
async function sendDraft(): Promise<void> {
  const text = store.get(DRAFT);
  const p = myPawn();
  if (!text || store.get(TRIED) || !p || !live || !here) return;
  store.set(TRIED, '1');
  const r = await sendLook(here, text, human);
  if (r.ok) { wishLook(''); lookInfo = r.v; lookFor = p.id; ui?.setLook({ ...r.v, draft: '' }); toast(`Your description of ${p.first} was sent.`); }
  else { toast(`${r.error} Your description is kept on ${p.first}'s card.`); void refreshLook(); }
}

function openLook(): void {
  const p = myPawn();
  if (!p || !live) return;
  const age = Math.floor(ageYears(c, p));
  openLookDialog({
    colony: here, first: p.first, who: `${raceName(p.race)} · ${p.sex ? 'male' : 'female'} · ${age} ${age === 1 ? 'year' : 'years'}`, info: lookInfo, human, draft: store.get(DRAFT) ?? '',
    done: (info) => { wishLook(''); lookInfo = info; ui?.setLook(info); toast('Sent. A person will read it.'); },
  });
}

/** Open the creator, saying how much room the colony has and where else there is room if it is full. */
function openCreator(): void {
  document.getElementById('hello')?.remove();
  const cap = HARD_CAP;
  const n = c.pawns.length + c.inq.filter((e) => e.k === 'join').length;
  let room = '';
  if (live) {
    const others = region.filter((s) => s.id !== here && !s.dead && s.pop < cap - 2).sort((a, b) => a.pop - b.pop).slice(0, 3);
    const links = others.map((s) => `<a href="?c=${s.id}">${esc(s.name)}</a> (${s.pop} of ${cap})`).join(', ');
    room = n >= cap
      ? `<b>${esc(c.name)} is full.</b> ${links ? 'Colonies with room: ' + links + '.' : 'Every colony is full right now. Try again later.'}`
      : `Joining <b>${esc(c.name)}</b>: ${n} of ${cap} places taken.${others.length ? ` Elsewhere: ${links}.` : ''}`;
    const have = elsewhere();
    if (have.length) room = `This will be your second colonist: ${have.map((o) => `${o.name ? esc(o.name) : 'your first'} lives in <a href="?c=${o.id}">${esc(o.town)}</a>`).join(', ')}. You can have ${MAX_OWNED} in the land. ` + room;
  }
  creator.open(c.name, room, live ? n >= cap : false);
}

function bindMine(): void {
  document.getElementById('mine')?.addEventListener('click', () => {
    const others = elsewhere();
    if (myPawn()) goToMine();
    else if (pending) return;
    else if (others.length >= MAX_OWNED) location.search = '?c=' + others[0].id;
    else openCreator();
  });
  document.getElementById('memorial')?.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m;
    const d = myDead();
    if (k === 'view' && d) setSel({ k: 'dead', id: d.id });
    else if (k === 'new') openCreator();
    else if (k === 'go') { const to = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c; if (to) location.search = '?c=' + to; }
    else if (k === 'follow') {
      // the colony they reached tells the region they live there now
      const before = regionMines.slice();
      void fetchRegion().then(() => {
        const far = regionMines.filter((id) => id !== here);
        const to = far.find((id) => !before.includes(id)) ?? (far.length === 1 ? far[0] : '');
        if (to) location.search = '?c=' + to;
        else toast(far.length ? 'Look for them in one of your towns above.' : 'Still on the road. Try again in a minute or two.');
        mineHtml = '';
        syncMine();
      });
    }
    else if (k === 'heir') {
      const id = Number((e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id);
      if (live) void live.send('heir', { id }).then((err) => { if (err) toast(err); });
      else c.inq.push({ t: c.tick + 1, k: 'heir', owner: me, id });
      mineHtml = '';
    }
    else if (k === 'x' && d) { dismissed = d.id; syncMine(); }
  });
}

/** Run the colony forward n game days at once (test hook, and the pre= option). */
function days(n: number): void {
  if (live) return;
  const end = c.tick + Math.max(0, Math.round(n * TICKS_PER_DAY));
  while (c.tick < end) step(c);
  acc = 0;
  map.refresh();
  ui?.touch();
}

/** Fast-forward before showing anything, in slices so the tab does not freeze. */
async function prerun(n: number): Promise<void> {
  const start = c.tick;
  const end = c.tick + n * TICKS_PER_DAY;
  while (c.tick < end) {
    const t0 = performance.now();
    while (c.tick < end && performance.now() - t0 < 40) step(c);
    if (loadMsg) loadMsg.textContent = `Living through day ${Math.floor((c.tick - start) / TICKS_PER_DAY)} of ${n}`;
    await new Promise((r) => setTimeout(r, 0));
  }
}

function frame(dt: number): void {
  // Advance the clock. At high speeds this is many ticks a frame, cut off by a time budget.
  if (live) {
    // the shared colony keeps the server's time: catch up to it, then glide through the tick under way
    if (!live.busy) {
      const tf = live.target();
      const t0 = performance.now();
      while (c.tick < Math.floor(tf)) {
        step(c);
        live.stepped();
        if (performance.now() - t0 > BUDGET_MS) break;
      }
      acc = c.tick >= Math.floor(tf) ? tf - Math.floor(tf) : 0;
    }
  } else if (speed > 0) {
    acc += (Math.min(250, dt) / TICK_MS) * speed;
    if (acc >= 1) {
      const t0 = performance.now();
      while (acc >= 1) {
        step(c);
        acc -= 1;
        if (performance.now() - t0 > BUDGET_MS) { acc %= 1; break; }
      }
    }
  }
  // Someone we were looking at has died or left: show their memorial instead.
  if (sel?.k === 'pawn' && !pawnById(c, sel.id) && !awayById(c, sel.id)) {
    const id = sel.id;
    setSel(c.dead.some((d) => d.id === id) ? { k: 'dead', id } : null);
  }
  // a guest who has gone (or been taken in) closes their card
  if (sel?.k === 'guest') { const id = sel.id; if (!c.vis?.l.some((v) => v.id === id)) setSel(null); }
  if (c.out.length) c.out = []; // a lone colony has nobody to send to
  map.render(c, c.tick - 1 + acc, dt);
  const now = performance.now();
  watchMine(now);
  ui?.update(c, { sel, follow, speed, me: meId, seen: seenItems().size }, now);
}

async function boot(): Promise<void> {
  await map.init(document.getElementById('map') as HTMLElement);
  const sites = wantLocal ? null : await fetchRegion();
  const alive = sites?.filter((s) => !s.dead) ?? [];
  if (sites && alive.length) {
    if (loadMsg) loadMsg.textContent = 'Finding the colony';
    // which colony: the one asked for, else the one my colonist lives in, else the biggest
    // a remembered home from an earlier world means nothing in this one
    const home = store.get('hl.col');
    if (home && !sites.some((x) => x.id === home)) store.del('hl.col');
    // the server knows where my colonist lives, even if this browser has never shown it
    if (regionMines.length && !regionMines.includes(store.get('hl.col') ?? '')) store.set('hl.col', regionMines[0]);
    const want = q.get('c') ?? store.get('hl.col');
    const site = alive.find((s) => s.id === want) ?? alive.slice().sort((a, b) => b.pop - a.pop)[0];
    here = site.id;
    useColony(site.id);
    region = sites;
    const world = new WorldView((id) => { location.search = '?c=' + id; });
    const wb = document.getElementById('worldbtn');
    wb?.classList.remove('hidden');
    wb?.addEventListener('click', () => { void fetchRegion().then((fresh) => { if (fresh) region = fresh; world.open(region, here, myTowns(), regionSeed, regionPacts, () => c.tick); syncMine(); }); });
    me = await myHash();
    live = await connect((fresh) => {
      c = fresh;
      acc = 0;
      map.setColony(c);
      if (sel?.k === 'pawn' && !pawnById(c, sel.id) && !awayById(c, sel.id)) setSel(null);
      ui?.touch();
    });
    document.body.classList.add('live');
  } else if (!wantLocal) c = createColony(opts);
  const pre = live ? 0 : num('pre', 0, 0, 6000);
  if (pre > 0) await prerun(pre);

  ui = new Panels({
    speed: setSpeed,
    person: (id) => openPerson(id),
    building: (id) => {
      const b = c.blds.find((x) => x.id === id);
      if (!b) return;
      setSel({ k: 'bld', id });
      map.focusTile(b.x + b.w / 2 - 0.5, b.y + b.h / 2 - 0.5, 1);
    },
    guest: (id) => { setSel({ k: 'guest', id }); map.focusGuest(id, 1.2); },
    findGuest: () => { if (sel?.k === 'guest') map.focusGuest(sel.id, 1.6); },
    tile: (i) => map.focusTile(i % c.w, Math.floor(i / c.w), 1.6),
    follow: () => {
      if (sel?.k !== 'pawn') return;
      setFollow(follow === sel.id ? 0 : sel.id);
      if (follow) map.focusPawn(follow, 1.6);
    },
    find: () => { if (sel?.k === 'pawn') map.focusPawn(sel.id, 1.6); },
    close: () => setSel(null),
    layout,
    recap: () => { void digest(true); },
    look: openLook,
    share: () => {
      if (!sel || sel.k === 'bld' || sel.k === 'guest') return;
      const u = new URL(location.href);
      u.search = live && here ? `?c=${here}&who=${sel.id}` : `${location.search.replace(/[?&]who=\d+/, '')}${location.search ? '&' : '?'}who=${sel.id}`;
      void navigator.clipboard?.writeText(u.toString()).then(() => toast('Link copied'), () => toast(u.toString()));
    },
    answer: (v) => {
      if (live) void live.send('act', { k: 'answer', v }).then((err) => { if (err) toast(err); });
      else c.inq.push({ t: c.tick + 1, k: 'answer', owner: me, v });
      ui?.touch();
    },
    nudge: (k, v, o, s) => {
      // (the card itself shows it sent, on its way, done or refused: see Panels.act)
      ui?.touch();
      if (live) return live.send('act', { k, o: o ?? v, v, ...(s !== undefined && { s }) }).then((err) => err || null);
      c.inq.push({ t: c.tick + 1, k: 'nudge', owner: me, kind: k, o: o ?? v, v, ...(s !== undefined && { s }) });
      return Promise.resolve(null);
    },
    collection: () => {
      document.getElementById('world')?.remove();
      const seen = seenItems();
      const el = document.createElement('div');
      el.id = 'world';
      el.innerHTML = `<div class="wbox panel"><div class="whead"><b>Collection</b><span>${seen.size} of ${ITEM_TOTAL} things found by your colonists, in any town and any life</span><button class="icon" data-x title="Close" aria-label="Close">&times;</button></div><div class="wlist">${collectionHtml(seen)}</div></div>`;
      el.addEventListener('click', (e) => { if (e.target === el || (e.target as HTMLElement).closest('[data-x]')) el.remove(); });
      document.body.appendChild(el);
    },
  });
  layout();
  map.setColony(c);

  map.onPick = (hit) => {
    // (once the card is open, whoever or whatever it is about should not be lying under it)
    const b = hit.bld ? c.blds.find((x) => x.id === hit.bld) : undefined;
    const at = hit.pawn && (hit.tile ?? -1) >= 0 ? [hit.tile! % c.w, Math.floor(hit.tile! / c.w)] : b && b.w < 15 ? [b.x + b.w / 2, b.y + b.h / 2] : undefined;
    if (at) { showAt = [at[0], at[1]]; setTimeout(showNow, 250); }
    if (hit.pawn) { openPerson(hit.pawn, false); return; }
    if (hit.guest) { setSel({ k: 'guest', id: hit.guest }); return; }
    if (hit.grave !== undefined) {
      const d = c.dead.find((x) => x.grave === hit.grave);
      if (d) { setSel({ k: 'dead', id: d.id }); return; }
    }
    if (hit.bld && c.blds.some((b) => b.id === hit.bld)) setSel({ k: 'bld', id: hit.bld });
    else if (ui?.phone()) setSel(null); // on a phone, tapping open ground puts the sheet away
  };
  map.onUserMove = () => { if (follow) setFollow(0); };

  bindMine();
  rejoin();
  syncMine();
  // a shared link opens straight onto someone's card
  const who = Number(q.get('who'));
  if (who && (pawnById(c, who) || awayById(c, who) || c.dead.some((d) => d.id === who))) openPerson(who);
  else if (myPawn()) { map.focusPawn(myPawn()!.id, 1.2); void digest(); }
  else void digest();
  bindMap();
  layout();
  if (live) hello();
  if (live) setInterval(() => { if (here && myPawn()) store.set('hl.seen.' + here, String(c.tick)); }, 60_000);
  if (live) {
    // the "Make a wish" button beside World; my look prompt's status, checked now and then (and when my colonist changes)
    wishButton(() => openWishDialog({ colony: here, human }));
    void refreshLook();
    setInterval(() => { if (document.visibilityState === 'visible') void refreshLook(); }, 60_000);
    setInterval(() => { if ((myPawn()?.id ?? 0) !== lookFor) void refreshLook(); }, 3000);
  }
  document.getElementById('mine')?.classList.remove('hidden');

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (creator.isOpen) { if (e.key === 'Escape') creator.close(); return; }
    if (askOpen()) return; // a look or wish dialog: its own keys only
    if (e.key === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
    else if (e.key >= '1' && e.key <= '4') setSpeed(SPEEDS[Number(e.key)]);
    else if (e.key === 'Escape') setSel(null);
    else if (map instanceof IsoView) {
      const step = 90;
      const go: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step], a: [-step, 0], d: [step, 0], w: [0, -step], s: [0, step] };
      const g = go[e.key];
      if (g) { if (!(e.target as HTMLElement).closest?.('.panel')) { e.preventDefault(); map.panBy(g[0], g[1]); } }
      else if (e.key === '+' || e.key === '=') mapKey(map, 'in');
      else if (e.key === '-') mapKey(map, 'out');
      else if (e.key === 'h') mapKey(map, 'home');
      else if (e.key === 'r') mapKey(map, 'roofs');
    }
  });
  window.addEventListener('resize', layout);

  map.app.ticker.add((tk) => frame(tk.deltaMS));
  loading?.classList.add('done');
  setTimeout(() => loading?.remove(), 600);
}

// Test hooks: drive the viewer from the console or from automated checks.
const hooks = {
  /** The live colony. Read it; do not change it. */
  get c(): Colony { return c; },
  pause: (): void => setSpeed(0),
  play: (s = 1): void => setSpeed(s),
  /** Fast-forward n game days right now. */
  days,
  select: (id: Id): void => openPerson(id),
  follow: (id: Id): void => {
    if (!id) { setFollow(0); return; }
    openPerson(id, false);
    if (pawnById(c, id)) { setFollow(id); map.focusPawn(id, 1.6); }
  },
  /** Open a left-hand panel: 'feed', 'people' or 'colony'. */
  open: (name: string): void => ui?.open(name),
  /** Start again with a different colony. */
  restart: (o: { seed: number; pop?: number; race?: RaceK }): void => {
    c = createColony(o);
    acc = 0;
    pending = false;
    setSel(null);
    map.setColony(c);
    syncMine();
  },
  /** Open the character creator. */
  creator: (): void => openCreator(),
  /** Make a random valid colonist and send them in at once. Returns the spec. */
  rollMine: (): PawnSpec => {
    const spec = randomSpec();
    join(spec);
    return spec;
  },
  /** My colonist, or null if there is none alive here. */
  me: (): Pawn | null => myPawn(),
  /** Local test colonies only: set one of the land's events going now ('wildfire', 'flood', 'quake', 'meteors', 'aurora', 'locusts', 'haunt', 'curse', 'dragon', 'elope', 'feud', 'lost', 'duel', 'suitor'). */
  nature: (k: string): boolean => startNat(c, k),
  /** Local test colonies only: call an expedition now (it musters at the gate at eight the next morning). */
  expedition: (site?: XSite): boolean => !!callParty(c, site),
  /**
   * Local test colonies only: set one of the dealings with a neighbour going now, as if a neighbouring town were at the other end.
   * 'trade' or 'ally' (an envoy comes to the hall), 'envoy' (ours rides out and comes home), 'caravan' (carts come in at the gate and trade
   * in the square), 'caravan_out' (carters load our goods), 'tribute' (a tribute cart comes in), 'tribute_out' (ours goes), 'wed' (a bride
   * or groom arrives with an escort; the wedding follows), 'tourney' (a tournament here today, or tomorrow if it is past nine), 'tourney_out'
   * (our knights ride to one), 'relief' (an ally's riders come).
   */
  neighbour: (k: string): boolean => forcePact(c, k),
  /**
   * Local test colonies only: bring on one of the street scenes and look at it. 'wedding' and 'funeral' go to the next morning, plan one
   * for three hours later, and stop where the procession is forming up, just before it sets off; 'harvest' goes to the next morning with
   * two fields half reaped (sheaves standing, the carts running); 'dusk' goes to a quarter past five, just before the lamplighter starts;
   * 'noon' and 'night' only move the clock. Leaves the game paused: call __hl.play() to watch.
   */
  scene: (k: string): boolean => {
    if (live) return false;
    const toHour = (h: number): void => { const inDay = c.tick % TICKS_PER_DAY; const want = Math.round(h * 10); days(((want - inDay + TICKS_PER_DAY) % TICKS_PER_DAY || TICKS_PER_DAY) / TICKS_PER_DAY); };
    setSpeed(0);
    if (k === 'dusk' || k === 'noon' || k === 'night') {
      toHour(k === 'dusk' ? 17.3 : k === 'noon' ? 12 : 22);
      map.focusTile(c.cx, c.cy, 1.2);
      return true;
    }
    toHour(k === 'funeral' ? 7 : k === 'harvest' ? 8 : 10);
    const at = forceScene(c, k);
    if (!at) return false;
    if (at.wait > 0) days(at.wait / TICKS_PER_DAY);
    map.refresh();
    map.focusTile(at.x, at.y, 1.5);
    return true;
  },
  /** Open the world map over made-up neighbours, to look at the seals and the travellers on the roads (local test colonies only). */
  worldDemo: (): void => {
    const sites = [{ id: 'a0', name: c.name, x: 30, y: 26, founded: 0, pop: c.pawns.length }, { id: 'a1', name: 'Greywater', x: 46, y: 18, founded: 0, pop: 48 }, { id: 'a2', name: 'Thornwick', x: 16, y: 38, founded: 0, pop: 39 }, { id: 'a3', name: 'Coldharbour', x: 50, y: 40, founded: 0, pop: 61 }];
    const t = c.tick;
    new WorldView(() => undefined).open(sites, 'a0', { a1: 'Marta Greywater' }, 7, {
      ties: { 'a0|a1': { trade: 1, ally: 2 }, 'a0|a2': { trib: 'a2' }, 'a1|a3': { kin: 3, trade: 4 }, 'a0|a3': { trade: 5 } },
      trips: [{ a: 'a0', b: 'a1', t0: t - 60, t1: t + 140, k: 'caravan' }, { a: 'a2', b: 'a0', t0: t - 100, t1: t + 80, k: 'tribute' }, { a: 'a3', b: 'a0', t0: t - 30, t1: t + 200, k: 'knights' }, { a: 'a1', b: 'a3', t0: t - 90, t1: t + 90, k: 'bride' }, { a: 'a3', b: 'a1', t0: t - 150, t1: t + 40, k: 'envoy' }],
      tourney: { host: 'a0', day: Math.floor(t / 240) + 2 },
    }, () => c.tick);
  },
  /** Forget the colonist remembered for this seed (they will not be sent in again on reload). */
  forgetMine: (): void => store.del(mineKey),
  /** (local test colonies) give my colonist a pet at once: 'dog', 'cat' or 'lizard' */
  petNow: (k = 'dog', name = ''): void => { const p = myPawn(); if (p && !live) givePet(c, p, k, name, 'grant'); ui?.touch(); },
  map,
};
(window as unknown as { __hl: typeof hooks }).__hl = hooks;

void boot();
