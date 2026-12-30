// The board a game is played on: places, what can be dug or grown near them, ways between them, and the
// tracks that are there in 1800. One small file for each land, made by `npm run gw:board`.
import { LOST, type Pt } from '../types';
import type { Climate } from './rules';

/** Where trains stop at a place: a point beside its streets, and which way the rails run there. */
export interface Halt { x: number; y: number; tx: number; ty: number }
/** Water that comes down to a town by itself: how long the aqueduct is, its course from the spring to the town, and where it ends there. */
export interface Spring { km: number; x: number; y: number; pts: Pt[] }
/** A village, or a place where one can be founded. In map cells, which are kilometres. */
export interface Place { x: number; y: number; kind: Climate; hills: boolean; coast: boolean; /** How many waterwheels its streams can turn. */ wheels: number; /** Its number among the towns of the land, or -1: nobody lives there yet. */ town: number; /** Not in the file: found with the ground for everything else. Some places have no room for one. */ halt?: Halt; /** Only where there are hills high and near enough. */ spring?: Spring }
/** Somewhere to dig, grow or fish. far: how many kilometres from its village, rich: how often it can be made bigger. */
export interface Site { good: string; node: number; far: number; rich: number; x: number; y: number }
/** A way somebody could build, for players without a map. */
export interface Way { a: number; b: number; km: number; hard: number; hills: number }
export interface Lane { a: number; b: number; km: number }
/** A stretch of one of the land's old roads, between two ends: places first, then crossings. */
export interface Old { a: number; b: number; km: number; hard: number; hills: number; line: number; s0: number; s1: number }
export interface Board { land: number; places: Place[]; sites: Site[]; ways: Way[]; sea: Lane[]; /** Where old roads meet away from any place. */ cross: { x: number; y: number }[]; old: Old[] }
/** Fetches the board of a land. */
export async function bring(url: string): Promise<Board> { const r = await fetch(url).catch(() => null); if (!r?.ok) throw new Error(`${LOST}: the board`); return (await r.json()) as Board; }
