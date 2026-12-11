// Daily Descent: the same ten-room dungeon for everyone today, map in full view. Pick a door at each
// depth, deal with what's behind it, find what the boss fears, and climb out alive. Score is gold plus
// 10 for every heart you keep, plus a bonus for killing the boss. Rules live in ./sim.ts, words in ./text.ts.
import './descent.css';
import { blip, buzz, currentDay, dayNum, link, loadDay, saveDay, stats } from '../daily/day';
import { boardHtml, histHtml, me, nameFormHtml, wireNameForm } from '../daily/online';
import { markDone } from '../daily/trio';
import { closeCard, muteButton, showCard } from '../daily/ui';
import {
  type Ev, type Room, BOSS_BONUS, HP_POINTS, OFFER_HEAL, POTION_HEAL, RELICS, ROOMS,
  act, blessChance, has, branches, chestTrap, fightAvg, legal, lootOf, makeDungeon, over, replay, roomOf, score, searchChance, sneakChance, worth,
} from './sim';
import { KIND_ICON, KIND_NAME, chanceWord, deathWord, describe, itemHere, line, shrineMood, situationText, threatWord, woundWord } from './text';
import { iconize } from '../daily/icons';

const GAME = 'daily-descent';
const LAUNCH = '2026-12-04'; // puzzle #1 (UTC day)

interface Save { v: 2; actions: string[]; done?: boolean; score?: number }

const day = currentDay();
const num = dayNum(day, LAUNCH);
const dg = makeDungeon(day);
const boss = dg.boss;
const bossShort = boss.name.replace(/^The /, '');
const theBoss = boss.name.replace(/^The /, 'the '); // mid-sentence
const loaded = loadDay<Save>(GAME, day);
let save: Save = loaded && loaded.v === 2 && Array.isArray(loaded.actions) ? loaded : { v: 2, actions: [] };
let run = replay(day, dg, save.actions);
if (run.bad) { save = { v: 2, actions: [...run.actions] }; saveDay(GAME, day, save); }
const finished = (v: unknown) => !!(v as Save | null)?.done;

const host = document.getElementById('game')!;
const hud = document.getElementById('score')!;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- words for what happened ----------
const MARK: Record<string, string> = { g: '🟩', y: '🟨', r: '🟥', x: '💀', b: '👑' };
const marks = () => [...run.s.marks].map((m) => MARK[m] ?? '').join('') + (run.s.phase === 'out' && !run.s.boss ? '🏃' : '');

function roomAt(ev: Ev): Room { return dg.rooms[ev.depth][ev.door]; }

