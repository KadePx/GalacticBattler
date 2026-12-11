// Gravity Well: the page. Trace a word through touching letters (drag, or tap one by one and tap the
// last letter again), drop it, and the letters above fall into the gap. Empty the well in as few words
// as you can. Rules and the day's well are in ./sim.ts; par is worked out in ./par.worker.ts.
import { blip, buzz, currentDay, dayNum, link, loadDay, saveDay, stats } from '../daily/day';
import { closeCard, muteButton, showCard } from '../daily/ui';
import { COLS, MIN_WORD, ROWS, allWords, lettersLeft, makeDict, remove, score, touching, wordOf, type Cell, type Dict, type Puzzle, type Well } from './sim';

const GAME = 'gravity-well';
const LAUNCH = '2026-12-06'; // puzzle #1
const day = currentDay();
const num = dayNum(day, LAUNCH);

interface Save { moves: Cell[][]; done: boolean }
const finished = (v: unknown) => !!(v as Save | null)?.done;
const save: Save = loadDay<Save>(GAME, day) ?? { moves: [], done: false };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wellEl = $('well'), wordEl = $('word'), undoBtn = $<HTMLButtonElement>('undo'), quitBtn = $<HTMLButtonElement>('quit'), dropBtn = $<HTMLButtonElement>('drop');
const trail = wellEl.querySelector('polyline')!;
$('num').textContent = `#${num}`;

let dict: Dict;
let puz: Puzzle;
let well: Well = [];
let ids: number[][] = []; // which tile element sits at each spot, kept in step with `well`
const tiles = new Map<number, HTMLElement>();
let path: Cell[] = [];
let size = 56;
let busy = false; // letters are falling: wait

