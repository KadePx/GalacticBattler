// Daily Descent: ten rooms, the same for everyone today. One choice per room, then go deeper or
// climb out with your gold. Die and you keep nothing. Rules live in ./sim.ts.
import './descent.css';
import { blip, currentDay, dayNum, loadDay, saveDay, streak } from '../daily/day';
import { closeCard, muteButton, showCard } from '../daily/ui';
import { type Room, ROOMS, act, choicesFor, makeRooms, replay, score } from './sim';

const GAME = 'daily-descent';
const LAUNCH = '2026-12-04'; // puzzle #1 (UTC day)

interface Save { actions: string[] }

const day = currentDay();
const num = dayNum(day, LAUNCH);
const rooms = makeRooms(day);
let save: Save = loadDay<Save>(GAME, day) ?? { actions: [] };
let run = replay(day, rooms, save.actions);
const over = () => run.phase === 'dead' || run.phase === 'out';
const finished = (s: Save | null) => {
  if (!s) return false;
  const r = replay(day, rooms, s.actions);
  return r.phase === 'dead' || r.phase === 'out';
};

const host = document.getElementById('game')!;
const hud = document.getElementById('score')!;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function title(room: Room): [string, string, string] {
  switch (room.kind) {
    case 'monster': return [room.icon, room.name, room.boss ? `It guards the way out. Power ${room.power}.` : `Power ${room.power}. It hasn't seen you yet.`];
    case 'chest': return ['🧰', 'A chest', 'Iron-bound, half buried in rubble.'];
    case 'trap': return ['⚙️', 'A trapped hall', 'Blades in the walls, a pressure plate somewhere.'];
    case 'spring': return ['💧', 'A spring', 'Clear water runs from a crack in the stone.'];
    case 'shrine': return ['🕯️', 'A shrine', 'A forgotten god, a bowl for offerings.'];
    case 'merchant': return ['🧙', 'A merchant', '"Strange place for a shop, I know."'];
  }
}

const PATH_ICON: Record<string, string> = {
  fight: '⚔️', sneak: '🤫', open: '💰', leave: '🚶', rush: '🏃', search: '🔍', drink: '💧', pray: '🙏', offer: '🪙',
  sword: '🗡️', armor: '🛡️', 'buy-potion': '🧪',
};

function updateHud() {
  hud.textContent = run.phase === 'out' ? `#${num} · escaped with ${run.hero.gold} gold`
    : run.phase === 'dead' ? `#${num} · fell in room ${run.room + 1}`
    : `Room ${run.room + 1} of ${ROOMS}`;
}

let lastHp = run.hero.hp;
function render(fresh = '') {
  const h = run.hero;
  const room = rooms[run.room];
  const [icon, name, desc] = title(room);
  const hurt = h.hp < lastHp;
  lastHp = h.hp;
  const result = fresh
    ? `<div class="dd-result ${hurt ? 'bad' : /gold|health|attack|armor|unseen/.test(fresh) ? 'good' : ''}">${esc(fresh)}</div>` : '';

  let buttons = '';
  if (run.phase === 'choose') {
    buttons = choicesFor(room, h).map((c) =>
      `<button data-a="${c.id}" ${c.disabled ? 'disabled' : ''}><b>${esc(c.label)}</b>${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</button>`).join('');
  } else if (run.phase === 'after') {
    const next = rooms[run.room + 1];
    const peek = next.kind === 'monster' && next.boss ? 'Something big breathes below.' : 'The stairs go down into the dark.';
    buttons = `<button class="go" data-a="deeper"><b>Go deeper</b><small>${peek}</small></button>
      <button class="out" data-a="escape"><b>Climb out with ${h.gold} gold</b><small>keep it all, end your run</small></button>`;
  }

  host.innerHTML = `<div class="dd ${hurt ? 'hit' : ''}">
    <div class="dd-stats">
      <span class="dd-hp">❤️ ${h.hp}/${h.maxHp}</span><span>⚔️ ${h.atk}</span><span>🛡️ ${h.def}</span><span>🪙 ${h.gold}</span><span>🧪 ${h.potions}</span>
    </div>
    <div class="dd-depth">${Array.from({ length: ROOMS }, (_, i) => `<i class="${i < run.room ? 'done' : i === run.room ? 'here' : ''}"></i>`).join('')}</div>
    <div class="dd-room">
      <div class="dd-kick">Room ${run.room + 1}${room.kind === 'monster' && room.boss ? ' · the last' : ''}</div>
      <div class="dd-icon">${icon}</div>
      <h2>${esc(name)}</h2>
      <p class="dd-desc">${esc(desc)}</p>
      ${result}
      <div class="dd-choices">${buttons}</div>
      ${over() ? '' : `<button class="dd-potion" data-a="potion" ${h.potions < 1 || h.hp >= h.maxHp ? 'disabled' : ''}>🧪 Drink a potion (+6)</button>`}
    </div>
    <div class="dd-log">${run.log.slice(-6, fresh ? -1 : undefined).reverse().map((l) => `<p>${esc(l)}</p>`).join('')}</div>
  </div>`;
  updateHud();
}