function wareName(id: string) {
  if (id === 'potion') return 'Healing potion';
  if (id === 'item') return `${boss.item} ${cap(boss.itemName)}`;
  return `${RELICS[id].icon} ${RELICS[id].name}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function eventLine(ev: Ev): string {
  if (ev.kind === 'door') return '';
  const room = ev.kind === 'potion' || ev.kind === 'escape' ? null : roomAt(ev);
  const dead = ev.hp <= 0;
  const x = {
    name: room?.name ?? '', boss: bossShort, item: boss.item, itemName: boss.itemName, dmg: ev.dmg, gold: ev.gold, heal: ev.heal, hp: ev.hp, short: ev.short,
    ware: ev.a.startsWith('buy:') ? wareName(ev.a.slice(4)) : '', got: !!ev.got,
  };
  if (ev.kind === 'potion') return line('potion', ev.flavor, x);
  if (ev.kind === 'escape') return line('escape', ev.flavor, { ...x, gold: run.s.gold });
  let key = ev.tag;
  switch (ev.kind) {
    case 'monster': key = ev.a === 'fight' ? (dead ? 'fight-dead' : ev.dmg ? 'fight-hurt' : 'fight-clean') : dead ? 'seen-dead' : ev.tag; break;
    case 'chest': key = ev.a === 'leave' ? 'leave-chest' : dead ? 'trapped-dead' : ev.tag; break;
    case 'trap': key = dead ? (ev.a === 'dash' ? 'dash-dead' : 'sprung-dead') : ev.tag; break;
    case 'spring': key = ev.a === 'dive' ? (dead ? 'leeches-dead' : ev.tag) : ev.a; break;
    case 'shrine': key = ev.a === 'leave' ? 'leave-shrine' : ev.a === 'offer' ? 'offer' : dead ? 'wound-dead' : ev.tag === 'tithe' && !ev.gold ? 'tithe-none' : ev.tag; break;
    case 'merchant': key = ev.a === 'leave' ? 'leave-merchant' : 'buy'; break;
    case 'boss': key = ev.a === 'flee' ? 'flee' : dead ? 'boss-dead' : ev.a === 'strike' ? 'boss-win' : run.s.item ? 'boss-item' : 'boss-hit'; break;
  }
  return line(key, ev.flavor, x);
}
const lastLine = () => {
  for (let i = run.events.length - 1; i >= 0; i--) { const l = eventLine(run.events[i]); if (l) return l; }
  return '';
};

// ---------- the choices, with honest odds in words ----------
interface Opt { a: string; label: string; hint: string; warn?: string; disabled?: boolean; cls?: string }

function odds(a: string) {
  const bs = branches(dg, run.s, a);
  let pd = 0, dmg = 0, gold = 0;
  if (bs) for (const b of bs) { if (b.s.hp <= 0) pd += b.p; dmg += b.p * b.dmg; gold = Math.max(gold, b.gold); }
  return { pd, dmg, gold, bs: bs ?? [] };
}
const trapWord = (t: number) => (t < 0.2 ? 'probably safe' : t < 0.6 ? 'might be trapped' : 'almost surely trapped');

function roomOptions(): Opt[] {
  const s = run.s, room = roomOf(dg, s), ok = legal(dg, s);
  const opt = (a: string, label: string, hint: string, extra: Partial<Opt> = {}): Opt => {
    const o = ok.includes(a) ? odds(a) : null;
    return { a, label, hint, warn: o ? deathWord(o.pd) : '', disabled: !ok.includes(a), ...extra };
  };
  switch (room.kind) {
    case 'monster': {
      const f = odds('fight'), c = sneakChance(s);
      const seen = odds('sneak').bs.find((b) => b.tag === 'seen');
      return [
        opt('fight', 'Fight', `expect ${woundWord(f.dmg)} · win ${f.gold} 🪙${room.item ? ` and the ${boss.item}` : ''}`),
        opt('sneak', 'Sneak past', `${chanceWord(c)} to slip by · if it sees you, ${woundWord(seen?.dmg ?? 0)}`),
      ];
    }
    case 'chest': {
      const o = odds('open');
      return [
        opt('open', 'Open it', `${o.gold} 🪙${room.item ? ` and the ${boss.item}` : ''} · ${trapWord(chestTrap(s))}`),
        opt('leave', 'Leave it', 'walk on, untouched'),
      ];
    }
    case 'trap': {
      const d = odds('dash'), sr = odds('search');
      const fail = sr.bs.find((b) => b.tag === 'sprung');
      return [
        opt('dash', 'Dash through', `expect ${woundWord(d.dmg)}, no more`),
        opt('search', 'Search for the trigger', `${chanceWord(searchChance(s))} to find ${sr.gold} 🪙 · if not, ${woundWord(fail?.dmg ?? 0)}`),
      ];
    }
    case 'spring':
      return [
        opt('drink', 'Drink', `+${Math.min(room.heal, s.maxHp - s.hp)} ❤️ now`),
        opt('bottle', 'Fill a flask', '+1 🧪, drink it whenever'),
        opt('dive', 'Dive for the coins', `+${odds('dive').gold} 🪙 · a coin flip on leeches`),
      ];
    case 'shrine':
      return [
        opt('pray', 'Kneel and pray', `${chanceWord(blessChance(room, s))} to be blessed · or cursed`),
        opt('offer', `Offer ${room.cost} 🪙`, `heal ${OFFER_HEAL} ❤️, no questions asked`, s.gold < room.cost ? { hint: `you need ${room.cost} 🪙` } : {}),
        opt('leave', 'Walk on', 'gods can wait'),
      ];
    case 'merchant': {
      const bought = s.bought.split(',');
      const out = room.wares.map((w) => {
        const a = 'buy:' + w.id;
        const text = w.id === 'potion' ? `heals ${POTION_HEAL} ❤️, drink any time` : w.id === 'item' ? `the ${bossShort} fears it` : RELICS[w.id].text;
        const sold = bought.includes(w.id);
        return opt(a, `${wareName(w.id)} · ${w.price} 🪙`, sold ? 'sold to you' : s.gold < w.price ? `${text} · you need ${w.price} 🪙` : text, { cls: w.id === 'item' ? 'key' : '' });
      });
      out.push(opt('leave', s.bought ? 'Done shopping' : 'Buy nothing', 'every coin you keep is a point'));
      return out;
    }
    case 'boss': {
      const f = odds(s.bossRound ? 'strike' : 'fight');
      const edge = s.item ? `your ${boss.item} cuts deep` : `you don't have the ${boss.item}`;
      if (!s.bossRound) return [opt('fight', `Face ${theBoss}`, `expect ${woundWord(f.dmg)} each exchange · ${edge}`, { cls: 'bossbtn' })];
      return [
        opt('strike', 'Finish it', `expect ${woundWord(f.dmg)} · win ${BOSS_BONUS} pts and ${room.gold} 🪙`, { cls: 'bossbtn' }),
        opt('flee', 'Run for the stairs', `out with ${worth(s)} pts, no crown`),
      ];
    }
  }
}