// ---------- loading: the word list, then the day's well (cached after the first time) ----------
async function load() {
  const words = await (await fetch('/gravity-well/words.txt')).text();
  dict = makeDict(words);
  const key = `${GAME}:puzzle:${day}`;
  try { puz = JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { /* none */ }
  if (!puz) {
    puz = await new Promise<Puzzle>((ok) => {
      const w = new Worker(new URL('./par.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { ok(e.data); w.terminate(); };
      w.postMessage({ day, words });
    });
    try { localStorage.setItem(key, JSON.stringify(puz)); } catch { /* fine */ }
  }
  $('npar').textContent = String(puz.par);
  rebuild(true);
  if (save.done) result();
  else if (!save.moves.length) intro();
  else hint();
}

/** The well as it stands after the saved moves. */
function rebuild(first = false) {
  well = puz.well.map((c) => c.slice());
  ids = well.map((col, c) => col.map((_, r) => c * ROWS + r));
  for (const m of save.moves) apply(m);
  if (first) {
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const el = document.createElement('div');
      el.className = 't';
      el.innerHTML = `<i>${puz.well[c][r]}</i>`;
      wellEl.append(el);
      tiles.set(c * ROWS + r, el);
    }
  }
  const alive = new Set(ids.flat());
  for (const [id, el] of tiles) if (!alive.has(id)) { el.remove(); tiles.delete(id); }
  layout(first);
  tally();
}

function apply(p: Cell[]) {
  const gone = new Set(p.map((q) => q.c * ROWS + q.r));
  ids = ids.map((col, c) => col.filter((_, r) => !gone.has(c * ROWS + r)));
  well = remove(well, p);
}

// ---------- drawing ----------
function fit() {
  const m = document.querySelector('main')!.getBoundingClientRect();
  size = Math.max(36, Math.floor(Math.min((m.width - 16) / COLS, (m.height - 36) / ROWS, 74)));
  wellEl.style.setProperty('--s', `${size}px`);
}

const pos = (c: number, r: number) => `translate(${c * size}px, ${-r * size}px)`;

function layout(dropIn = false) {
  fit();
  ids.forEach((col, c) => col.forEach((id, r) => {
    const el = tiles.get(id)!;
    if (dropIn) {
      // the first fill: every letter falls in from above, bottom rows first
      el.style.transition = 'none';
      el.style.transform = pos(c, r + ROWS + 2);
      void el.offsetWidth;
      el.style.transition = '';
      el.style.transitionDelay = `${r * 45 + c * 18}ms`;
      setTimeout(() => { el.style.transitionDelay = ''; }, 900);
    }
    el.style.transform = pos(c, r);
    el.classList.remove('on', 'ok');
  }));
  draw();
}

function tally() {
  $('nwords').textContent = String(save.moves.length);
  $('nleft').textContent = String(lettersLeft(well));
  undoBtn.disabled = busy || save.done || (!path.length && !save.moves.length);
  quitBtn.disabled = busy || save.done || !puz || !save.moves.length;
}

const valid = () => path.length >= MIN_WORD && dict.has(wordOf(well, path));

function draw() {
  const ok = valid();
  for (const el of tiles.values()) el.classList.remove('on', 'ok');
  for (const p of path) tiles.get(ids[p.c][p.r])?.classList.add('on', ...(ok ? ['ok'] : []));
  const h = wellEl.clientHeight;
  trail.setAttribute('points', path.map((p) => `${8 + p.c * size + size / 2},${h - 8 - p.r * size - size / 2}`).join(' '));
  if (path.length) {
    wordEl.className = ok ? 'ok' : '';
    wordEl.textContent = wordOf(well, path);
  } else hint();
  dropBtn.disabled = !ok || busy;
  tally();
}

function hint(text?: string) {
  wordEl.className = 'hint';
  wordEl.textContent = text ?? (matchMedia('(pointer: coarse)').matches ? 'Drag through letters, or tap them one by one' : 'Drag through touching letters, diagonals too');
}

// ---------- playing ----------
const same = (a?: Cell, b?: Cell) => !!a && !!b && a.c === b.c && a.r === b.r;
const inPath = (p: Cell) => path.findIndex((q) => same(p, q));

/** The letter under the pointer; while dragging, only near a letter's middle, so diagonals are easy. */
function cellAt(x: number, y: number, strict: boolean): Cell | null {
  const b = wellEl.getBoundingClientRect();
  const fx = (x - b.left - 8) / size, fy = (b.bottom - 8 - y) / size;
  const c = Math.floor(fx), r = Math.floor(fy);
  if (c < 0 || c >= COLS || r < 0 || r >= well[c].length) return null;
  if (strict && Math.hypot(fx - c - 0.5, fy - r - 0.5) > 0.42) return null;
  return { c, r };
}

function add(p: Cell) {
  path.push(p);
  blip(330 + path.length * 55, 0.06, 'triangle', 0.07);
  buzz(8);
}

let dragging = false, moved = false, tapLast = false;

wellEl.addEventListener('pointerdown', (e) => {
  if (busy || save.done || !puz) return;
  const p = cellAt(e.clientX, e.clientY, false);
  if (!p) { path = []; draw(); return; }
  wellEl.setPointerCapture(e.pointerId);
  dragging = true; moved = false;
  tapLast = path.length > 0 && same(p, path[path.length - 1]);
  if (tapLast) return; // a second tap on the last letter drops the word (on release)
  const i = inPath(p);
  if (i >= 0) path = path.slice(0, i + 1);
  else if (path.length && touching(p, path[path.length - 1])) add(p);
  else { path = []; add(p); }
  draw();
});

wellEl.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const p = cellAt(e.clientX, e.clientY, true);
  if (!p || same(p, path[path.length - 1])) return;
  if (same(p, path[path.length - 2])) { path.pop(); moved = true; draw(); return; }
  if (inPath(p) < 0 && touching(p, path[path.length - 1])) { add(p); moved = true; tapLast = false; draw(); }
});

const up = () => {
  if (!dragging) return;
  dragging = false;
  if (moved || tapLast) {
    if (path.length >= MIN_WORD || tapLast) drop();
    else { path = []; draw(); }
  }
};
wellEl.addEventListener('pointerup', up);
wellEl.addEventListener('pointercancel', () => { dragging = false; });

