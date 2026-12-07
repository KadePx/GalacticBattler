// Gravity Well: the rules and the day's puzzle, with no DOM, so the page, a worker and node can all use it.
//
// The well is 5 columns of 8 letters. Spell a word (3+ letters) through touching letters, sideways
// and diagonals included, and those letters leave the well; whatever sat above them falls down.
// Score like golf: one stroke per word, plus one per letter you could not clear. Par is the best a
// few quick solver runs managed on the same well.
import { rng } from '../daily/day';

export const COLS = 5;
export const ROWS = 8;
export const MIN_WORD = 3;

/** Columns, bottom letter first. */
export type Well = string[][];
export interface Cell { c: number; r: number }

// ---------- words ----------
interface Node { [ch: string]: Node | boolean | undefined; $?: boolean }
export interface Dict { root: Node; has(w: string): boolean }

export function makeDict(text: string): Dict {
  const root: Node = {};
  for (const raw of text.split('\n')) {
    const w = raw.trim();
    if (w.length < MIN_WORD) continue;
    let n = root;
    for (const ch of w) n = (n[ch] as Node) ??= {};
    n.$ = true;
  }
  return {
    root,
    has(w: string) {
      let n: Node | undefined = root;
      for (const ch of w) { n = n[ch] as Node | undefined; if (!n) return false; }
      return !!n.$;
    },
  };
}

// ---------- the well ----------
export const clone = (w: Well): Well => w.map((col) => col.slice());
export const lettersLeft = (w: Well) => w.reduce((n, col) => n + col.length, 0);
export const at = (w: Well, c: number, r: number) => w[c]?.[r];
export const touching = (a: Cell, b: Cell) => Math.abs(a.c - b.c) <= 1 && Math.abs(a.r - b.r) <= 1 && !(a.c === b.c && a.r === b.r);
export const wordOf = (w: Well, path: Cell[]) => path.map((p) => w[p.c][p.r]).join('');

/** Takes the path's letters out; everything above them falls. */
export function remove(w: Well, path: Cell[]): Well {
  const out = clone(w);
  for (let c = 0; c < COLS; c++) {
    const gone = new Set(path.filter((p) => p.c === c).map((p) => p.r));
    if (gone.size) out[c] = out[c].filter((_, r) => !gone.has(r));
  }
  return out;
}

/** Every word in the well, as one path each (the first found), longest first. */
export function allWords(w: Well, dict: Dict, limit = Infinity): { word: string; path: Cell[] }[] {
  const found = new Map<string, Cell[]>();
  const used = new Set<string>();
  const path: Cell[] = [];
  const walk = (c: number, r: number, node: Node, word: string) => {
    const ch = w[c][r];
    const next = node[ch] as Node | undefined;
    if (!next) return;
    const k = c * 16 + r;
    used.add(String(k));
    path.push({ c, r });
    const wd = word + ch;
    if (next.$ && wd.length >= MIN_WORD && !found.has(wd)) found.set(wd, path.slice());
    if (found.size < limit) {
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
        const nc = c + dc, nr = r + dr;
        if ((dc || dr) && nc >= 0 && nc < COLS && nr >= 0 && nr < w[nc].length && !used.has(String(nc * 16 + nr))) walk(nc, nr, next, wd);
      }
    }
    path.pop();
    used.delete(String(k));
  };
  for (let c = 0; c < COLS; c++) for (let r = 0; r < w[c].length; r++) walk(c, r, dict.root, '');
  return [...found].map(([word, p]) => ({ word, path: p })).sort((a, b) => b.word.length - a.word.length);
}

export const score = (words: number, left: number) => words + left;

// ---------- the day's well ----------
// Letter weights: roughly English, with the awkward ones rare so a well is never hopeless.
const BAG = 'E12A9I8O8U3N6R6T6L5S5D4G3C3M3B2P2H2F2Y2W2K1V1'.match(/[A-Z]\d+/g)!.flatMap((s) => Array(+s.slice(1)).fill(s[0].toLowerCase()));
const VOWELS = new Set('aeiou');

function fill(rand: () => number): Well {
  // 40 letters, 15 or 16 of them vowels, then shuffled into the columns
  const vowels = BAG.filter((l) => VOWELS.has(l)), cons = BAG.filter((l) => !VOWELS.has(l));
  const pick = (from: string[]) => from[Math.floor(rand() * from.length)];
  const nv = 15 + Math.floor(rand() * 2);
  const letters = [...Array.from({ length: nv }, () => pick(vowels)), ...Array.from({ length: COLS * ROWS - nv }, () => pick(cons))];
  for (let i = letters.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [letters[i], letters[j]] = [letters[j], letters[i]]; }
  return Array.from({ length: COLS }, (_, c) => letters.slice(c * ROWS, (c + 1) * ROWS));
}

// Par only counts words a person is likely to spot: the long ones the list knows are mostly obscure.
const PAR_MAX = 6;

/** One quick greedy run: mostly the longest word, with a little chance in the choice. */
function greedy(start: Well, dict: Dict, rand: () => number): { words: string[]; left: number } {
  let w = start;
  const words: string[] = [];
  for (;;) {
    const all = allWords(w, dict).filter((m) => m.word.length <= PAR_MAX);
    if (!all.length) break;
    const top = all.filter((m) => m.word.length >= all[0].word.length - 1).slice(0, 6);
    const m = rand() < 0.6 ? all[0] : top[Math.floor(rand() * top.length)];
    words.push(m.word);
    w = remove(w, m.path);
  }
  return { words, left: lettersLeft(w) };
}

export interface Puzzle { well: Well; par: number; example: string[] }

/** The same well and par for everyone on a given day. */
export function puzzle(day: string, dict: Dict): Puzzle {
  let best: Puzzle | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const rand = rng(`gravity-well:${day}:${attempt}`);
    const well = fill(rand);
    let run = { words: [] as string[], left: Infinity };
    for (let k = 0; k < 8; k++) {
      const r = greedy(well, dict, rand);
      if (score(r.words.length, r.left) < score(run.words.length, run.left)) run = r;
    }
    const p = { well, par: score(run.words.length, run.left), example: run.words };
    // a well the solver can empty completely is the kind we want; otherwise keep the best one seen
    if (run.left === 0) return p;
    if (!best || p.par < best.par) best = p;
  }
  return best!;
}