function doorSub(room: Room): string {
  const s = run.s;
  const item = room.item ? ` · holds ${boss.item}` : '';
  switch (room.kind) {
    case 'monster': return `⚔ ${room.power} · ${threatWord(fightAvg(room, s) + (has(s, 'greed') ? 1 : 0))}${item}`;
    case 'chest': return `gold, maybe a trap${item}`;
    case 'trap': return 'it will hurt; it might pay';
    case 'spring': return 'heal, bottle it, or dive for coins';
    case 'shrine': return `bless or curse · ${shrineMood(room.bless).replace('The god here feels ', '').replace('.', '')}`;
    case 'merchant': return `relics for sale${item}`;
    case 'boss': return `fears ${boss.item} · ${s.item ? 'you have it' : 'you don\'t have it'}`;
  }
}
const roomIcon = (room: Room) => (room.kind === 'monster' || room.kind === 'boss' ? room.icon : KIND_ICON[room.kind]);
const roomName = (room: Room) => (room.kind === 'monster' || room.kind === 'boss' ? room.name : KIND_NAME[room.kind]);

function doorOptions(): Opt[] {
  const s = run.s, next = s.depth + 1;
  const row = dg.rooms[next];
  const out: Opt[] = row.map((room, i) => ({
    a: row.length === 1 ? 'B' : i ? 'R' : 'L',
    label: `${row.length === 1 ? 'The last door' : i ? 'Right door' : 'Left door'}: ${roomIcon(room)} ${roomName(room)}`,
    hint: doorSub(room),
    cls: room.kind === 'boss' ? 'bossbtn' : room.item ? 'key' : '',
  }));
  out.push({ a: 'escape', label: `Climb out now · ${worth(s)} pts`, hint: `🪙 ${s.gold} + ❤️ ${s.hp} × ${HP_POINTS}`, cls: 'out' });
  return out;
}

// ---------- drawing ----------
/** Which door you took at each depth. */
function doorsTaken(): number[] {
  const out = [0];
  for (const e of run.events) if (e.kind === 'door') out.push(e.a === 'R' ? 1 : 0);
  return out;
}

