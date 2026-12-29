// Keeps the player's land in this browser, one for each of the lands, so that closing the page loses nothing.
import type { Place } from '../view';
import { IDS, type State } from './world';

/** Goes up whenever a saved land from before could not be read any more. Goods and sites that have only been added are no reason: see carry.ts. */
const LAYOUT = 2;
/** seen: what the player has been told already. */
/** Where somebody looked at the shared land, and what they know already. hour: that of the land when they left. */
export interface Look { at: Partial<Place>; time: string; seen: string[]; land?: number; hour?: number }
export interface Kept { v: number; goods: string; s: State; names: string[]; at: Partial<Place>; time: string; seen: string[] }

const key = (land: number): string => `groundwork-play-${land}`;
/** Four places after the point are plenty, and make it a third as long. */
const short = (_: string, v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);

export function load(land: number, places: number, sites: number): Kept | null {
  try { const t = localStorage.getItem(key(land)); if (!t) return null; const k = JSON.parse(t) as Kept, { s } = k; return k.v === LAYOUT && `${IDS.join()},`.startsWith(`${k.goods},`) && s.land === land && s.size.length === places && s.level.length <= sites && Number.isFinite(s.hour) ? k : null; } catch { return null; } // a land that cannot be read is a new land
}
/** Gives false where the browser will not keep it. */
export function save(land: number, k: Omit<Kept, 'v' | 'goods'>): boolean { try { localStorage.setItem(key(land), JSON.stringify({ v: LAYOUT, goods: IDS.join(), ...k }, short)); return true; } catch { return false; } }
export function forget(land: number): void { try { localStorage.removeItem(key(land)); } catch { /* there is nothing to forget */ } }
/** Nothing of the game is kept in this browser: somebody is here for the first time. */
export const newcomer = (lands: number[]): boolean => { try { return !lands.some((n) => localStorage.getItem(key(n)) !== null); } catch { return true; } };
/** Small choices that hold for every land. */
export const wish = (k: string, d: string): string => { try { return localStorage.getItem(`groundwork-${k}`) ?? d; } catch { return d; } };
export const wished = (k: string, v: string): void => { try { localStorage.setItem(`groundwork-${k}`, v); } catch { /* it holds until the page is closed */ } };
