// Shared by the daily games: which day it is (UTC, the same for everyone), a seeded random
// generator, keeping today's progress on this device, the countdown, sharing and small sounds.

export const dayKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
export const isDayKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Today's puzzle, or ?day=YYYY-MM-DD to replay an earlier one (never a future one). */
export function currentDay(): string {
  const q = new URLSearchParams(location.search).get('day');
  const today = dayKey();
  return isDayKey(q) && q <= today ? q : today;
}

/** Puzzle number: #1 is the launch day. */
export const dayNum = (day: string, launch: string) =>
  Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(launch + 'T00:00:00Z')) / 864e5) + 1;

export function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** mulberry32: small, fast, and the same numbers in every browser and on the server. */
export function rng(seed: number | string): () => number {
  let a = (typeof seed === 'string' ? hash(seed) : seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- today's progress on this device ----------
export function loadDay<T>(game: string, day: string): T | null {
  try {
    const raw = localStorage.getItem(`${game}:${day}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function saveDay<T>(game: string, day: string, v: T) {
  try { localStorage.setItem(`${game}:${day}`, JSON.stringify(v)); } catch { /* private mode: play on without saving */ }
}

/** Days in a row with a finished game, ending today or yesterday. */
export function streak(game: string, finished: (v: unknown) => boolean): number {
  let n = 0;
  let d = dayKey();
  if (!finished(loadDay(game, d))) d = dayKey(Date.now() - 864e5);
  while (finished(loadDay(game, d))) {
    n++;
    d = dayKey(Date.parse(d + 'T00:00:00Z') - 864e5);
  }
  return n;
}

/** Streak, best streak and days played, from every saved day of this game on this device. */
export function stats(game: string, finished: (v: unknown) => boolean): { streak: number; best: number; played: number } {
  const days: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? '';
      const d = k.slice(game.length + 1);
      if (k.startsWith(game + ':') && isDayKey(d) && finished(loadDay(game, d))) days.push(d);
    }
  } catch { /* no storage */ }
  days.sort();
  let best = 0, run = 0, prev = '';
  for (const d of days) {
    run = prev && Date.parse(d + 'T00:00:00Z') - Date.parse(prev + 'T00:00:00Z') === 864e5 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { streak: streak(game, finished), best, played: days.length };
}

/** The game's address, written so chat apps make it a link. */
export const link = (slug: string) => `https://itskade.space/${slug}`;

/** A short vibration on phones (off with the mute button). */
export function buzz(p: number | number[]) {
  if (isMuted() || typeof navigator === 'undefined' || !navigator.vibrate) return;
  if ((navigator as unknown as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false) return;
  try { navigator.vibrate(p); } catch { /* not allowed */ }
}

/** "5h 12m" until the next puzzle (midnight UTC). */
export function untilNext(now = Date.now()): string {
  const next = Date.parse(dayKey(now) + 'T00:00:00Z') + 864e5;
  const m = Math.max(0, Math.ceil((next - now) / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/** Share sheet on phones, clipboard elsewhere. Resolves to what happened, for a button label. */
export async function share(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ text });
      return 'shared';
    }
  } catch { /* cancelled: fall back to copying */ }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

// ---------- sound: tiny synth blips, no files ----------
let ac: AudioContext | null = null;
let muted: boolean | null = null; // read on first use, so this file also loads where there's no localStorage (server, tests)
export function isMuted() {
  if (muted === null) {
    try { muted = localStorage.getItem('daily:muted') === '1'; } catch { muted = false; }
  }
  return muted;
}
export function toggleMute() {
  muted = !isMuted();
  try { localStorage.setItem('daily:muted', muted ? '1' : '0'); } catch { /* ignore */ }
  return muted;
}
/** A short tone: freq in Hz, length in seconds, 'sine' | 'square' | 'triangle' | 'sawtooth'. */
export function blip(freq: number, len = 0.08, type: OscillatorType = 'sine', vol = 0.12, slide = 0) {
  if (isMuted()) return;
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') void ac.resume();
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  } catch { /* no audio: fine */ }
}