function mapHtml(): string {
  const s = run.s, taken = doorsTaken();
  const rows = dg.rooms.map((row, d) => {
    const cells = row.map((room, door) => {
      const cls: string[] = ['dd-cell', 'k-' + room.kind];
      let a = '';
      if (d < s.depth || (d === s.depth && (over(s) || s.phase === 'door'))) {
        cls.push(taken[d] === door ? 'past m-' + (s.marks[d] ?? 'g') : 'gone');
      } else if (d === s.depth) cls.push(taken[d] === door ? 'here' : 'gone');
      else if (s.phase === 'door' && d === s.depth + 1) { cls.push('next'); a = row.length === 1 ? 'B' : door ? 'R' : 'L'; }
      if (room.item) cls.push('has-item');
      const mark = cls.includes('past') ? `<b class="dd-mark">${MARK[s.marks[d]] ?? ''}</b>` : '';
      const sub = room.kind === 'monster' ? `<small>⚔${room.power}</small>` : room.kind === 'boss' ? `<small>fears ${boss.item}</small>` : '';
      const item = room.item ? `<em class="dd-key" title="${esc(boss.itemName)}">${boss.item}</em>` : '';
      const title = `${roomName(room)}${room.kind === 'monster' ? `, power ${room.power}` : ''}${room.item ? `, holds the ${boss.itemName}` : ''}`;
      const tag = a ? 'button' : 'div';
      return `<${tag} class="${cls.join(' ')}" ${a ? `data-a="${a}"` : ''} title="${esc(title)}"><span class="dd-ci">${roomIcon(room)}</span>${sub}${item}${mark}</${tag}>`;
    }).join('');
    return `<div class="dd-row ${row.length === 1 ? 'solo' : ''} ${d === s.depth && !over(s) ? 'cur' : ''}"><span class="dd-dn">${d + 1}</span>${cells}</div>`;
  }).join('');
  return `<div class="dd-map"><div class="dd-map-h">The way down</div>${rows}</div>`;
}

function statsHtml(): string {
  const s = run.s;
  const pct = Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100));
  const lvl = s.hp <= 3 ? 'crit' : pct < 30 ? 'low' : '';
  const relics = s.relics ? s.relics.split(',').map((id) => `<span title="${esc(RELICS[id].name + ': ' + RELICS[id].text)}">${RELICS[id].icon}</span>`).join('') : '';
  return `<div class="dd-top">
    <div class="dd-hp ${lvl}" role="meter" aria-label="Health" aria-valuemin="0" aria-valuemax="${s.maxHp}" aria-valuenow="${s.hp}">
      <i style="width:${pct}%"></i><span>❤️ ${s.hp} / ${s.maxHp}</span>
    </div>
    <div class="dd-stats">
      <span title="Attack: every point makes fights hurt 1 less">⚔️ ${s.atk}</span>
      ${s.def ? `<span title="Armor">🛡️ ${s.def}</span>` : ''}
      <span title="Gold">🪙 ${s.gold}</span>
      <span title="Potions: heal ${POTION_HEAL}">🧪 ${s.potions}</span>
      ${relics}
      <span class="dd-weak ${s.item ? 'got' : ''}" title="${s.item ? `You carry the ${esc(boss.itemName)}` : `${esc(boss.name)} fears the ${esc(boss.itemName)}`}">${boss.item}${s.item ? ' ✓' : ' ?'}</span>
    </div>
  </div>`;
}