host.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-a]');
  if (!b || b.disabled || over()) return;
  const a = b.dataset.a!;
  const hpBefore = run.hero.hp, goldBefore = run.hero.gold;
  if (!act(day, rooms, run, a)) return;
  save.actions.push(a);
  saveDay(GAME, day, save);
  if (run.hero.hp < hpBefore) blip(110, 0.22, 'sawtooth', 0.12, -50);
  else if (run.hero.gold > goldBefore) [660, 880].forEach((f, i) => setTimeout(() => blip(f, 0.08, 'square', 0.05), i * 60));
  else if (a === 'deeper') blip(220, 0.25, 'sine', 0.1, -110);
  else blip(440, 0.06, 'triangle', 0.08);
  const line = a === 'deeper' ? '' : run.log[run.log.length - 1];
  render(line);
  if (over()) setTimeout(finish, 900);
});

function shareText() {
  const path = run.path.map((a) => PATH_ICON[a] ?? '·').join('');
  const head = run.phase === 'dead'
    ? `💀 fell in room ${run.room + 1}`
    : run.boss ? `👑 beat the boss, out with 🪙${run.hero.gold}` : `🏃 out after room ${run.room + 1} with 🪙${run.hero.gold}`;
  return `Daily Descent #${num}\n${head}\n${path}\nitskade.space/daily-descent`;
}

function finish() {
  const dead = run.phase === 'dead';
  const room = rooms[run.room];
  const killer = room.kind === 'monster' ? room.name : title(room)[1].toLowerCase();
  showCard({
    kicker: `Daily Descent #${num}`,
    title: dead ? 'You fell' : run.boss ? 'Champion of the deep!' : 'You made it out',
    html: dead
      ? `<div class="dbig">💀</div><p>Room ${run.room + 1}, ${esc(killer)}. The gold stays down there.</p>`
      : `<div class="dbig">🪙 ${score(run)}</div><p>${run.boss ? 'You cleared all ten rooms.' : `You climbed out after room ${run.room + 1}.`}</p>`,
    share: shareText(),
    countdown: true,
    streak: streak(GAME, (v) => finished(v as Save)),
    button: { label: 'Look back', onClick: closeCard },
  });
}

// ---------- start ----------
muteButton();
render(save.actions.length ? run.log[run.log.length - 1] ?? '' : '');
if (over()) finish();
else if (!save.actions.length) {
  showCard({
    kicker: `Daily Descent #${num}`,
    title: 'Ten rooms down',
    html: `<p>One choice in each room: fight, sneak, loot. The odds are on the buttons.</p>
      <p>After each room, <b>go deeper</b> or <b>climb out</b> with your gold. Die and you keep nothing.</p>
      <p>Same dungeon, same luck, for everyone today.</p>`,
    button: { label: 'Descend', onClick: () => { closeCard(); blip(220, 0.3, 'sine', 0.1, -110); } },
  });
}
