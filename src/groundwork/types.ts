// What stands on a land, as the planner leaves it and the page draws it. Places are map cells (x to the
// east, y to the south), heights are paper heights. Times run from 0 (1800) to 1 (1890): `at` is when a
// thing appears, `gone` when it makes way (9: never). `o` is how far one can zoom out before it hides.
export type Pt = [x: number, y: number];
/** What goes wrong with the way of a land's file begins like this, so that the page can tell it from other faults. */
export const LOST = 'The land did not arrive';

/** A river: points with half its width there, from the spring to the mouth. */
export type Bed = [x: number, y: number, half: number][];
/** A line on the map: its points, how far along each one lies, and how high. */
export interface Line extends Array<Pt> { len: number[]; total: number; y?: number[] }

export interface Rail extends Line {
  y: number[];
  /** Which points overlap the line this one branches off. */
  over: Uint8Array;
  /** When its first rail is laid; the last follows 0.42 later. */
  t0: number;
  /** Which way it sets out and arrives, where it meets other lines. */
  ta?: Pt; tb?: Pt;
  /** Ends with a buffer stop: 0 its start, 1 its end. */
  caps?: number[];
  /** Bays that stand on an arch, and those of them that stand on two rows of arches. */
  arch: number[]; rows?: number[];
  /** Stretches where nothing of it is to be seen, because it passes under something. */
  under?: { a: number; b: number }[];
  /** Where the line crosses low water, from and to along it: nothing stands under it there, and iron girders carry it, unless another line is in the way. */
  spans: { a: number; b: number; iron: boolean }[];
}

export interface Road extends Line {
  y: number[];
  /** Built at this time; 0 is older than 1800. */
  late: number;
  /** Rolled out from its beginning to its end, while the clock goes from 0 to 1. */
  roll?: boolean;
  /** Where town paving swallows it. */
  gone: number[];
  bridges: { s: number; half: number; h: number }[];
}

export type Kind = 'cold' | 'mild' | 'dry' | 'hot';
/** A block of houses: its place in the street plan and when it is built. walk: how far round it people can go, from where to where. */
export interface Block { i: number; j: number; t: number; walk?: [from: number, length: number] }
export interface Bay { x: number; y: number; a: number; d: number; h?: number }
export interface Town {
  x: number; y: number;
  /** Its number, 0 to 13. */
  k: number;
  kind: Kind;
  /** The middle of its streets, which way they run, and how they bend. */
  cx: number; cy: number; rot: number; k1: number; k2: number;
  /** The paper sheet it stands on. */
  level: number;
  /** From the middle to the last street. */
  reach: number;
  blocks: Block[]; bay?: Bay;
  /** The station: where, and which way its front looks. */
  stn: { x: number; y: number; nx: number; ny: number; /** How far its yard runs before its door. */ yard: number };
}

export interface House { m: string; x: number; y: number; gy: number; th: number; s: number; sy: number; w: string; r: string; at: number; gone: number; o: number }
/** Four corners, the ground it lies on, and how thick it is. kind 0 to 4 are crops, 5 is a hedge. */
export interface Field { q: [Pt, Pt, Pt, Pt]; y: number; h: number; c: string; kind: number; at: number; gone: number; dir: number }
/** A lamp: when it is first lit, how it glows (c, k, s), and how much of the ground it lights (v, h). */
export interface Lamp { x: number; y: number; gy: number; at: number; up: number; c: string; k: number; s: number; post: number; v: number; h: number }
/** Smoke rises here, in world coordinates. small: 0 a works, 1 a pit, 2 a chimney. */
export interface Smoke { x: number; z: number; gy: number; up: number; at: number; small: number }
export type TreeKind = 'leaf' | 'fir' | 'palm' | 'flat' | 'bush' | 'reed';
/** All trees of one kind, in columns: place, size, colour (its number in the list), when they appear and make way. */
export interface Grove { kind: TreeKind; x: Float32Array; y: Float32Array; s: Float32Array; c: Uint8Array; from: Float32Array; gone: Float32Array }
export interface Woods { colours: string[]; groves: Grove[] }

export interface Ship { x: number; y: number; gy: number; a: number; big: boolean; late: boolean }
export interface Cloud { mx: number; my: number; x: number; z: number; s: number }

/** The land itself, as maps. */
export interface Maps {
  /** The height field, in paper levels. */
  field: Float32Array;
  /** The climate of every cell, and the channel each climate is drawn in. */
  clim: Uint8Array; channel: Int8Array;
  lake: Uint8Array;
  /** Rivers before their corners are rounded (see drawn() in maps.ts). */
  rivers: Bed[];
}

/** Everything planned on one land. */
export interface Plan {
  seed: number;
  maps: Maps;
  towns: Town[]; rails: Rail[]; roads: Road[]; houses: House[]; fields: Field[]; lamps: Lamp[]; smoke: Smoke[];
  woods: Woods; ships: Ship[]; seaways: Line[]; clouds: Cloud[];
  /** The widest open sea, for the compass star. */
  rose: { x: number; y: number; d: number };
}