function roomHtml(fresh: string, cls: string): string {
  const s = run.s;
  const result = fresh ? `<div class="dd-result ${cls}">${esc(fresh)}</div>` : '';
  const potion = !over(s) && s.potions > 0
    ? `<button class="dd-potion" data-a="potion" ${s.hp >= s.maxHp ? 'disabled' : ''}>🧪 Drink a potion (${s.hp >= s.maxHp ? 'full health' : `+${Math.min(POTION_HEAL, s.maxHp - s.hp)} ❤️`})</button>` : '';
  const btns = (opts: Opt[]) => opts.map((o) =>
    `<button data-a="${o.a}" class="${o.cls ?? ''}" ${o.disabled ? 'disabled' : ''}><b>${esc(o.label)}</b><small>${esc(o.hint)}${o.warn ? ` <span class="warn">${esc(o.warn)}</span>` : ''}</small></button>`).join('');

  if (over(s)) {
    const dead = s.phase === 'dead';
    return `<div class="dd-room end ${dead ? 'dead' : ''}">
      <div class="dd-icon">${dead ? '💀' : s.boss ? '👑' : '🌅'}</div>
      <h2>${dead ? `Fell in room ${s.depth + 1}` : s.boss ? `${esc(boss.name)} is dead` : 'Back in the daylight'}</h2>
      ${result}
      <div class="dd-choices"><button class="go" data-a="card"><b>${dead ? 'See the graveyard' : 'See your result'}</b></button></div>
    </div>`;
  }
  if (s.phase === 'door') {
    const nextBoss = s.depth + 1 === ROOMS - 1;
    return `<div class="dd-room doors">
      ${result}
      <div class="dd-kick">${nextBoss ? 'The last door' : `Room ${s.depth + 2} of ${ROOMS}`}</div>
      <h2>${nextBoss ? `${esc(boss.name)} is waiting` : 'Which way?'}</h2>
      <div class="dd-choices">${btns(doorOptions())}</div>
      ${potion}
    </div>`;
  }
  const room = roomOf(dg, s);
  const isBoss = room.kind === 'boss';
  const sit = [situationText(room.kind, s.sa, s.sb), room.item && !s.item ? itemHere(room.kind, boss.item, boss.itemName) : ''].filter(Boolean).join(' ');
  return `<div class="dd-room k-${room.kind}">
    ${isBoss || room.item ? `<div class="dd-kick">${isBoss ? 'The last room' : `Holds the ${esc(boss.itemName)} ${boss.item}`}</div>` : ''}
    <div class="dd-icon">${roomIcon(room)}</div>
    <h2>${esc(roomName(room))}${room.kind === 'monster' ? ` <span class="dd-pow">⚔ ${room.power}</span>` : ''}</h2>
    <p class="dd-desc">${esc(describe(room.kind, room.name, room.v))}${sit ? ` <b>${esc(sit)}</b>` : ''}${room.kind === 'shrine' ? ` <b>${esc(shrineMood(room.bless))}</b>` : ''}${isBoss && s.bossRound ? ' <b>It is hurt. So are you.</b>' : ''}</p>
    ${result}
    <div class="dd-choices">${btns(roomOptions())}</div>
    ${potion}
  </div>`;
}

function logHtml(): string {
  const lines = run.events.map(eventLine).filter(Boolean);
  const shown = lines.slice(-6).reverse();
  return shown.length ? `<div class="dd-log"><div class="dd-map-h">So far</div>${shown.map((l) => `<p>${esc(l)}</p>`).join('')}</div>` : '';
}

function updateHud() {
  const s = run.s;
  hud.innerHTML = iconize(over(s)
    ? `<b>${score(s)} pts</b><span>${s.phase === 'dead' ? '💀 fell' : s.boss ? '👑 boss slain' : 'climbed out'}</span>`
    : `<b>Room ${s.depth + 1}</b><span>of ${ROOMS}${s.phase === 'door' ? ' · cleared' : ''} · ${worth(s)} pts</span>`);
}

/** Before the first step: who waits at the bottom, and how the run is scored. */
function briefHtml(): string {
  if (run.actions.length || over(run.s)) return '';
  return `<div class="dd-brief">
    <div class="dd-bosschip">${boss.icon} <b>${esc(boss.name)}</b> waits in room ${ROOMS}. It fears the ${esc(boss.itemName)} ${boss.item}.</div>
    <p>You keep your gold, plus ${HP_POINTS} for every ❤️ left and ${BOSS_BONUS} for the kill. Die, and you score nothing.</p>
  </div>`;
}

let shownPct = (run.s.hp / run.s.maxHp) * 100;
function render(fresh = '', cls = '') {
  host.innerHTML = iconize(`<div class="dd">${statsHtml()}<div class="dd-cols"><div>${briefHtml()}${roomHtml(fresh, cls)}${logHtml()}</div>${mapHtml()}</div></div>`);
  // the health bar drains from where it was
  const bar = host.querySelector<HTMLElement>('.dd-hp i');
  const pct = Math.max(0, Math.min(100, (run.s.hp / run.s.maxHp) * 100));
  if (bar && shownPct !== pct) {
    bar.style.width = shownPct + '%';
    void bar.offsetWidth;
    bar.style.width = pct + '%';
  }
  shownPct = pct;
  updateHud();
}

function floater(text: string, kind: string) {
  const el = document.createElement('div');
  el.className = 'dd-float ' + kind;
  el.innerHTML = iconize(esc(text));
  host.querySelector('.dd-top')?.append(el);
  setTimeout(() => el.remove(), 1300);
}