function drop() {
  if (busy || !path.length) return;
  const w = wordOf(well, path);
  if (path.length < MIN_WORD || !dict.has(w)) {
    wordEl.className = 'bad';
    wordEl.textContent = path.length < MIN_WORD ? 'At least 3 letters' : `${w.toUpperCase()} isn't in the word list`;
    wellEl.classList.remove('shake'); void wellEl.offsetWidth; wellEl.classList.add('shake');
    blip(150, 0.16, 'square', 0.05, -50);
    buzz([30, 40, 30]);
    path = [];
    setTimeout(() => { if (!path.length) draw(); }, 1100);
    for (const el of tiles.values()) el.classList.remove('on', 'ok');
    trail.setAttribute('points', '');
    return;
  }
  // into the pull: the letters swirl down out of the well, then the rest falls
  busy = true;
  const taken = path;
  path = [];
  for (const [i, p] of taken.entries()) {
    const el = tiles.get(ids[p.c][p.r])!;
    el.classList.add('gone');
    el.style.transitionDelay = `${i * 35}ms`;
    el.style.transform = `translate(${2 * size}px, ${size * 1.2}px)`;
  }
  [523, 659, 784].forEach((f, i) => setTimeout(() => blip(f + w.length * 20, 0.14, 'sine', 0.09), i * 70));
  buzz(20);
  save.moves.push(taken);
  saveDay(GAME, day, save);
  wordEl.className = 'ok';
  wordEl.textContent = w;
  trail.setAttribute('points', '');
  setTimeout(() => {
    rebuild();
    busy = false;
    if (lettersLeft(well) === 0 || !allWords(well, dict, 1).length) end();
    else { draw(); hint(); }
  }, 420 + taken.length * 35);
}

dropBtn.onclick = drop;
undoBtn.onclick = () => {
  if (busy || save.done) return;
  if (path.length) { path = []; draw(); return; }
  save.moves.pop();
  saveDay(GAME, day, save);
  rebuild(true);
  draw();
};
// Stuck? End the game where it stands: the letters still in the well count against you. Two taps.
let quitArmed = 0;
quitBtn.onclick = () => {
  if (busy || save.done) return;
  if (quitArmed) { clearTimeout(quitArmed); quitArmed = 0; quitBtn.textContent = 'End here'; end(); return; }
  quitBtn.textContent = `End? ${lettersLeft(well)} left`;
  quitArmed = window.setTimeout(() => { quitArmed = 0; quitBtn.textContent = 'End here'; }, 3000);
};
addEventListener('keydown', (e) => {
  if (e.key === 'Enter') drop();
  else if (e.key === 'Escape') { path = []; draw(); }
  else if (e.key === 'Backspace') { path.pop(); draw(); }
});
addEventListener('resize', () => { if (puz) layout(); });

// ---------- cards ----------
function intro() {
  showCard({
    kicker: `Gravity Well #${num}`,
    title: 'Empty the well',
    html: `<ul class="rules">
      <li>Spell a word through letters that touch, diagonals too. Three letters or more.</li>
      <li>The word drops out of the well, and the letters above it fall down.</li>
      <li>Every word costs a stroke, and so does every letter you leave behind. Today's par is <b>${puz.par}</b>.</li>
    </ul>`,
    button: { label: 'Start', onClick: () => { closeCard(); hint(); } },
  });
}

function end() {
  save.done = true;
  saveDay(GAME, day, save);
  tally();
  hint(lettersLeft(well) ? 'No words left to make' : 'The well is empty');
  setTimeout(result, 700);
}

const keycap = (n: number) => `${Math.min(n, 9)}️⃣`;

function result() {
  const words = save.moves.length, left = lettersLeft(well), sc = score(words, left), d = sc - puz.par;
  const title = d < 0 ? `${-d} under par` : d === 0 ? 'Right on par' : left === 0 ? 'Well emptied' : `${d} over par`;
  const lens = save.moves.map((m) => m.length);
  const shareText = [
    `Gravity Well #${num}`,
    `🕳️ ${sc} (par ${puz.par}) · ${words} word${words === 1 ? '' : 's'}${left ? `, ${left} left` : ''}`,
    lens.map(keycap).join(''),
    link(GAME),
  ].join('\n');
  const { streak, best, played } = stats(GAME, finished);
  showCard({
    kicker: `Gravity Well #${num}`,
    title,
    html: `<div class="dbig">${sc}</div>
      <p>${words} word${words === 1 ? '' : 's'}${left ? ` and ${left} letter${left === 1 ? '' : 's'} left` : ', not a letter left'}. Par was ${puz.par}.</p>
      <p style="font-size:13px">One way to par: ${puz.example.map((w) => w.toUpperCase()).join(' · ')}</p>`,
    share: shareText,
    countdown: true,
    streak, best, played,
  });
}

muteButton();
void load();