let beat = 0;
function heartbeat() {
  clearTimeout(beat);
  let n = 0;
  const go = () => {
    if (run.s.hp > 3 || run.s.hp <= 0 || n++ >= 4) return;
    blip(62, 0.12, 'sine', 0.3, -12);
    setTimeout(() => blip(55, 0.14, 'sine', 0.22, -10), 150);
    beat = window.setTimeout(go, 1000);
  };
  beat = window.setTimeout(go, 500);
}

host.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-a]');
  if (!b || b.disabled) return;
  const a = b.dataset.a!;
  if (a === 'card') { clearTimeout(endTimer); finish(); return; }
  if (over(run.s)) return;
  if (!act(day, dg, run, a)) return;
  save.actions.push(a);
  saveDay(GAME, day, save);
  const ev = run.events[run.events.length - 1];
  const dead = run.s.phase === 'dead';
  const l = eventLine(ev);
  const cls = ev.dmg > 0 ? 'bad' : ev.gold > 0 || ev.heal > 0 || ev.tag === 'slip' || ev.tag === 'might' || ev.tag === 'ward' ? 'good' : '';
  render(l, cls);
  const panel = host.querySelector('.dd');
  if (ev.dmg > 0) {
    panel?.classList.add(dead ? 'died' : 'hit');
    floater(`−${ev.dmg} ❤️`, 'bad');
    buzz(dead ? [120, 60, 260] : ev.dmg >= 5 ? [60, 40, 90] : 45);
    blip(dead ? 70 : 120, dead ? 0.6 : 0.22, 'sawtooth', 0.12, dead ? -40 : -50);
    if (dead) setTimeout(() => blip(45, 0.9, 'sine', 0.18, -20), 300);
  }
  if (ev.gold > 0) { floater(`+${ev.gold} 🪙`, 'gold'); [660, 880, 1320].forEach((f, i) => setTimeout(() => blip(f, 0.07, 'square', 0.04), 80 + i * 60)); }
  if (ev.heal > 0) { floater(`+${ev.heal} ❤️`, 'heal'); blip(392, 0.25, 'sine', 0.1, 300); }
  if (ev.kind === 'door') [0, 130, 260].forEach((t, i) => setTimeout(() => blip(180 - i * 25, 0.07, 'triangle', 0.08), t));
  if (ev.kind === 'escape' || run.s.boss) [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.16, 'triangle', 0.08), i * 110));
  if (!ev.dmg && !ev.gold && !ev.heal && ev.kind !== 'door') blip(440, 0.06, 'triangle', 0.07);
  heartbeat();
  if (over(run.s)) endTimer = window.setTimeout(finish, dead ? 1500 : 1100);
});
let endTimer = 0;

// ---------- the end ----------
function shareText() {
  const s = run.s;
  const fate = s.phase === 'dead' ? '💀' : s.boss ? '👑' : '🏃';
  const tail = s.phase === 'dead' ? `💀 fell in room ${s.depth + 1}` : `❤️ ${s.hp}/${s.maxHp} left`;
  return `Daily Descent #${num} · ${score(s)} pts · ${fate}\n${marks()}\n${tail}\n${link('daily-descent')}`;
}

function finish() {
  const s = run.s;
  const sc = score(s);
  if (!save.done) { save.done = true; save.score = sc; saveDay(GAME, day, save); }
  markDone('daily-descent', day, `${sc} pts ${marks()}`);
  const st = stats(GAME, finished);
  const dead = s.phase === 'dead';
  const room = roomOf(dg, s);
  const killer = room.kind === 'monster' || room.kind === 'boss' ? room.name : KIND_NAME[room.kind].toLowerCase();
  const last = lastLine();
  const html = dead
    ? `<div class="dbig">💀</div><p>Room ${s.depth + 1}: ${esc(killer)}. ${esc(last)}</p><p>The gold stays down there.</p>`
    : `<div class="dbig">${sc} pts</div>
       <p>🪙 ${s.gold} gold + ❤️ ${s.hp} × ${HP_POINTS}${s.boss ? ` + 👑 ${BOSS_BONUS}` : ''}</p>
       <p>${s.boss ? `You killed ${esc(theBoss)}${s.item ? ` with the ${esc(boss.itemName)}` : ' without its weakness'}.` : s.fled ? `You ran from ${esc(theBoss)}.` : `You climbed out after room ${s.depth + 1}.`}</p>`;
  const card = showCard({
    kicker: `Daily Descent #${num}`,
    title: dead ? `Fell in room ${s.depth + 1}` : s.boss ? `${boss.name} is dead!` : s.fled ? 'You fled the boss' : 'You made it out',
    html: html + `<div class="dd-cardmarks">${marks()}</div>`,
    share: shareText(),
    countdown: true,
    streak: st.streak, best: st.best, played: st.played,
    trio: { slug: 'daily-descent', day, num },
    button: { label: 'Look at the map', onClick: closeCard },
  });
  const slot = card.querySelector<HTMLElement>('.dslot')!;
  if (me().name) void (posted ? showBoard(slot) : post(slot));
  else {
    slot.innerHTML = `<p class="dboard-note">Put your run on today's board, and see where everyone else fell</p>${nameFormHtml()}`;
    wireNameForm(slot, () => void post(slot));
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T | { error: string }> {
  try {
    const r = await fetch(url, init);
    const j = await r.json();
    return r.ok ? (j as T) : { error: String(j.error ?? r.status) };
  } catch {
    return { error: 'offline' };
  }
}

interface Fate { score: number; room: number; died: boolean; boss: boolean }
interface BoardReply {
  total: number;
  top: (Fate & { rank: number; name: string; me: boolean })[];
  me: (Fate & { rank: number; name: string }) | null;
  fates: { died: number[]; out: number[]; boss: number };
}
const fateIcon = (f: Fate) => (f.boss ? '👑' : f.died ? '💀' : '🏃');

let posted = false;
async function post(slot: HTMLElement) {
  slot.innerHTML = '<p class="dboard-note">Posting your run…</p>';
  const r = await api<{ rank: number; players: number }>('/api/descent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ player: me().id, name: me().name, day, actions: save.actions }),
  });
  if ('error' in r && r.error !== 'day closed') {
    slot.innerHTML = `<p class="dboard-note">Couldn't post your run (${r.error === 'offline' ? 'no connection' : r.error === 'slow down' ? 'too many runs from here today' : esc(r.error)}). <a href="#" class="retry">Try again</a></p>`;
    slot.querySelector<HTMLAnchorElement>('.retry')!.onclick = (e) => { e.preventDefault(); void post(slot); };
    return;
  }
  posted = true;
  await showBoard(slot);
}

async function showBoard(slot: HTMLElement) {
  const b = await api<BoardReply>(`/api/descent?day=${day}&player=${me().id}`);
  if ('error' in b) { slot.innerHTML = ''; return; }
  const f = b.fates;
  const counts = [...f.died, f.out.reduce((x, y) => x + y, 0), f.boss];
  const s = run.s;
  const mine = s.phase === 'dead' ? s.depth : s.boss ? ROOMS + 1 : ROOMS;
  const n = Math.max(1, counts.reduce((x, y) => x + y, 0));
  let worst = -1;
  f.died.forEach((c, i) => { if (c > 0 && (worst < 0 || c > f.died[worst])) worst = i; });
  const note = `${Math.round((f.boss / n) * 100)}% beat ${theBoss}${worst >= 0 ? ` · most fell in room ${worst + 1}` : ' · nobody has fallen yet'}`;
  slot.innerHTML = histHtml('Fate of the field', counts, mine, '💀 room 1', '10 · 🏃 · 👑', note, counts.map((_, i) => (i < f.died.length ? 'bad' : 'good')))
    + boardHtml(`Today · ${b.total} delver${b.total === 1 ? '' : 's'}`,
      b.top.slice(0, 10).map((x) => ({ rank: x.rank, name: x.name, score: `${x.score} ${fateIcon(x)}`, me: x.me })),
      b.me && { rank: b.me.rank, name: b.me.name, score: `${b.me.score} ${fateIcon(b.me)}`, me: true });
}

// ---------- start ----------
muteButton();
const lastEv = run.events[run.events.length - 1];
render(lastEv && lastEv.kind !== 'door' ? eventLine(lastEv) : '');
if (over(run.s)) finish();
// No intro card: room 1 is already open, with the boss and the scoring above it until the first step.
