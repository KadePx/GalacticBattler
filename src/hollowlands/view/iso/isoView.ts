// The colony in isometric pixel art (the default look; ?look=classic gives the old top-down view).
// One tile is a 24x12 diamond. Ground is painted per 16x16 patch; everything standing (buildings,
// trees, walls, props, people, animals) is a sprite in one depth-sorted layer. Buildings are cut
// into one-tile-wide slices, each sorted by the footprint tile at its front edge, so a long building
// and a person standing behind part of it come out in the right order. A clicked or followed
// building, and the one your own colonist is in, lifts its roof to show the room the sim really has.
// Art comes from the manifest (npm run hl:art); anything without art is painted as a placeholder
// in the art's palette. The view only ever reads the colony: everything here comes from state and
// tick, so two browsers show the same town.

import { Application, Container, Graphics, Matrix, Point, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../config';
import { cells, CROPS, HOMES, shapeOf, TPL } from '../../sim/data/buildings';
import { TOOL_FOR } from '../../sim/jobs';
import { PROFS } from '../../sim/data/professions';
import { marketOpen, cartSlots } from '../../sim/market';
import { NB_INFO } from '../../sim/neigh';
import { STAGE, stage } from '../../sim/pawn';
import { B, F, type Bld, type Colony, type Id, type Pawn, type RaceK, type Visitor } from '../../sim/types';
import { VIS_INFO, VIS_SAY } from '../../sim/visit';
import { BLD_ICON, SWINGING, SWINGS, TECH_HELD, WORK_HELD, activityKey, drawActivity, drawBeast, drawBubble, drawFoe, drawHeld, drawMark } from '../figures';
import { Fx, type FxPawn } from '../fx';
import { Life } from '../life';
import type { Pick } from '../map';
import { NatureView } from '../nature';
import { Street } from '../street';
import { drawSails, drawWheel } from '../techart';
import { TS, lightOf, paletteAt } from '../tiles';
import { actText } from '../words';
import { yearsAt } from '../look';
import { Art, HH, HW, hash, opaque, picFromCanvas, stripsOf, type Pic } from './art';
import { bodyOf, grown, paintOf, paintSig, repaint, westward } from './bodies';
import { campParts, drawCamp, drawLists, joustRiders, listParts, type Part } from './flat';
import { Ground } from './ground';
import { PAL, doorOf, paintBlock, paintFigure, paintInside, paintPart, paintSmall, paintWallTile, seedOf } from './paint';

const CS = 16;
const OPEN_AIR = new Set(['well', 'field', 'graveyard', 'pen']);
const isWall = (s: number): boolean => s === B.FENCE || s === B.LOWWALL;
const isHeavy = (s: number): boolean => s === B.WALL_STONE || s === B.WALL_WOOD;
/** The town wall, the palisade and the castle's walls: drawn from the wall kit by syncWalls, not per tile. */
const isRing = (s: number): boolean => s === B.PALISADE || s === B.CWALL || s === B.CTOWER || s === B.GATE || s === B.RUBBLE;
const FONT = 'Inter, system-ui, sans-serif';
/** dev: how walls on the screen-vertical diagonal are drawn (?diag=quarter|full) */
const DIAG_MODE = new URLSearchParams(location.search).get('diag') ?? 'full';

// Sky colour through the day: [hour, r, g, b, darkness] (as the classic view)
const SKY: number[][] = [
  [0, 0.42, 0.48, 0.8, 1], [4.6, 0.42, 0.48, 0.8, 1], [5.6, 0.62, 0.58, 0.78, 0.7], [6.5, 1, 0.84, 0.74, 0.25], [7.5, 1, 1, 1, 0],
  [17.5, 1, 1, 1, 0], [18.6, 1, 0.86, 0.7, 0.15], [19.6, 0.86, 0.62, 0.66, 0.5], [21, 0.42, 0.48, 0.8, 1], [24, 0.42, 0.48, 0.8, 1],
];
const WX: number[][] = [[1, 1, 1, 0, 0], [0.93, 0.94, 0.96, 0.03, 0.02], [0.82, 0.86, 0.92, 0.1, 0.06], [0.64, 0.68, 0.78, 0.28, 0.1], [0.95, 0.97, 1, 0.03, 0.1], [0.92, 0.94, 0.95, 0.06, 0.28]];

/** Trades that share a figure. */
export const FIG_OF: Record<string, string> = { baker: 'baker-cook', cook: 'baker-cook', builder: 'carpenter-builder', carpenter: 'carpenter-builder', miner: 'miner-mason', mason: 'miner-mason' };
/** The work loop of each figure (by 'figure:trade' where one body has two). */
export const WORK_VERB: Record<string, string> = {
  'baker-cook:baker': 'work-kneading', 'baker-cook:cook': 'work-stirring', 'carpenter-builder:builder': 'work-hammering', 'carpenter-builder:carpenter': 'work-sawing',
  'baker-cook': 'work-kneading', 'carpenter-builder': 'work-hammering', 'miner-mason': 'work-mining',
  bard: 'work-playing', brewer: 'work-brewing', butcher: 'work-chopping', dyer: 'work-stirring', farmer: 'work-hoeing', fisher: 'work-fishing', glazier: 'work-blowing',
  gravedigger: 'work-digging', guard: 'work-standguard', healer: 'work-tending', herbalist: 'work-picking', herder: 'work-tending', hunter: 'work-drawing',
  jeweller: 'work-examining', lorekeeper: 'work-reading', midwife: 'work-rocking', miller: 'work-heaving', potter: 'work-shaping', priest: 'work-praying',
  printer: 'work-pulling', quartermaster: 'work-checking', ratcatcher: 'work-catching', scout: 'work-keeping', smith: 'work-hammering', tanner: 'work-scraping',
  tavernkeeper: 'work-serving', weaver: 'work-spinning', woodcutter: 'work-chopping',
  // those with no trade: at any work
  'ruler-man': 'work-addressing', 'ruler-woman': 'work-addressing', 'teen-boy': 'work-carrying', 'teen-girl': 'work-sweeping', 'unskilled-man': 'work-hauling', 'unskilled-woman': 'work-hauling',
  'child-boy': 'work-playing', 'child-girl': 'work-playing', 'elder-man': 'work-resting', 'elder-woman': 'work-resting',
};
/** Which people's set of figures each people uses (humans: the main set); half-elves and half-orcs use the elf and orc sets. */
export const RACE_SET: Partial<Record<RaceK, string>> = { dwarf: 'dwarf', elf: 'elf', halfling: 'halfling', orc: 'orc', goblin: 'goblin', halfelf: 'elf', halforc: 'orc' };
/** What they do sitting down, where the figure has a sitting pose. */
const SITTING = new Set(['eat', 'relax', 'drink', 'listen', 'chess', 'dice', 'read', 'rest', 'mourn', 'stargaze']);

/** Who a visitor is drawn as, by kind. */
const GUEST_FOLK: Record<string, string> = {
  merchant: 'quartermaster', minstrel: 'bard', pilgrim: 'monk', refugee: 'traveller', wizard: 'wizard', taxman: 'crier', hunter: 'crossbowman', guard: 'guard',
  mule: 'herd:mule', trader: 'traveller', envoy: 'noble/m', herald: 'crier', carter: 'farmer/m', knight: 'knight', escort: 'guard', bride: 'noble/f', groom: 'noble/m',
};

/** Something in the sorted layer that a click can land on. */
interface Obj { spr: Sprite; pic: Pic; ox: number; tile: number; bld?: number; grave?: number; pawn?: Id; guest?: number; /** part of an open room (floor, walls, furniture): tested after people */ inner?: boolean; /** faded in front of an open room: taps go through */ ghost?: boolean }

interface Facade { b: Bld; key: string; pic: Pic; strips: Obj[]; top: number; cx: number; rect: [number, number, number, number] }
interface Inside { key: string; pic: Pic; objs: Obj[] }

interface PawnV {
  root: Container; spr: Sprite; held: Graphics; heldKey: string; over: Container; bubble: Graphics; bubbleKey: string; mark: Graphics; markKey: string;
  act: Graphics; actKey: string; pin: Graphics; label: Text; behind?: boolean; dir?: string; picKey: string; pic: Pic; obj: Obj; stamp: number; X: number; Y: number; hidden: boolean; asleep: boolean; moving: boolean;
}
interface GuestV { root: Container; spr: Sprite; obj: Obj; pic: Pic; label: Text; talk: Text; key: string; sayKey: string; stamp: number; X: number; Y: number; face: number }
interface CritV { root: Container; spr?: Sprite; g?: Graphics; stamp: number; face: number; hp?: number; flash?: number }

export class IsoView {
  app = new Application();
  cam = new Container();
  inset = { left: 0, right: 0, top: 0, bottom: 0 };
  onPick: (hit: Pick) => void = () => {};
  onUserMove: () => void = () => {};
  selected: Id = 0;
  followId: Id = 0;
  mineId: Id = 0;
  selectedGuest = 0;

  private art = new Art();
  private c!: Colony;
  private ground = new Ground();
  /** classic vector drawings laid flat on the ground (scenes without art yet) */
  private flatLow = new Container();
  private flatTop = new Container();
  private flatLit = new Container();
  private world = new Container();
  private night = new Graphics();
  private lightLayer = new Container();
  private overLayer = new Container();
  private labelLayer = new Container();
  private wxLayer = new Container();
  private selG = new Graphics();
  private ring = new Graphics();
  private mineMark = new Graphics();
  private fog = new Graphics();
  private flashG = new Graphics();
  private objs = new Map<Container, Obj>();

  private covered = new Uint8Array(0);
  private statics: { sig: number; objs: Obj[]; on: boolean }[] = [];
  private facades = new Map<number, Facade>();
  private insides = new Map<number, Inside>();
  private openAmt = new Map<number, number>();
  private bldSig = '';
  private blds = new Map<number, Bld>();
  private pawns = new Map<Id, PawnV>();
  private guests = new Map<number, GuestV>();
  private foes = new Map<number, CritV>();
  private beasts = new Map<number, CritV>();
  private herd = new Map<number, CritV>();
  private extras: Obj[] = [];
  private faded: Obj[] = [];
  private walls: Obj[] = [];
  private wallSig = -1;
  private wallStrips = new Map<Pic, Texture[]>();
  private stairTex = new Map<string, Texture>();
  /** building kinds drawn with the door on another face than the sim's (no picture fits both): for the report */
  doorMiss = new Set<string>();
  /** the static check ran this frame: per-frame keys (signs, sails, market, piles) are rebuilt only then */
  private checked = false;
  /** dev: how walls running straight down the screen are drawn: 'quarter', 'full' or 'peak' (?diag=) */
  diagMode = DIAG_MODE;
  private glowG = new Map<number, Graphics>();
  private sceneObjs: Obj[] = [];
  private sceneKey = '';
  private sceneFires: Part[] = [];
  private dyn: Sprite[] = [];
  private winG = new Map<number, Graphics>();
  private winLayer = new Container();
  private insideCount = new Map<number, number>();
  private awakeIn = new Set<number>();
  private extraKey = '';
  private signs: { g: Container; label: Text; X: number; Y: number; lift: number; field: boolean; big?: boolean }[] = [];
  private signKey = '';
  private sails: { g: Graphics; mill: boolean }[] = [];
  private sailKey = '';
  private camp = new Graphics();
  private campKey = '';
  private lists = new Graphics();
  private listsKey = '';

  private fx = new Fx();
  private fxWork = new Graphics();
  private fxSky = new Graphics();
  private fxPawns: FxPawn[] = [];
  private fxPool: FxPawn[] = [];
  private nat = new NatureView();
  private natGround = new Graphics();
  private natSky = new Graphics();
  private natGlow = new Graphics();
  private natScreen = new Graphics();
  private life = new Life();
  private lifeFloor = new Graphics();
  private lifeLit = new Graphics();
  private lifeLayer = new Container();
  private street = new Street();
  private streetGround = new Graphics();
  private streetLow = new Graphics();
  private streetTop = new Graphics();
  private streetLit = new Graphics();
  private streetScene: unknown = null;
  private busy = new Set<number>();
  private homeIn = new Set<number>();

  private fires: { X: number; Y: number; r: number; lamp: number }[] = [];
  private lights: Sprite[] = [];
  private glowTex!: Texture;
  private drops: { s: Sprite; x: number; y: number; v: number }[] = [];
  private rainTex!: Texture;
  private snowTex!: Texture;
  private wxKind = -1;
  private sky = [1, 1, 1, 0, 0];
  private flash = 0;
  private time = 0;
  private stamp = 0;
  private lastCheck = -1e9;
  private lastTick = -1;
  private season = -1;
  private selBld = 0;
  private res = 1;
  /** zoom: css pixels per art pixel, from a list of steps that are whole device pixels */
  private zooms: number[] = [];
  private zi = 0;
  private anim: { x: number; y: number; fx: number; fy: number; t: number } | null = null;
  private viewT = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private viewP = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private posTmp = { x: 0, y: 0, moving: false };
  /** time spent drawing the last frames (ms), for measuring */
  perf = { n: 0, ms: 0 };

  async init(parent: HTMLElement): Promise<void> {
    this.res = Math.min(2, window.devicePixelRatio || 1);
    await this.app.init({ resizeTo: parent, antialias: false, background: '#243b3a', resolution: this.res, autoDensity: true, roundPixels: true });
    parent.appendChild(this.app.canvas);
    this.app.canvas.style.imageRendering = 'pixelated';
    await this.art.load();
    this.ground.art = this.art;
    // whole device pixels per art pixel, plus a half step at the far end for seeing the whole town
    this.zooms = [...new Set([0.5, ...[1, 2, 3, 4, 6, 8, 10, 12].map((k) => k / this.res)])].filter((z) => z >= 0.5 && z <= 8).sort((a, b) => a - b);
    this.zi = Math.max(0, this.zooms.findIndex((z) => z >= 2));
    this.glowTex = Texture.from(glowCanvas());
    this.rainTex = Texture.from(rainCanvas());
    this.snowTex = Texture.from(glowCanvas(12, 0.9));
    this.world.sortableChildren = true;
    this.lifeLayer.sortableChildren = true;
    // classic drawings (in top-down world pixels) laid onto the diamond grid
    const flat = new Matrix(HW / TS, HH / TS, -HW / TS, HH / TS, 0, 0);
    for (const f of [this.flatLow, this.flatTop, this.flatLit]) f.setFromMatrix(flat);
    // (the classic scene drawings are laid flat UNDER the world, so they never cover a building in front of them;
    // the classic lamplit windows (Life's lit layer) are not shown: closed buildings light their own, see glows())
    this.flatLow.addChild(this.natGround, this.lifeFloor, this.streetGround, this.streetLow, this.camp, this.lists, this.lifeLayer, this.streetTop, this.fxWork, this.fxSky, this.natSky);
    // (the classic lamp and fire glows, laid flat, showed as dashes over roofs: the pixel view lights lamps and fires itself)
    this.night.blendMode = 'multiply';
    this.lightLayer.blendMode = 'add';
    this.ring.ellipse(0, 0, 9, 4.5).stroke({ width: 1, color: 0x7c8cff });
    this.ring.ellipse(0, 0, 12, 6).stroke({ width: 1, color: 0x7c8cff, alpha: 0.45 });
    this.ring.visible = false;
    this.mineMark.poly([-4, -6, 4, -6, 0, 0]).fill(0x7c8cff).stroke({ width: 1, color: 0xffffff });
    this.mineMark.visible = false;
    this.natScreen.blendMode = 'add';
    this.fog.visible = false;
    this.wxLayer.addChild(this.natScreen, this.fog, this.flashG);
    this.cam.addChild(this.ground.layer, this.selG, this.flatLow, this.world, this.flatTop, this.night, this.lightLayer, this.winLayer, this.overLayer);
    this.overLayer.addChild(this.ring, this.mineMark);
    this.app.stage.addChild(this.cam, this.wxLayer, this.labelLayer);
    this.bindInput();
    new ResizeObserver(() => { this.sizeOverlays(); if (this.c) this.clamp(); }).observe(parent);
  }

  setColony(c: Colony): void {
    this.c = c;
    for (const v of this.pawns.values()) this.dropPawn(v);
    this.pawns.clear();
    for (const g of this.guests.values()) this.dropGuest(g);
    this.guests.clear();
    for (const m of [this.foes, this.beasts, this.herd]) { for (const v of m.values()) v.root.destroy({ children: true }); m.clear(); }
    for (const st of this.statics) for (const o of st.objs) this.dropObj(o);
    this.statics = [];
    for (const f of this.facades.values()) for (const o of f.strips) this.dropObj(o);
    this.facades.clear();
    for (const id of [...this.insides.keys()]) this.dropInside(id);
    for (const o of this.extras) this.dropObj(o);
    this.extras = [];
    for (const o of this.walls) this.dropObj(o);
    this.walls = [];
    this.wallSig = -1;
    this.faded = [];
    this.extraKey = '';
    for (const s of this.signs) { s.g.destroy(); s.label.destroy(); }
    this.signs = [];
    this.signKey = '';
    for (const s of this.sails) s.g.destroy();
    this.sails = [];
    this.sailKey = '';
    this.campKey = '';
    for (const g of this.glowG.values()) g.destroy();
    this.glowG.clear();
    for (const g of this.winG.values()) g.destroy();
    this.winG.clear();
    for (const o of this.sceneObjs) this.dropObj(o);
    this.sceneObjs = [];
    this.sceneKey = '';
    this.listsKey = '';
    this.bldSig = '';
    this.openAmt.clear();
    this.ground.setColony(c);
    this.covered = new Uint8Array(c.w * c.h);
    for (let cy = 0; cy < c.h; cy += CS) for (let cx = 0; cx < c.w; cx += CS) this.statics.push({ sig: -1, objs: [], on: false });
    // night covers the whole map and the sky above its tallest things
    this.night.clear().rect(-c.h * HW - 200, -400, (c.w + c.h) * HW + 400, (c.w + c.h) * HH + 600).fill(0xffffff);
    this.nat.reset(this.natGround);
    this.life.reset();
    this.street.reset();
    this.streetGround.clear();
    this.streetScene = null;
    this.season = -1;
    this.refreshStatic(true);
    this.selectBld(this.selBld);
    this.sizeOverlays();
    this.home();
  }

  refresh(): void {
    if (this.c) this.refreshStatic(true);
  }

  // ---------- projection ----------

  /** Screen (world-pixel) x and y of a point in tile coordinates (tile corners at whole numbers). */
  private sx(X: number, Y: number): number { return (X - Y) * HW; }
  private sy(X: number, Y: number): number { return (X + Y) * HH; }

  private addObj(pic: Pic, left: number, top: number, z: number, meta: Omit<Obj, 'spr' | 'pic' | 'ox'>, ox = 0, tex?: Texture, w?: number): Obj {
    const spr = new Sprite(tex ?? pic.tex);
    spr.position.set(Math.round(left), Math.round(top));
    spr.zIndex = z;
    if (w !== undefined) spr.width = w;
    this.world.addChild(spr);
    const o: Obj = { spr, pic, ox, ...meta };
    this.objs.set(spr, o);
    return o;
  }

  private dropObj(o: Obj): void {
    this.objs.delete(o.spr);
    o.spr.destroy();
  }

  /** A picture standing with its anchor on tile centre (X, Y) (tile coords, centres at +0.5). */
  private stand(pic: Pic, X: number, Y: number, z: number, meta: Omit<Obj, 'spr' | 'pic' | 'ox'>): Obj {
    return this.addObj(pic, this.sx(X, Y) - pic.ax, this.sy(X, Y) - pic.ay, z, meta);
  }

  /**
   * A building-sized picture cut into tile-wide slices. `front` slices sort by the footprint tile at
   * their front edge (a closed building); otherwise by the tile at the back edge (an open room, whose
   * floor and far walls must go behind the people in it but in front of those behind it).
   */
  private slices(pic: Pic, b: { x: number; y: number; w: number; h: number }, front: boolean, meta: Omit<Obj, 'spr' | 'pic' | 'ox'>): Obj[] {
    const x1 = b.x + b.w;
    const y1 = b.y + b.h;
    const fx = this.sx(x1, y1);
    const fy = this.sy(x1, y1);
    const out: Obj[] = [];
    for (const s of stripsOf(pic)) {
      let d: number;
      if (front) {
        const k = Math.max(-b.w, Math.min(b.h - 1, s.k));
        d = k < 0 ? x1 + y1 + k : x1 + y1 - 1 - k;
      } else {
        const k = Math.max(-b.w, Math.min(b.h - 1, s.k));
        d = k >= b.h - b.w ? k + x1 + y1 - 2 * b.h + 1 : x1 + y1 - 2 * b.w - k;
      }
      out.push(this.addObj(pic, fx - pic.ax + s.x0, fy - pic.ay, d + 0.4, meta, s.x0, s.tex));
    }
    return out;
  }

  // ---------- what stands on the map ----------

  private refreshStatic(force: boolean): void {
    const c = this.c;
    if (!force && (c.tick === this.lastTick || this.time - this.lastCheck < 250)) return;
    this.lastTick = c.tick;
    this.lastCheck = this.time;
    this.checked = true;
    const season = Math.floor(paletteAt(c.tick).key / 2);
    const seasonChanged = season !== this.season;
    this.season = season;
    this.syncBuildings(force);
    this.syncWalls(force);
    this.ground.refresh(this.covered, season, force || seasonChanged);
    const W = c.w;
    const gates = c.walls?.shut ? 1 : 0;
    let n = 0;
    let fireDirty = force;
    for (let cy = 0; cy < c.h; cy += CS) for (let cx = 0; cx < c.w; cx += CS) {
      const st = this.statics[n++];
      let s = 2166136261 ^ gates ^ (season << 3);
      for (let y = Math.max(0, cy - 1); y < Math.min(c.h, cy + CS + 1); y++) for (let x = Math.max(0, cx - 1); x < Math.min(c.w, cx + CS + 1); x++) {
        const i = y * W + x;
        s = Math.imul(s ^ (c.st[i] | (c.feat[i] << 8) | (this.covered[i] << 13) | (Math.min(3, c.fg[i] >> 5) << 14)), 16777619);
      }
      if (!force && s === st.sig) continue;
      st.sig = s;
      fireDirty = true;
      for (const o of st.objs) this.dropObj(o);
      st.objs = [];
      this.buildChunk(cx, cy, st.objs);
    }
    if (fireDirty) {
      this.fires = [];
      for (let i = 0; i < c.st.length; i++) {
        const r = lightOf(c.st[i]);
        if (r) this.fires.push({ X: (i % W) + 0.5, Y: Math.floor(i / W) + 0.5, r, lamp: c.st[i] === B.LAMPPOST ? i : -1 });
      }
    }
  }

  private buildChunk(cx: number, cy: number, out: Obj[]): void {
    const c = this.c;
    const W = c.w;
    const art = this.art;
    for (let y = cy; y < Math.min(c.h, cy + CS); y++) for (let x = cx; x < Math.min(c.w, cx + CS); x++) {
      const i = y * W + x;
      const X = x + 0.5;
      const Y = y + 0.5;
      const z = x + y + 1;
      const meta = { tile: i };
      const f = c.feat[i];
      if (f && !this.covered[i]) {
        const n = Math.floor(hash(i, 3) * 97);
        if (f === F.TREE || f === F.PINE || f === F.BUSH || f === F.SAPLING) {
          const pic = art.feat(f, n);
          if (pic) out.push(this.stand(hash(i, 4) < 0.5 ? pic : art.mirror(pic), X, Y, z, meta));
        } else if (f === F.BOULDER || f === F.ORE) out.push(this.stand(art.paint(`small:${f === F.ORE ? 'ore' : 'boulder'}`, () => paintSmall(f === F.ORE ? 'ore' : 'boulder')), X, Y, z, meta));
        else if (f === F.STUMP || f === F.LOG) out.push(this.stand(art.paint(`small:${f === F.LOG ? 'log' : 'stump'}`, () => paintSmall(f === F.LOG ? 'log' : 'stump')), X, Y, z, meta));
        else if (f === F.RUIN) { const k = n % 3; out.push(this.stand(art.paint(`small:ruin:${k}`, () => paintSmall('ruin', k)), X, Y, z, meta)); }
      }
      if (this.covered[i]) continue;
      const s = c.st[i];
      if (!s || s === B.TILLED || s === B.PAVING || s === B.GARDEN || s === B.FLOOR_WOOD || s === B.FLOOR_STONE || s === B.FLOOR_BARE || s === B.FLOOR_FINE || s === B.SAILS || s === B.WHEEL) continue;
      if (isRing(s)) continue;
      if (isWall(s)) {
        const alongX = isWall(c.st[i - 1] ?? 0) || isWall(c.st[i + 1] ?? 0);
        const n2 = alongX ? x : y;
        const end = alongX ? !isWall(c.st[i + 1] ?? 0) : !isWall(c.st[i + W] ?? 0);
        if (n2 % 2 === 0 || end) {
          const pic = art.tile(s) ?? art.paint(`wall:${s}`, () => paintWallTile(B.LOWWALL, false, false));
          out.push(this.stand(alongX ? pic : art.mirror(pic), X, Y, z, meta));
        }
      } else if (isHeavy(s)) {
        const stone = s !== B.WALL_WOOD;
        const shut = s === B.GATE && !!c.walls?.shut;
        out.push(this.stand(art.paint(`wall:${s}:${shut ? 1 : 0}:${stone ? 1 : 0}`, () => paintWallTile(s, shut, stone)), X, Y, z, { tile: i, bld: c.sb[i] || undefined }));
      } else if (s === B.GRAVE) out.push(this.stand(art.paint('small:grave', () => paintSmall('grave')), X, Y, z, { tile: i, grave: i }));
      else if (s === B.RELIC) out.push(this.stand(art.paint('small:relic', () => paintSmall('relic')), X, Y, z, { tile: i, bld: c.sb[i] || undefined }));
      else {
        const pic = art.tile(s, i) ?? (s === B.PUMP || s === B.FOUNTAIN ? art.paint(`small:${s === B.PUMP ? 'pump' : 'fountain'}`, () => paintSmall(s === B.PUMP ? 'pump' : 'fountain')) : undefined) ?? art.furniture(s, i) ?? (s >= B.MILLSTONE && s <= B.PRESS ? art.paint(`small:tech:${s}`, () => paintSmall('tech', s)) : undefined);
        if (pic) out.push(this.stand(pic, X, Y, z + 0.05, { tile: i, bld: c.sb[i] || undefined }));
      }
    }
  }

  /** Closed buildings, building sites and their outlines; marks the tiles they cover. */
  private syncBuildings(force: boolean): void {
    const c = this.c;
    let sig = '';
    for (const b of c.blds) sig += `${b.id},${b.k},${b.x},${b.y},${b.w},${b.h},${b.built ? 1 : 0},${b.built ? 0 : Math.floor(b.prog * 6)},${b.mat},${b.s ?? ''};`;
    this.blds.clear();
    for (const b of c.blds) this.blds.set(b.id, b);
    if (!force && sig === this.bldSig) return;
    this.bldSig = sig;
    for (const f of this.facades.values()) for (const o of f.strips) this.dropObj(o);
    this.facades.clear();
    this.covered.fill(0);
    const W = c.w;
    for (const b of c.blds) {
      if (b.k === 'field' || OPEN_AIR.has(b.k) || b.w > 14 || b.h > 14) continue;
      const rows = TPL[shapeOf(b)]?.rows ?? [];
      const n = Math.floor(hash(b.id, 11) * 64);
      // (a building with its own picture, like the castle gatehouse, stands even without plain walls)
      // (a watermill is matched by its wheel instead of its door: the pictures have the wheel on the east wall)
      const face = b.k === 'watermill' ? wheelFace(b) : doorOf(c, b).face;
      const real = b.built ? this.art.building(b.k, b.w, b.h, n, face) : undefined;
      if (real && !real.doorOk) this.doorMiss.add(b.k);
      if (!real && !rows.some((r) => r.includes('#'))) continue;
      if (!b.built) {
        // a site: shown by its room-in-progress (see syncInsides), covering its tiles
        for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) this.covered[y * W + x] = 1;
        continue;
      }
      let walls = 0;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
        const i = y * W + x;
        if (c.sb[i] === b.id && (c.st[i] === B.WALL_WOOD || c.st[i] === B.WALL_STONE)) walls++;
      }
      if (walls < 4 && !real) continue;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) this.covered[y * W + x] = 1;
      let pic: Pic;
      let key: string;
      if (real) { pic = real.pic; key = pic.id; }
      else {
        const door = doorOf(c, b);
        const home = HOMES.includes(b.k);
        key = `block:${b.k}:${b.w}x${b.h}:${b.mat}:${door.face}${door.at}:${seedOf(b) % 2}`;
        pic = this.art.paint(key, () => paintBlock(b.k, b.w, b.h, b.mat === 1, door, home, seedOf(b)));
      }
      const strips = this.slices(pic, b, true, { tile: b.y * W + b.x, bld: b.id });
      const fx = this.sx(b.x + b.w, b.y + b.h);
      const fy = this.sy(b.x + b.w, b.y + b.h);
      const left = fx - pic.ax;
      const top = fy - pic.ay;
      this.facades.set(b.id, { b, key, pic, strips, top, cx: this.sx(b.x + b.w / 2, b.y + b.h / 2), rect: [left, top, left + pic.w, top + pic.h] });
    }
  }

  /**
   * The town wall, the palisade and the castle's curtain wall, from the wall kit: runs of one-tile slices
   * along either diagonal (the other diagonal is the mirror), piers, posts or towers at corners, T-joins and
   * ends, gate and rubble pieces centred on the sim's gate and breach tiles, and a round tower wherever a
   * 3x3 ring of tower tiles stands.
   */
  private syncWalls(force: boolean): void {
    const c = this.c;
    const W = c.w;
    const shut = c.walls?.shut ? 1 : 0;
    let sig = 2166136261 ^ shut;
    for (let i = 0; i < c.st.length; i++) if (isRing(c.st[i]) || (c.st[i] === B.DOOR && this.ringDoor(i))) sig = Math.imul(sig ^ (i * 131 + c.st[i] + (this.covered[i] << 7)), 16777619);
    if (!force && sig === this.wallSig) return;
    this.wallSig = sig;
    for (const o of this.walls) this.dropObj(o);
    this.walls = [];
    const art = this.art;
    const st = (x: number, y: number): number => (x < 0 || y < 0 || x >= W || y >= c.h ? 0 : c.st[y * W + x]);
    const ring = (x: number, y: number): boolean => { const v = st(x, y); return (isRing(v) || (v === B.DOOR && this.ringDoor(y * W + x))) && !this.covered[y * W + x]; };
    const used = new Uint8Array(W * c.h);
    /** wall tiles at the ends of a gate: always a pier, drawn over the gate's overhang */
    const pierAt = new Set<number>();
    const family = (i: number): 'palisade' | 'town' | 'curtain' => {
      const v = c.st[i];
      const b = this.blds.get(c.sb[i]);
      if (v === B.PALISADE) return 'palisade';
      if (b && (b.k === 'curtain' || b.k === 'keep' || b.k === 'gatehouse')) return 'curtain';
      if (b?.k === 'palisade') return 'palisade';
      if ((v === B.GATE || v === B.RUBBLE) && b && !b.mat) return 'palisade';
      return 'town';
    };
    // a k-tile band centred on (mx, my) (tile coords) along x ('B') or y ('A'), its slices sorted by their own tiles
    const band = (pic: Pic, k: number, diag: 'A' | 'B', mx: number, my: number, meta: { tile: number; bld?: number }, ox = 0, oy = 0): void => {
      let strips = this.wallStrips.get(pic);
      if (!strips) {
        strips = [];
        for (let j = 0; j < k; j++) {
          const x0 = Math.max(0, Math.round(pic.ax - k * 6 + j * HW));
          const x1 = Math.min(pic.w, Math.round(pic.ax - k * 6 + (j + 1) * HW));
          const f = pic.tex.frame;
          strips.push(new Texture({ source: pic.tex.source, frame: new Rectangle(f.x + x0, f.y, Math.max(1, x1 - x0), pic.h) }));
        }
        this.wallStrips.set(pic, strips);
      }
      const ax = (mx - my) * HW + ox;
      const ay = (mx + my + 2) * HH + oy;
      for (let j = 0; j < k; j++) {
        const off = j - (k - 1) / 2;
        const tx = diag === 'B' ? mx + off : mx;
        const ty = diag === 'A' ? my - off : my;
        const x0 = Math.max(0, Math.round(pic.ax - k * 6 + j * HW));
        this.walls.push(this.addObj(pic, ax - pic.ax + x0, ay - pic.ay, Math.round(tx) + Math.round(ty) + 0.9, meta, x0, strips[j]));
      }
    };
    const piece = (fam: string, kind: string, diag: string, n: number): Pic | undefined => art.key('wall', diag ? `${fam}:${kind}:${diag}` : `${fam}:${kind}`, n);
    // round towers on 3x3 rings of tower tiles
    for (let y = 0; y < c.h - 2; y++) for (let x = 0; x < W - 2; x++) {
      if (st(x, y) !== B.CTOWER || used[y * W + x] || this.covered[y * W + x]) continue;
      let ringOk = true;
      for (let dy = 0; dy < 3 && ringOk; dy++) for (let dx = 0; dx < 3; dx++) if ((dx !== 1 || dy !== 1) && st(x + dx, y + dy) !== B.CTOWER && !(st(x + dx, y + dy) === B.DOOR)) { ringOk = false; break; }
      if (!ringOk) continue;
      const pic = art.building('roundtower', 3, 3, Math.floor(hash(x * 7 + y, 13) * 8), 'E');
      if (!pic) continue;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) used[(y + dy) * W + x + dx] = 1;
      this.walls.push(...this.slices(pic.pic, { x, y, w: 3, h: 3 }, true, { tile: y * W + x, bld: c.sb[y * W + x] || undefined }));
    }
    // gates and breaches: a run of gate (or rubble) tiles gets one piece centred on it; the wall it overlaps is left out
    for (let y = 0; y < c.h; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = c.st[i];
      const gate = v === B.GATE || (v === B.DOOR && this.ringDoor(i));
      if ((!gate && v !== B.RUBBLE) || used[i] || this.covered[i]) continue;
      const same = (xx: number, yy: number): boolean => { const q = st(xx, yy); return gate ? q === B.GATE || (q === B.DOOR && this.ringDoor(yy * W + xx)) : q === B.RUBBLE; };
      let alongX = same(x + 1, y) || ((ring(x - 1, y) || ring(x + 1, y)) && !same(x, y + 1));
      let n = 1;
      if (alongX) while (same(x + n, y)) n++;
      else while (same(x, y + n)) n++;
      if (n === 1 && !same(x + 1, y) && !same(x, y + 1)) alongX = ring(x - 1, y) || ring(x + 1, y);
      const fam = family(i) === 'curtain' ? 'town' : family(i);
      const b = this.blds.get(c.sb[i]);
      const kind = !gate ? (fam === 'town' ? 'rubble' : 'broken') : b?.s === 'tgate~p' && fam === 'town' ? 'postern' : shut ? 'gate-shut' : 'gate-open';
      const k = fam === 'town' ? (kind === 'postern' ? 2 : kind === 'gate-open' ? 5 : 4) : kind === 'broken' ? 5 : kind === 'gate-open' ? 4 : 3;
      const diag = alongX ? 'B' : 'A';
      const pic = piece(fam, kind, diag, 0);
      if (!pic) continue;
      const mx = alongX ? x + (n - 1) / 2 : x;
      const my = alongX ? y : y + (n - 1) / 2;
      if (gate) {
        // a gate piece wider than the sim's gate is centred on it; the wall tile at each end of the run gets its
        // pier or post drawn over the overhang (a 4-tile stone gate hides half a tile under each, a 5-tile open
        // one fills the PgggP plan exactly)
        for (let j = 0; j < n; j++) used[alongX ? i + j : i + j * W] = 1;
        for (const [ex, ey] of alongX ? [[x - 1, y], [x + n, y]] : [[x, y - 1], [x, y + n]]) if (ring(ex, ey) && st(ex, ey) !== B.GATE) pierAt.add(ey * W + ex);
      } else {
        // rubble: the piece covers k tiles centred on the breach, so the plain wall does not draw over it
        for (let j = 0; j < k; j++) {
          const off = j - (k - 1) / 2;
          const tx = Math.round(alongX ? mx + off : mx);
          const ty = Math.round(alongX ? my : my + off);
          if (tx >= 0 && ty >= 0 && tx < W && ty < c.h) used[ty * W + tx] = 1;
        }
        for (let j = 0; j < n; j++) used[alongX ? i + j : i + j * W] = 1;
      }
      band(pic, k, diag, mx, my, { tile: i, bld: c.sb[i] || undefined });
    }
    // everything else: a straight slice where the wall runs on, a pier, post or tower where it turns, joins or ends
    for (let y = 0; y < c.h; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = c.st[i];
      if (!isRing(v) || used[i] || this.covered[i]) continue;
      const fam = family(i);
      const nn = ring(x, y - 1), ss = ring(x, y + 1), ww = ring(x - 1, y), ee = ring(x + 1, y);
      const meta = { tile: i, bld: c.sb[i] || undefined };
      const straight = v !== B.CTOWER && !pierAt.has(i) && ((nn && ss && !ww && !ee) || (ww && ee && !nn && !ss));
      if (straight) {
        const diag = ww ? 'B' : 'A';
        const alt = (ww ? x : y) % 2 ? 'straight' : 'straight2';
        const pic = (fam === 'town' && hash(i, 21) < 0.08 ? piece(fam, 'ivy', diag, 0) : undefined) ?? piece(fam, alt, diag, 0) ?? piece(fam, 'straight', diag, 0);
        if (pic) { band(pic, 1, diag, x, y, meta); continue; }
      }
      // a run on the sim's diagonal (a staircase of tiles)
      const dn = ring(x - 1, y - 1) || ring(x + 1, y + 1);
      const da = ring(x + 1, y - 1) || ring(x - 1, y + 1);
      if (v !== B.CTOWER && !pierAt.has(i) && !nn && !ss && !ww && !ee && (dn || da)) {
        const a = piece(fam, 'straight', 'A', 0);
        const bb = piece(fam, 'straight', 'B', 0);
        if (a && bb) {
          if ((da && !dn) || this.diagMode === 'peak') {
            // across the screen: each tile a little peak, half of each diagonal
            band(a, 1, 'A', x, y, meta, -HW / 2, HH / 2);
            band(bb, 1, 'B', x, y, meta, HW / 2, HH / 2);
          } else this.stairs(a, bb, x, y, meta, this.diagMode);
          continue;
        }
      }
      const pier = piece(fam, fam === 'palisade' ? 'post' : fam === 'town' ? 'pier' : 'tower', '', Math.floor(hash(i, 22) * 16));
      if (pier) this.walls.push(this.stand(pier, x + 0.5, y + 0.5, x + y + 1, meta));
    }
  }

  /**
   * A wall tile on a run going straight down the screen (the sim's down-right diagonal): a staircase of
   * slices on alternating diagonals from the tile above's join to the next one's, at a normal wall's height.
   * 'quarter': four half-tile slices (a fine zigzag 6 px wide); 'full': two whole-tile slices (12 px wide).
   */
  private stairs(a: Pic, b: Pic, x: number, y: number, meta: { tile: number; bld?: number }, mode: string): void {
    const cx = (x - y) * HW;
    const cy = (x + y + 1) * HH;
    const z = x + y + 0.9;
    const half = mode !== 'full';
    const steps = half ? 4 : 2;
    const w = half ? HW / 2 : HW;
    const dy = half ? HH / 2 : HH;
    // start where the run comes in from the tile above (12 px up the screen), zig right then back left
    let px = cx;
    let py = cy - HH;
    for (let s = 0; s < steps; s++) {
      const right = s % 2 === 0;
      const pic = right ? b : a;
      // the slice of the piece whose foot runs from (px, py) one way or the other
      const fx0 = right ? pic.ax - (half ? w : HW / 2) : pic.ax;
      const ax = right ? px + (half ? w : HW / 2) : px - (half ? w : HW / 2);
      const ay = py + HH / 2;
      const key = `${pic.id}:${half ? 'h' : 'f'}:${right ? 'r' : 'l'}`;
      let tex = this.stairTex.get(key);
      const x0 = Math.max(0, Math.round(right ? (half ? pic.ax - w : pic.ax - HW / 2) : (half ? pic.ax : pic.ax - HW / 2)));
      if (!tex) {
        const f = pic.tex.frame;
        tex = new Texture({ source: pic.tex.source, frame: new Rectangle(f.x + x0, f.y, Math.min(w, pic.w - x0), pic.h) });
        this.stairTex.set(key, tex);
      }
      void fx0;
      this.walls.push(this.addObj(pic, Math.round(ax - pic.ax + x0), Math.round(ay - pic.ay), z + s * 0.01, meta, x0, tex));
      px += right ? w : -w;
      py += dy;
    }
  }

  /** A door in a wall ring (the castle palisade's gate, a curtain tower's door) rather than in a building. */
  private ringDoor(i: number): boolean {
    const b = this.blds.get(this.c.sb[i]);
    return !!b && (b.k === 'palisade' || b.k === 'curtain');
  }

  private dropInside(id: number): void {
    const s = this.insides.get(id);
    if (!s) return;
    for (const o of s.objs) this.dropObj(o);
    s.pic.tex.destroy(true);
    this.insides.delete(id);
  }

  /** Rooms with the roof off (and building sites): floor and walls from the sim's tiles, furniture from the art. */
  private syncInsides(): void {
    const c = this.c;
    const W = c.w;
    const keep = new Set<number>();
    for (const b of c.blds) {
      const site = !b.built && this.covered[b.y * W + b.x] === 1 && !this.facades.has(b.id);
      const open = this.openAmt.get(b.id) ?? 0;
      if (!site && (open <= 0 || !this.facades.has(b.id))) continue;
      keep.add(b.id);
      let key = site ? `s${Math.floor(b.prog * 12)}` : 'o';
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) key += String.fromCharCode(48 + (c.st[y * W + x] & 127));
      const have = this.insides.get(b.id);
      if (!have || have.key !== key) {
        this.dropInside(b.id);
        const pic = paintInside(c, b, site);
        const objs = this.slices(pic, b, false, { tile: b.y * W + b.x, bld: b.id, inner: true });
        for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
          const i = y * W + x;
          if (c.sb[i] !== b.id) continue;
          const s = c.st[i];
          const fp = this.art.furniture(s, i) ?? (s >= B.MILLSTONE && s <= B.PRESS && s !== B.SAILS && s !== B.WHEEL ? this.art.paint(`small:tech:${s}`, () => paintSmall('tech', s)) : s === B.RELIC ? this.art.paint('small:relic', () => paintSmall('relic')) : undefined);
          if (fp) objs.push(this.stand(fp, x + 0.5, y + 0.5, x + y + 1.1, { tile: i, bld: b.id, inner: true }));
        }
        this.insides.set(b.id, { key, pic, objs });
      }
      const ins = this.insides.get(b.id)!;
      const a = site ? 1 : open;
      for (const o of ins.objs) o.spr.alpha = a;
    }
    for (const id of [...this.insides.keys()]) if (!keep.has(id)) this.dropInside(id);
  }

  // ---------- per frame ----------

  render(c: Colony, tf: number, dt: number): void {
    const t0 = performance.now();
    if (c !== this.c) this.setColony(c);
    this.time += dt;
    this.checked = false;
    this.refreshStatic(false);
    this.stepCamera(dt);
    this.viewBounds();
    this.syncPawns(tf, dt);
    this.syncOpen(dt);
    this.syncGuests(tf);
    this.syncCritters(tf, 'foes', this.foes);
    this.syncCritters(tf, 'beasts', this.beasts);
    this.syncCritters(tf, 'herd', this.herd);
    this.syncExtras(c);
    this.syncSigns(c);
    this.syncSails(c, dt);
    this.syncCamp(c, tf);
    this.cull();
    // the classic helpers, drawn in top-down world pixels and laid flat
    const list = this.fxPawns;
    const vb = this.viewT;
    const z = this.cam.scale.x;
    this.fx.draw(this.fxWork, this.fxSky, c, list, this.time, tf, vb, z, this.busy, this.homeIn);
    this.lighting(tf, dt);
    this.glows();
    this.life.draw(this.lifeFloor, this.lifeLit, c, list, this.busy, this.homeIn, this.time, tf, vb, z, this.sky[3], this.lifeLayer);
    this.street.draw(this.streetGround, this.streetLow, this.streetTop, this.streetLit, c, list, tf, this.time, vb, z, this.sky[3]);
    if (this.street.scene !== this.streetScene) {
      this.streetScene = this.street.scene;
      this.life.reaped = this.street.scene ? this.street.scene.reaped.map((f) => f.b) : [];
    }
    this.weather(dt, tf);
    const [shx, shy] = this.nat.draw(this.natGround, this.natSky, this.natGlow, this.natScreen, c, tf, this.time, dt, vb, z, this.app.screen.width, this.app.screen.height, this.sky[3]);
    if (shx !== this.app.stage.x || shy !== this.app.stage.y) this.app.stage.position.set(shx, shy);
    this.world.sortChildren();
    this.placeLabels();
    this.perf.n++;
    this.perf.ms += performance.now() - t0;
  }

  /** What part of the map is on screen, in world pixels and in tiles. */
  private viewBounds(): void {
    const s = this.cam.scale.x;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const p = this.viewP;
    p.x0 = -this.cam.x / s;
    p.y0 = -this.cam.y / s;
    p.x1 = p.x0 + sw / s;
    p.y1 = p.y0 + sh / s;
    // tiles: the four screen corners taken back onto the ground
    const tx = (x: number, y: number): number => (x / HW + y / HH) / 2;
    const ty = (x: number, y: number): number => (y / HH - x / HW) / 2;
    const t = this.viewT;
    t.x0 = Math.min(tx(p.x0, p.y0), tx(p.x0, p.y1)) - 2;
    t.x1 = Math.max(tx(p.x1, p.y0), tx(p.x1, p.y1)) + 2;
    t.y0 = Math.min(ty(p.x1, p.y0), ty(p.x1, p.y1)) - 2;
    t.y1 = Math.max(ty(p.x0, p.y1), ty(p.x0, p.y0)) + 6;
  }

  private cull(): void {
    const p = this.viewP;
    const m = 60;
    this.ground.cull(p.x0 - m, p.y0 - m, p.x1 + m, p.y1 + m);
    const c = this.c;
    let n = 0;
    for (let cy = 0; cy < c.h; cy += CS) for (let cx = 0; cx < c.w; cx += CS) {
      const st = this.statics[n++];
      // a patch's diamond, with room above for tall things
      const left = (cx - cy - CS) * HW;
      const right = (cx - cy + CS) * HW;
      const top = (cx + cy) * HH - 80;
      const bot = (cx + cy + 2 * CS) * HH + 10;
      const on = right > p.x0 - m && left < p.x1 + m && bot > p.y0 && top < p.y1 + m;
      if (on !== st.on) { st.on = on; for (const o of st.objs) o.spr.visible = on; }
    }
    for (const o of this.walls) {
      const sp = o.spr;
      sp.visible = sp.x + o.pic.w > p.x0 - m && sp.x < p.x1 + m && sp.y + o.pic.h > p.y0 - m && sp.y < p.y1 + m;
    }
    for (const f of this.facades.values()) {
      const on = f.rect[2] > p.x0 && f.rect[0] < p.x1 && f.rect[3] > p.y0 && f.rect[1] < p.y1;
      for (const o of f.strips) o.spr.visible = on && o.spr.alpha > 0.01;
    }
  }

  /** Lift the roof of the clicked building, the followed or selected colonist's, and your own colonist's. */
  private syncOpen(dt: number): void {
    const c = this.c;
    const want = new Set<number>();
    if (this.selBld && this.facades.has(this.selBld)) want.add(this.selBld);
    for (const id of [this.followId, this.selected, this.mineId]) {
      const v = id ? this.pawns.get(id) : undefined;
      if (!v) continue;
      const i = Math.floor(v.Y) * c.w + Math.floor(v.X);
      const b = c.sb[i];
      if (b && this.facades.has(b)) want.add(b);
    }
    const rects: { id: number; a: number; d: number; r: [number, number, number, number] }[] = [];
    for (const [id, f] of this.facades) {
      const a = this.openAmt.get(id) ?? 0;
      const t = want.has(id) ? 1 : 0;
      const na = a === t ? a : Math.max(0, Math.min(1, a + (t > a ? 1 : -1) * dt * 0.004));
      if (na !== a) this.openAmt.set(id, na);
      if (na > 0) rects.push({ id, a: na, d: f.b.x + f.b.w / 2 + f.b.y + f.b.h / 2, r: [this.sx(f.b.x, f.b.y + f.b.h), this.sy(f.b.x, f.b.y) - 30, this.sx(f.b.x + f.b.w, f.b.y), this.sy(f.b.x + f.b.w, f.b.y + f.b.h)] });
    }
    for (const [id, f] of this.facades) {
      const open = this.openAmt.get(id) ?? 0;
      // a building standing in front of an open one goes thin, so it never hides the room being looked at
      let ghost = 0;
      const d = f.b.x + f.b.w / 2 + f.b.y + f.b.h / 2;
      const [l, t, r, bt] = f.rect;
      const w = r - l;
      for (const o of rects) if (o.id !== id && d > o.d && l + w * 0.2 < o.r[2] && r - w * 0.2 > o.r[0] && t < o.r[3] && bt > o.r[1]) ghost = Math.max(ghost, o.a);
      const alpha = (1 - open) * (1 - 0.65 * ghost);
      for (const o of f.strips) { o.spr.alpha = alpha; o.ghost = ghost > 0; }
    }
    // trees, walls and props standing in front of an open room go thin too
    for (const o of this.faded) if (!o.spr.destroyed) { o.spr.alpha = 1; o.ghost = false; }
    this.faded.length = 0;
    if (rects.length) for (const st of this.statics) {
      if (!st.on) continue;
      for (const o of st.objs) {
        const sp = o.spr;
        let a = 0;
        for (const r of rects) if (sp.zIndex > r.d + 1 && sp.x < r.r[2] && sp.x + o.pic.w > r.r[0] && sp.y < r.r[3] && sp.y + o.pic.h > r.r[1] + 30) a = Math.max(a, r.a);
        if (a > 0) { sp.alpha = 1 - 0.65 * a; o.ghost = true; this.faded.push(o); }
      }
    }
    this.syncInsides();
  }

  /** Is the foot of someone at (X, Y) hidden by a closed building in front of them? */
  private behindBuilding(X: number, Y: number): boolean {
    const fx = this.sx(X, Y);
    const fy = this.sy(X, Y) - 3;
    const d = X + Y;
    for (const f of this.facades.values()) {
      const [l, t, r, bt] = f.rect;
      if (fx < l || fx >= r || fy < t || fy >= bt) continue;
      for (const o of f.strips) {
        const sp = o.spr;
        if (sp.alpha < 0.5 || sp.zIndex <= d || fx < sp.x || fx >= sp.x + sp.width) continue;
        if (opaque(o.pic, o.ox + fx - sp.x, fy - sp.y)) return true;
      }
    }
    // the town wall, the castle's curtain and its towers
    for (const o of this.walls) {
      const sp = o.spr;
      if (!sp.visible || sp.zIndex <= d || fx < sp.x || fx >= sp.x + sp.width || fy < sp.y || fy >= sp.y + sp.height) continue;
      if (opaque(o.pic, o.ox + fx - sp.x, fy - sp.y)) return true;
    }
    return false;
  }

  /**
   * Who is inside the closed buildings: a small row of pips at the door by day, and at dusk and night the
   * windows of a room with someone awake in it glow warm (plan D6).
   */
  private glows(): void {
    const c = this.c;
    const inside = this.insideCount;
    inside.clear();
    const awake = this.awakeIn;
    awake.clear();
    for (const [id, v] of this.pawns) {
      if (!v.hidden || v.X === 0) continue;
      const b = c.sb[Math.floor(v.Y) * c.w + Math.floor(v.X)];
      if (!b) continue;
      inside.set(b, (inside.get(b) ?? 0) + 1);
      if (!v.asleep) awake.add(b);
      void id;
    }
    const dark = this.sky[3];
    const z = this.cam.scale.x;
    for (const [id, f] of this.facades) {
      let g = this.glowG.get(id);
      const n = inside.get(id) ?? 0;
      // (not on a building gone thin in front of an open room)
      const lit = dark > 0.12 && awake.has(id) && (this.openAmt.get(id) ?? 0) < 0.5 && !(f.strips[0]?.ghost);
      const pips = n > 0 && z >= 1.5 && (this.openAmt.get(id) ?? 0) < 0.5;
      let wg = this.winG.get(id);
      if (!lit && !pips) { if (g) g.visible = false; if (wg) wg.visible = false; continue; }
      if (!g) {
        g = new Graphics();
        this.world.addChild(g);
        this.glowG.set(id, g);
      }
      if (!wg) {
        // (lit windows sit over the night's shade, so they glow; they are not depth-sorted)
        wg = new Graphics();
        this.winLayer.addChild(wg);
        this.winG.set(id, wg);
      }
      const key = `${lit ? Math.round(dark * 10) : 0}|${pips ? Math.min(6, n) : 0}|${f.strips[0]?.ghost ? 1 : 0}`;
      if ((g as unknown as { k?: string }).k !== key) {
        (g as unknown as { k?: string }).k = key;
        g.clear();
        wg.clear();
        const b = f.b;
        if (lit) {
          // a warm wash over the two front faces, brightest low down where the windows are
          const a = Math.min(0.55, dark * 0.6);
          const L = [this.sx(b.x, b.y + b.h), this.sy(b.x, b.y + b.h)];
          const F = [this.sx(b.x + b.w, b.y + b.h), this.sy(b.x + b.w, b.y + b.h)];
          const R = [this.sx(b.x + b.w, b.y), this.sy(b.x + b.w, b.y)];
          for (const [p, q] of [[L, F], [F, R]]) {
            for (let k = 1; k < 3; k++) {
              const u = k / 3;
              const x = p[0] + (q[0] - p[0]) * u;
              const y = p[1] + (q[1] - p[1]) * u - 20;
              wg.rect(Math.round(x) - 1, Math.round(y) - 2, 3, 4).fill({ color: 0xffc46a, alpha: a + 0.25 });
              wg.circle(x, y, 5).fill({ color: 0xffa040, alpha: a * 0.25 });
            }
          }
        }
        if (pips) {
          // one pip for each person inside (up to six), by the door
          const door = doorOf(c, b);
          const dx = door.face === 'E' ? b.x + b.w : b.x + door.at + 0.5;
          const dy = door.face === 'E' ? b.y + door.at + 0.5 : b.y + b.h;
          const x0 = Math.round(this.sx(dx, dy)) - Math.min(6, n) * 2;
          const y0 = Math.round(this.sy(dx, dy)) - 30;
          for (let k = 0; k < Math.min(6, n); k++) g.rect(x0 + k * 4, y0, 3, 3).fill(0x302436).rect(x0 + k * 4 + 1, y0 + 1, 1, 1).fill(0xffe48a);
        }
      }
      g.visible = pips;
      wg.visible = lit;
      g.zIndex = f.b.x + f.b.w + f.b.y + f.b.h - 0.05;
    }
    for (const [id, g] of this.glowG) if (!this.facades.has(id)) { g.destroy(); this.glowG.delete(id); }
    for (const [id, g] of this.winG) if (!this.facades.has(id)) { g.destroy(); this.winG.delete(id); }
  }

  /** Where a colonist is at fractional tick tf (tile coords, centres at +0.5), and how far along their walk. */
  private place(p: Pawn, tf: number): { X: number; Y: number; moving: boolean; f: number; dx: number; dy: number } {
    const a = p.act;
    const W = this.c.w;
    if (a.path && a.path.length > 1 && tf < a.ta && a.ta > a.t0) {
      const f = Math.max(0, (tf - a.t0) / (a.ta - a.t0)) * (a.path.length - 1);
      const i = Math.min(a.path.length - 2, Math.floor(f));
      const u = f - i;
      const x0 = a.path[i] % W, y0 = (a.path[i] - x0) / W, x1 = a.path[i + 1] % W, y1 = (a.path[i + 1] - x1) / W;
      return { X: x0 + (x1 - x0) * u + 0.5, Y: y0 + (y1 - y0) * u + 0.5, moving: true, f, dx: x1 - x0 - (y1 - y0), dy: x1 - x0 + (y1 - y0) };
    }
    return { X: a.tx + 0.5, Y: a.ty + 0.5, moving: false, f: 0, dx: 0, dy: 0 };
  }

  /** Which animated figure (B10) stands for a colonist, or '' (babies are carried; no art: the old sprite). */
  private figureOf(c: Colony, p: Pawn): string {
    const st = stage(c, p);
    if (st === STAGE.BABY) return '';
    const sx = p.sex ? 'man' : 'woman';
    let f: string;
    if (st === STAGE.CHILD) f = p.sex ? 'child-boy' : 'child-girl';
    else if (st === STAGE.TEEN) f = p.sex ? 'teen-boy' : 'teen-girl';
    else if (c.gov?.ruler === p.id) f = `ruler-${sx}`;
    else if (p.prof) f = FIG_OF[p.prof] ?? p.prof;
    else if (st === STAGE.ELDER) f = `elder-${sx}`;
    else f = `unskilled-${sx}`;
    // other peoples: their own version of the figure, else their people's unskilled body (never the human one)
    const set = RACE_SET[p.race];
    if (set) {
      if (this.art.has('person', `${set}/${f}/face/south`)) return `${set}/${f}`;
      if (this.art.has('person', `${set}/unskilled-${sx}/face/south`)) return `${set}/unskilled-${sx}`;
    }
    return this.art.has('person', `${f}/face/south`) ? f : '';
  }

  /**
   * A people's unskilled body standing in for a figure that people has no version of (a smith, a priest, a
   * teen girl, an elder, a ruler): at work it stands with the work's tool in hand (the held icon) rather than
   * playing the hauling loop, which would read as the wrong job.
   */
  private standIn(c: Colony, p: Pawn, fig: string): boolean {
    if (!fig.includes('/unskilled-')) return false;
    const st = stage(c, p);
    return !!p.prof || st !== STAGE.ADULT || c.gov?.ruler === p.id;
  }

  /** The frame of a figure for this moment: walk, work loop, sit, sleep or standing. */
  private figurePic(fig: string, p: Pawn, moving: boolean, along: number, dir: string | undefined, tf: number, asleep: boolean): { pic: Pic; lying: boolean } | null {
    const art = this.art;
    const a = p.act;
    const at = (pose: string, n: number): Pic | undefined => art.key('person', `${fig}/${pose}/${n}`);
    const d = dir ?? 'south';
    if (moving) {
      // 8 frames over two tiles walked; the other two diagonals are the mirror
      const n = Math.floor(along * 4) % 8;
      const se = d === 'south-east' || d === 'south-west';
      const pic = at(se ? 'walk-se' : 'walk-ne', n);
      if (pic) return { pic: d === 'south-west' || d === 'north-west' ? art.mirror(pic) : pic, lying: false };
    }
    const settled = tf >= a.ta;
    // once through and hold the last frame (sitting down, lying down)
    const once = (pose: string): Pic | undefined => at(pose, Math.max(0, Math.min(7, Math.floor((tf - a.ta) * 48))));
    if (asleep) { const pic = once('sleep'); if (pic) return { pic, lying: true }; }
    else if (settled) {
      // (a people's figure is '<people>/<figure>': the work loops are looked up by the figure's own name; the shared
      // bodies of other peoples have one loop, which stands in for the other trade's: hammering for the carpenter,
      // kneading for the cook)
      const base = fig.slice(fig.lastIndexOf('/') + 1);
      let verb = WORK_VERB[`${base}:${p.prof}`] ?? WORK_VERB[base];
      if (verb && base !== fig && !at(verb, 0)) verb = WORK_VERB[base];
      const loop = (pose: string): Pic | undefined => at(pose, Math.floor(tf * 48 + p.id) % 8);
      let pic: Pic | undefined;
      const trade = !!PROFS[p.prof] && !/^(ruler|teen|unskilled|child|elder)/.test(base);
      if (a.k === 'work' && verb && !this.standIn(this.c, p, fig) && (trade ? a.w === PROFS[p.prof].work : true)) pic = loop(verb);
      else if (a.k === 'play' && base.startsWith('child')) pic = loop('work-playing');
      else if ((a.k === 'music' || a.k === 'perform') && base === 'bard') pic = loop('work-playing');
      else if ((a.k === 'relax' || a.k === 'idle' || a.k === 'rest') && base.startsWith('elder')) pic = loop('work-resting');
      else if (SITTING.has(a.k)) pic = once('sit');
      if (pic) return { pic, lying: false };
    }
    const pic = art.key('person', `${fig}/face/${d}`) ?? art.key('person', `${fig}/face/south`);
    return pic ? { pic, lying: false } : null;
  }

  /**
   * A player's colonist, grown: their people's body painted in the colours they chose (bodies.ts). Animated bodies
   * walk SE/NE (mirrored for SW/NW) by the distance walked, sit down where the act is a sitting one, and loop their
   * idle otherwise when settled; static ones hop to walk and turn by the mirror. At work they idle (the trade's tool
   * is held up in their hand, as for anyone without a figure): the body stays the one the player painted, and the
   * tool says what they are doing. Asleep, the standing picture is laid down.
   */
  private bodyPic(c: Colony, p: Pawn, moving: boolean, along: number, dir: string | undefined, tf: number): { pic: Pic; hop: number; flip: boolean } | null {
    const years = yearsAt(p.born, c.tick);
    if (!grown(p.race, years)) return null;
    const art = this.art;
    const body = bodyOf<Pic>((k, key, n) => art.key(k, key, n), (k, key) => art.count(k, key), p.race, p.sex, p.look.kb ?? 0);
    if (!body) return null;
    const d = dir ?? 'south';
    let src: Pic | undefined;
    let hop = 0;
    const flip = westward(d);
    if (body.animated) {
      if (moving) src = body.walk(d === 'south-east' || d === 'south-west', Math.floor(along * 4) % 8);
      else if (tf >= p.act.ta) {
        // sitting where the act is a sitting one (once through, the last frame held), else the idle loop (front view)
        if (p.act.k === 'sleep') return this.bodyFace(body.face('south'), p, years, false);
        if (SITTING.has(p.act.k)) src = body.sit(Math.max(0, Math.min(7, Math.floor((tf - p.act.ta) * 48))));
        if (src) return this.bodyFace(src, p, years, false);
        src = body.idle(Math.floor(tf * 48 + p.id) % 8);
        if (src) return this.bodyFace(src, p, years, false);
      }
      // (the mirror stands for the west-facing walks; standing, the body has all eight facings)
      if (!src) return this.bodyFace(body.face(d), p, years, false);
    } else {
      src = body.face('south');
      hop = moving && Math.floor(along * 2) % 2 === 1 ? 1 : 0;
    }
    const out = this.bodyFace(src, p, years, flip);
    if (out) out.hop = hop;
    return out;
  }

  private bodyFace(src: Pic | undefined, p: Pawn, years: number, flip: boolean): { pic: Pic; hop: number; flip: boolean } | null {
    if (!src) return null;
    const paint = paintOf(p.race, p.look, years);
    const key = `kb:${src.id}:${paintSig(paint)}`;
    const pic = this.art.paint(key, () => picFromCanvas(repaint(src.tex.source.resource as CanvasImageSource, src.fx, src.fy, src.w, src.h, paint), src.ax, src.ay, key));
    return { pic: flip ? this.art.mirror(pic) : pic, hop: 0, flip };
  }

  /** The picture for a colonist: their trade's, or their age's, or a plain one; babies are carried. */
  private folkPic(c: Colony, p: Pawn): { pic: Pic; key: string } | null {
    const st = stage(c, p);
    if (st === STAGE.BABY) return null;
    const sx = p.sex ? 'm' : 'f';
    const keys: string[] = [];
    if (st <= STAGE.TEEN) keys.push(`child/${sx}`);
    else {
      if (c.gov?.ruler === p.id) keys.push(`ruler/${sx}`);
      if (p.prof) keys.push(`${p.prof}/${sx}`, p.prof);
      if (st === STAGE.ELDER) keys.push(`elder/${sx}`);
      keys.push(`adult/${sx}`);
    }
    const n = Math.floor(hash(p.id, 3) * 64);
    for (const k of keys) {
      const pic = this.art.key('folk', k, n);
      if (pic) return { pic, key: `${k}:${n}` };
    }
    return { pic: this.art.paint(`fig:${p.prof}`, () => paintFigure('#6b7fa8', p.id)), key: 'fig' };
  }

  private makePawn(p: Pawn): PawnV {
    const root = new Container();
    const spr = new Sprite();
    const held = new Graphics();
    held.visible = false;
    root.addChild(spr, held);
    this.world.addChild(root);
    const over = new Container();
    const bubble = new Graphics();
    const mark = new Graphics();
    const act = new Graphics();
    const pin = new Graphics().circle(0, 0, 3).fill(0x120c08).circle(0, 0, 2).fill(0xf4efe4);
    bubble.visible = mark.visible = act.visible = pin.visible = false;
    over.addChild(pin, act, mark, bubble);
    this.overLayer.addChild(over);
    const label = new Text({ text: p.first, resolution: 2, style: { fontFamily: FONT, fontSize: 11, fontWeight: '600', fill: 0xeef1f7, stroke: { color: 0x0a0d14, width: 3, join: 'round' } } });
    label.anchor.set(0.5, 0);
    this.labelLayer.addChild(label);
    const pic = this.art.paint('fig:x', () => paintFigure('#6b7fa8', 0));
    const obj: Obj = { spr, pic, ox: 0, tile: 0, pawn: p.id };
    this.objs.set(root, obj);
    const v: PawnV = { root, spr, held, heldKey: '', over, bubble, bubbleKey: '', mark, markKey: '', act, actKey: '', pin, label, picKey: '', pic, obj, stamp: 0, X: 0, Y: 0, hidden: false, asleep: false, moving: false };
    this.pawns.set(p.id, v);
    return v;
  }

  private dropPawn(v: PawnV): void {
    this.objs.delete(v.root);
    v.root.destroy({ children: true });
    v.over.destroy({ children: true });
    v.label.destroy();
  }

  private syncPawns(tf: number, dt: number): void {
    const c = this.c;
    const stamp = ++this.stamp;
    const z = this.cam.scale.x;
    const overScale = Math.max(0.45, Math.min(1.4, 1.3 / z));
    const showNames = z >= 2;
    const list = this.fxPawns;
    list.length = 0;
    this.busy.clear();
    this.homeIn.clear();
    let sel: PawnV | undefined;
    let mine: PawnV | undefined;
    const W = c.w;
    for (const p of c.pawns) {
      const v = this.pawns.get(p.id) ?? this.makePawn(p);
      v.stamp = stamp;
      const at = this.place(p, tf);
      // the street scenes move a few people off where the colony has them (a warden on the wall, a procession)
      const pos = this.posTmp;
      pos.x = at.X * TS;
      pos.y = at.Y * TS;
      pos.moving = at.moving;
      if (p.act.k !== 'sleep') this.street.shift(c, p, tf, this.time, pos);
      const moving = pos.moving;
      const asleep = !moving && p.act.k === 'sleep';
      // people sharing a tile stand a little apart
      const X = pos.x / TS + (asleep ? 0 : (((p.id * 37) % 7) - 3) * 0.06);
      const Y = pos.y / TS + (asleep ? 0 : (((p.id * 53) % 7) - 3) * 0.06);
      v.X = X;
      v.Y = Y;
      v.moving = moving;
      v.asleep = asleep;
      const tile = Math.floor(Y) * W + Math.floor(X);
      v.obj.tile = tile;
      const inB = this.covered[tile] ? c.sb[tile] : 0;
      v.hidden = !!inB && this.facades.has(inB) && (this.openAmt.get(inB) ?? 0) < 0.5;
      // (one record per person, reused frame to frame)
      const fp0 = this.fxPool[list.length] ?? (this.fxPool[list.length] = { id: 0, x: 0, y: 0, size: 1, moving: false, k: '', ta: 0, tx: 0, ty: 0, why: '' });
      fp0.id = p.id; fp0.x = X * TS; fp0.y = Y * TS; fp0.moving = moving; fp0.k = p.act.k; fp0.w = p.act.w; fp0.ta = p.act.ta; fp0.tx = p.act.tx; fp0.ty = p.act.ty;
      fp0.d = p.act.d; fp0.b = p.act.b; fp0.kid = p.act.k === 'play' && stage(c, p) === STAGE.CHILD; fp0.why = p.act.why;
      list.push(fp0);
      if (!moving && p.act.k === 'work' && p.act.b && tf >= p.act.ta) this.busy.add(p.act.b);
      if (c.sb[tile] && !asleep) this.homeIn.add(c.sb[tile]);
      // the picture (fixed per trade), facing the way they walk
      if (v.picKey === '' || c.tick % 20 === p.id % 20) {
        const fp = this.folkPic(c, p);
        if (!fp && !(asleep || p.id === this.selected)) { v.hidden = true; v.picKey = ''; v.root.visible = false; v.label.visible = false; v.over.visible = false; if (p.id === this.selected) sel = v; if (p.id === this.mineId) mine = v; continue; }
        // a baby asleep (or the one you picked) shows as a small swaddled bundle; awake, they are carried
        if (!fp) { v.picKey = 'bundle'; v.pic = this.art.paint('part:bundle', () => paintPart('bundle', 0)); }
        else if (fp.key !== v.picKey) { v.picKey = fp.key; v.pic = fp.pic; }
      }
      // the animated figure (B10) for their trade or age, when there is one: walk frames by the distance walked,
      // facing the way they go; the work loop at their own work; sitting and sleeping where drawn; else standing
      // facing the way they last walked. Frames come from state and tick only.
      const fig = this.figureOf(c, p);
      let pic: Pic;
      let hop = 0;
      let laid = asleep && v.picKey !== 'bundle';
      let face = at.dx < 0 ? -1 : at.dx > 0 ? 1 : ((p.id >> 1) & 1 ? 1 : -1);
      // (facing comes from the pawn's own state, so every browser shows the same: the step being walked, else the last step of the walk)
      v.dir = moving && (at.dx || at.dy) ? screenDir(at.dx, at.dy) : standDir(p, c.w);
      // a player's colonist: their own painted body instead of the trade's figure
      const bpic = p.owner ? this.bodyPic(c, p, moving, at.f, v.dir, tf) : null;
      const fpic = !bpic && fig ? this.figurePic(fig, p, moving, at.f, v.dir, tf, asleep) : null;
      if (bpic) {
        pic = bpic.pic;
        hop = bpic.hop;
        face = bpic.flip ? -1 : 1;
      } else if (fpic) {
        pic = fpic.pic;
        laid = asleep && !fpic.lying;
        face = 1;
      } else {
        pic = face < 0 ? this.art.mirror(v.pic) : v.pic;
        // a two-frame hop while walking, in step with the walk itself
        hop = moving && Math.floor(at.f * 2) % 2 === 1 ? 1 : 0;
      }
      v.obj.pic = pic;
      if (v.spr.texture !== pic.tex) v.spr.texture = pic.tex;
      const dance = !fpic && !moving && ((p.act.k === 'attend' && c.gath?.k === 'festival') || (p.act.k === 'play' && stage(c, p) === STAGE.CHILD)) && tf >= p.act.ta && Math.floor(tf * 3 + p.id) % 2 === 0 ? 1 : 0;
      v.spr.position.set(-pic.ax, -pic.ay - hop - dance);
      v.spr.rotation = 0;
      if (laid) { v.spr.rotation = -Math.PI / 2; v.spr.position.set(-pic.ay + 2, pic.ax - 6); }
      const px = Math.round(this.sx(X, Y));
      const py = Math.round(this.sy(X, Y));
      v.root.position.set(px, py);
      // (asleep in a bed: over the bed, not under it)
      v.root.zIndex = X + Y + (asleep && (c.st[tile] === B.BED || c.st[tile] === B.COT || c.st[tile] === B.STRAW) ? 0.2 : 0.02);
      v.root.visible = !v.hidden;
      // someone standing behind a closed building: their picture goes behind it, and so do their name and icons
      v.behind = !v.hidden && this.behindBuilding(X, Y);
      v.over.visible = !v.hidden && !v.behind;
      // in hand: the tool for the work, a weapon in a fight, a guard's spear
      const hk = v.hidden || asleep || stage(c, p) <= 1 || p.brk?.k === 'seized' ? '' : p.act.k === 'trek' ? trekHeld(c, p) : fig && !bpic && !this.standIn(c, p, fig) && p.act.k !== 'fight' && p.act.k !== 'lamps' && p.act.k !== 'duel' ? '' : heldFor(p, this.blds);
      if (hk !== v.heldKey) { v.heldKey = hk; drawHeld(v.held, hk); }
      v.held.visible = !!hk;
      if (hk) {
        v.held.scale.set(0.5);
        v.held.position.set(5 * face, -9 - hop);
        const working = !moving && p.act.k === 'work' && c.tick >= p.act.ta;
        v.held.rotation = working && SWINGING.has(hk) ? -0.2 + Math.sin(this.time * 0.012 + p.id) * 0.7 : p.act.k === 'fight' && !moving ? Math.sin(this.time * 0.02 + p.id) * 0.6 : 0.18;
      }
      // over their head: marks, words, what they are doing
      const markKey = asleep ? 'z' : p.brk ? 'break' : p.insp && p.insp[1] > c.tick ? 'star' : '';
      if (markKey !== v.markKey) { v.markKey = markKey; v.mark.visible = !!markKey; if (markKey) drawMark(v.mark, markKey); }
      v.mark.position.set(markKey === 'z' ? 6 : 0, markKey === 'z' ? -3 + Math.sin(this.time * 0.003 + p.id) * 1.6 : -5);
      const say = p.say;
      const age = say ? tf - say[2] : 99;
      const filed = p.act.why === 'procession' && !(c.gath?.k === 'wedding' && (p.id === c.gath.a || p.id === c.gath.o));
      const talking = !!say && age > -1.5 && age < TICKS_PER_HOUR && p.act.why !== 'procession';
      if (talking && say) {
        const bk = say[0] + say[3];
        if (bk !== v.bubbleKey) { v.bubbleKey = bk; drawBubble(v.bubble, say[0], !!say[3]); }
        v.bubble.alpha = age > TICKS_PER_HOUR - 2 ? Math.max(0, (TICKS_PER_HOUR - age) / 2) : 1;
        v.bubble.position.set(0, markKey && markKey !== 'z' ? -12 : 0);
      }
      v.bubble.visible = talking;
      const ak = asleep || p.brk?.k === 'seized' || p.act.why === 'procession' ? '' : activityKey(p.act.k, p.act.w);
      if (ak !== v.actKey) { v.actKey = ak; drawActivity(v.act, ak); }
      v.act.visible = !!ak && z >= 1.5;
      if (v.act.visible) {
        v.act.alpha = moving ? 0.55 : 1;
        v.act.position.set(11, talking ? 5 : 2);
        v.act.scale.set(1.3);
        v.act.rotation = moving ? 0 : SWINGS.has(ak) ? Math.sin(this.time * 0.012 + p.id) * 0.45 : 0;
      }
      v.over.position.set(px, py - (asleep ? 8 : 24));
      v.over.scale.set(overScale);
      v.pin.visible = z < 1 && !talking;
      if (v.pin.visible) v.pin.tint = p.id === this.mineId ? 0xa5b0ff : p.id === this.selected ? 0xffffff : p.owner ? 0xffd36a : p.brk ? 0xf87171 : 0xb9c0cc;
      const isSel = p.id === this.selected;
      if (isSel) sel = v;
      if (p.id === this.mineId) mine = v;
      v.label.visible = !v.hidden && (!v.behind || isSel || p.id === this.followId || p.id === this.mineId) && ((showNames && !filed) || isSel || p.id === this.followId || p.id === this.mineId || (!!p.owner && z >= 1.5));
      const name = p.owner ? `◆ ${p.first}` : p.first;
      const wantText = isSel || p.id === this.followId ? `${name} · ${actText(c, p).toLowerCase()}` : name;
      if (v.label.text !== wantText) v.label.text = wantText;
      const ink = p.id === this.mineId ? 0xc3caff : p.owner ? 0xffd36a : 0xeef1f7;
      const lab = v.label as unknown as { ink?: number };
      if (lab.ink !== ink) { lab.ink = ink; v.label.style.fill = ink; }
    }
    for (const [id, v] of this.pawns) if (v.stamp !== stamp) { this.dropPawn(v); this.pawns.delete(id); }
    this.mineMark.visible = !!mine && !mine.hidden;
    if (mine) {
      this.mineMark.position.set(this.sx(mine.X, mine.Y), this.sy(mine.X, mine.Y) - 28 - Math.abs(Math.sin(this.time * 0.004)) * 2 - (mine.bubble.visible ? 18 * overScale : 0));
      this.mineMark.scale.set(Math.max(0.8, overScale));
    }
    this.ring.visible = !!sel && !sel.hidden;
    if (sel) this.ring.position.set(Math.round(this.sx(sel.X, sel.Y)), Math.round(this.sy(sel.X, sel.Y)));
    void dt;
  }

  private dropGuest(g: GuestV): void {
    this.objs.delete(g.root);
    g.root.destroy({ children: true });
    g.label.destroy();
    g.talk.destroy();
  }

  /** Visitors: drawn as the folk their kind is nearest, named in their own colour, with a few words now and then. */
  private syncGuests(tf: number): void {
    const list = (this.c as { vis?: { l: Visitor[] } }).vis?.l;
    if (!list?.length && !this.guests.size) return;
    const c = this.c;
    const W = c.w;
    const stamp = this.stamp;
    const z = this.cam.scale.x;
    let sel: GuestV | undefined;
    for (const v of list ?? []) {
      let g = this.guests.get(v.id);
      if (!g) {
        const root = new Container();
        const spr = new Sprite();
        root.addChild(spr);
        this.world.addChild(root);
        const style = { fontFamily: FONT, fontSize: 12, fontWeight: '700' as const, fill: 0x8fe3cf, stroke: { color: 0x0a0d14, width: 3, join: 'round' as const } };
        const label = new Text({ text: '', resolution: 2, style });
        label.anchor.set(0.5, 0);
        const talk = new Text({ text: '', resolution: 2, style: { ...style, fontSize: 11, fill: 0xfff4d6, fontStyle: 'italic' as const } });
        talk.anchor.set(0.5, 1);
        this.labelLayer.addChild(label, talk);
        const n = Math.floor(hash(v.id, 7) * 64);
        const fk = GUEST_FOLK[v.k] ?? (v.sex ? 'adult/m' : 'adult/f');
        const pic = v.k === 'cart' ? this.art.key('prop', 'cart') : fk.startsWith('herd:') ? this.art.key('folk', fk) : this.art.key('folk', fk, n) ?? this.art.key('folk', v.sex ? 'adult/m' : 'adult/f', n);
        const p2 = pic ?? this.art.paint('fig:guest', () => paintFigure('#4f9a86', 1));
        const obj: Obj = { spr, pic: p2, ox: 0, tile: 0, guest: v.id };
        this.objs.set(root, obj);
        g = { root, spr, obj, pic: p2, label, talk, key: v.k, sayKey: '', stamp, X: 0, Y: 0, face: 1 };
        const info = VIS_INFO[v.k] ?? NB_INFO[v.k];
        g.label.text = v.k === 'mule' || v.k === 'cart' ? '' : v.k === 'guard' ? 'King\'s guard' : NB_INFO[v.k] ? (v.k === 'trader' || v.k === 'carter' ? `✦ ${v.first} · ${NB_INFO[v.k].name.toLowerCase()}` : `✦ ${v.first} · ${v.k} of ${v.f}`) : `✦ ${v.first} · ${(info?.name ?? v.k).toLowerCase().replace('travelling ', '').replace('wandering ', '')}`;
        this.guests.set(v.id, g);
      }
      g.stamp = stamp;
      let X: number;
      let Y: number;
      let moving = false;
      let f = 0;
      const p = v.path;
      const lag = v.g !== v.id && NB_INFO[v.k] && p && p.length > 1 && v.ta > v.t0 ? ((v.id - v.g) * (v.k === 'cart' ? 2.6 : 1.5) * (v.ta - v.t0)) / (p.length - 1) : 0;
      if (p && p.length > 1 && tf < v.ta + lag && v.ta > v.t0) {
        f = Math.max(0, Math.min(1, (tf - lag - v.t0) / (v.ta - v.t0))) * (p.length - 1);
        const i = Math.min(p.length - 2, Math.floor(f));
        const u = f - i;
        const x0 = p[i] % W, y0 = (p[i] - x0) / W, x1 = p[i + 1] % W, y1 = (p[i + 1] - x1) / W;
        X = x0 + (x1 - x0) * u + 0.5;
        Y = y0 + (y1 - y0) * u + 0.5;
        const d = x1 - x0 - (y1 - y0);
        if (d) g.face = d > 0 ? 1 : -1;
        moving = true;
      } else { X = v.x + 0.5; Y = v.y + 0.5; }
      X += ((v.id * 37) % 7 - 3) * 0.05;
      Y += ((v.id * 53) % 5 - 2) * 0.05;
      g.X = X;
      g.Y = Y;
      const pic = g.face < 0 ? this.art.mirror(g.pic) : g.pic;
      g.obj.pic = pic;
      g.obj.tile = Math.floor(Y) * W + Math.floor(X);
      if (g.spr.texture !== pic.tex) g.spr.texture = pic.tex;
      const hop = moving && Math.floor(f * 2) % 2 === 1 ? 1 : 0;
      g.spr.position.set(-pic.ax, -pic.ay - hop);
      g.root.position.set(Math.round(this.sx(X, Y)), Math.round(this.sy(X, Y)));
      g.root.zIndex = X + Y + 0.02;
      if (v.id === this.selectedGuest) sel = g;
      g.label.visible = !!g.label.text && v.g === v.id && (z >= 1.5 || v.id === this.selectedGuest);
      const say = v.say && tf - v.say[1] < TICKS_PER_HOUR * 1.5 && tf >= v.say[1] - 1 ? v.say[0] : '';
      if (say !== g.sayKey) { g.sayKey = say; g.talk.text = VIS_SAY[say] ?? ''; }
      g.talk.visible = !!say && z >= 1;
    }
    for (const [id, g] of this.guests) if (g.stamp !== stamp) { this.dropGuest(g); this.guests.delete(id); }
    if (sel) {
      this.ring.visible = true;
      this.ring.position.set(Math.round(this.sx(sel.X, sel.Y)), Math.round(this.sy(sel.X, sel.Y)));
    }
  }

  /** Foes, wild beasts and the colony's own animals: art where there is some, the classic drawing otherwise. */
  private syncCritters(tf: number, field: 'foes' | 'beasts' | 'herd', views: Map<number, CritV>): void {
    const list = (this.c as unknown as Record<string, { id: number; k: string; x: number; y: number; px: number; py: number; hp?: number }[] | undefined>)[field];
    if (!list?.length && !views.size) return;
    const stamp = this.stamp;
    const u = Math.max(0, Math.min(1, tf - Math.floor(tf)));
    for (const b of list ?? []) {
      let v = views.get(b.id);
      if (!v) {
        const root = new Container();
        v = { root, stamp, face: 1 };
        const pic = this.art.key('folk', `${field === 'foes' ? 'foe' : 'herd'}:${b.k}`);
        if (pic) { v.spr = new Sprite(pic.tex); root.addChild(v.spr); }
        else {
          // no art yet: the classic drawing, stood upright
          v.g = new Graphics();
          if (field === 'foes') drawFoe(v.g, b.k);
          else drawBeast(v.g, b.k);
          v.g.scale.set(0.8);
          root.addChild(v.g);
        }
        this.world.addChild(root);
        views.set(b.id, v);
      }
      v.stamp = stamp;
      if (b.x !== b.px) v.face = b.x - b.y > b.px - b.py ? 1 : -1;
      if (v.hp !== undefined && b.hp !== undefined && b.hp < v.hp) v.flash = 1;
      v.hp = b.hp;
      v.flash = Math.max(0, (v.flash ?? 0) - 0.06);
      const X = b.px + (b.x - b.px) * u + 0.5;
      const Y = b.py + (b.y - b.py) * u + 0.5;
      const hop = b.x !== b.px || b.y !== b.py ? (u > 0.5 ? 1 : 0) : 0;
      if (v.spr) {
        const pic0 = this.art.key('folk', `${field === 'foes' ? 'foe' : 'herd'}:${b.k}`)!;
        const pic = v.face < 0 ? this.art.mirror(pic0) : pic0;
        if (v.spr.texture !== pic.tex) v.spr.texture = pic.tex;
        v.spr.position.set(-pic.ax, -pic.ay - hop);
        v.spr.tint = v.flash > 0 ? 0xff7a7a : 0xffffff;
      } else if (v.g) {
        v.g.scale.set(0.8 * v.face, 0.8);
        v.g.position.set(0, -6 - hop);
        v.g.tint = v.flash > 0 ? 0xff7a7a : 0xffffff;
      }
      v.root.position.set(Math.round(this.sx(X, Y)), Math.round(this.sy(X, Y)));
      v.root.zIndex = X + Y + 0.01;
    }
    for (const [id, v] of views) if (v.stamp !== stamp) { v.root.destroy({ children: true }); views.delete(id); }
  }

  /** The market's stalls and carts, and the stores piled by the storehouse: props from the art. */
  private syncExtras(c: Colony): void {
    if (!this.checked) return;
    const m = c.mkt;
    const open = !!m && marketOpen(c);
    let key = open ? m!.st.filter((s) => s.o).map((s) => `${s.k}${s.x},${s.y}`).join('|') + m!.carts.join(',') : m && m.n > 0 ? 'closed' : '';
    const s = c.stock;
    const n = (v: number, per: number, max: number): number => Math.max(0, Math.min(max, Math.ceil(v / per)));
    const piles: [string, number][] = [['wood', n(s.wood, 30, 3)], ['stone', n(s.stone, 15, 3)], ['sacks', n(s.grain + s.veg + s.mushrooms, 90, 3)], ['ale', n(s.ale, 12, 3)]];
    const store = c.blds.find((b) => b.k === 'store' && b.built) ?? c.blds.find((b) => b.k === 'hall' && b.built);
    key += `#${store?.id ?? 0}|${piles.map((p) => p[1]).join(',')}|${c.blds.length}`;
    if (key === this.extraKey) return;
    this.extraKey = key;
    for (const o of this.extras) this.dropObj(o);
    this.extras = [];
    const put = (pic: Pic | undefined, x: number, y: number, bias = 0.05): void => { if (pic) this.extras.push(this.stand(pic, x + 0.5, y + 0.5, x + y + 1 + bias, { tile: y * c.w + x })); };
    if (open) {
      for (const st of m!.st) if (st.o) put(this.art.key('prop', 'stall'), st.x + st.dx, st.y + st.dy);
      const cs = cartSlots(c);
      m!.carts.forEach((_, i) => { const at = cs[i]; if (at) put(this.art.key('prop', 'cart'), at.x, at.y); });
    } else if (m && m.n > 0) {
      // between market days the square stands empty (no trestle art yet)
    }
    if (store) {
      const spots: [number, number][] = [];
      const free = (x: number, y: number): boolean => x > 0 && y > 0 && x < c.w - 1 && y < c.h - 1 && !c.st[y * c.w + x] && !c.sb[y * c.w + x] && !c.feat[y * c.w + x] && c.ter[y * c.w + x] !== 5 && c.ter[y * c.w + x] !== 6;
      for (let y = store.y; y < store.y + store.h; y++) if (free(store.x + store.w, y)) spots.push([store.x + store.w, y]);
      for (let x = store.x; x < store.x + store.w; x++) if (free(x, store.y + store.h)) spots.push([x, store.y + store.h]);
      let k = 0;
      for (const [what, cnt] of piles) for (let j = 0; j < cnt; j++) {
        const sp = spots[k++];
        if (!sp) break;
        const pic = what === 'wood' ? this.art.furniture(B.CRATE) && this.art.key('furniture', 'f48') : what === 'stone' ? this.art.paint('small:boulder', () => paintSmall('boulder')) : what === 'sacks' ? this.art.key('prop', 'hay') && this.art.key('furniture', 'f39') : this.art.key('prop', 'barrel');
        put(pic, sp[0], sp[1]);
      }
    }
  }

  /** A board with the building's picture over each building that has a purpose, and its name. */
  private syncSigns(c: Colony): void {
    if (!this.checked) return;
    let key = '';
    const unsigned = (b: Bld): boolean => HOMES.includes(b.k) || b.k === 'well' || b.k === 'graveyard' || b.k === 'palisade' || b.k === 'curtain' || b.k === 'twall' || b.k === 'wtower' || b.s === 'tgate~p';
    for (const b of c.blds) if (!unsigned(b)) key += `${b.id}${b.built ? 'b' : 'p'}${b.mat}${b.crop ?? ''}${this.facades.get(b.id)?.top ?? ''},`;
    const sg = c.siege && c.siege.phase < 2 ? c.siege : undefined;
    if (sg) key += `camp${sg.band}`;
    const mkt = marketOpen(c);
    if (mkt) key += 'mkt';
    const tn = c.nb?.tn && c.nb.tn.x >= 0 ? c.nb.tn : undefined;
    if (tn) key += `tn${tn.day}${tn.st}`;
    if (key === this.signKey) return;
    this.signKey = key;
    for (const s of this.signs) { s.g.destroy(); s.label.destroy(); }
    this.signs = [];
    const big = (text: string, X: number, Y: number, fill: number): void => {
      const label = new Text({ text, resolution: 2, style: { fontFamily: FONT, fontSize: 13, fontWeight: '700', fill, stroke: { color: 0x0a0d14, width: 3, join: 'round' } } });
      label.anchor.set(0.5, 1);
      this.labelLayer.addChild(label);
      this.signs.push({ g: new Container(), label, X, Y, lift: 30, field: false, big: true });
    };
    if (sg) big(`${sg.name}'s camp`, sg.x + 0.5, sg.y + 0.5, 0xffb4a0);
    if (tn) big(tn.st === 2 ? 'The lists' : 'Tournament', tn.x + 0.5, tn.y + 0.5, 0xffe08a);
    if (mkt) big('Market day', c.cx + 0.5, c.cy + 0.5, 0xffe08a);
    for (const b of c.blds) {
      if (unsigned(b)) continue;
      const field = b.k === 'field';
      const name = field ? (b.built && b.crop ? CROPS[b.crop]?.name ?? 'Field' : 'New field') : (b.name ?? TPL[b.k]?.name ?? b.k) + (b.built ? (b.br ? ' (breached)' : '') : ' (being built)');
      const f = this.facades.get(b.id);
      const X = b.x + b.w / 2;
      const Y = b.y + b.h / 2;
      // over the roof of a closed building, at the middle of anything else
      const lift = f ? this.sy(X, Y) - f.top + 6 : field ? 0 : 20;
      const g = new Container();
      if (!field) {
        const board = new Graphics();
        g.addChild(board);
        board.moveTo(-4, -7).lineTo(-4, -3).moveTo(4, -7).lineTo(4, -3).stroke({ width: 1, color: 0x2a1d12 });
        board.rect(-9, -3, 18, 13).fill(0x8a6440).stroke({ width: 1, color: 0x2a1d12 });
        const icon = new Graphics();
        drawActivity(icon, BLD_ICON[b.k] ?? '');
        icon.position.set(0, 3.5);
        icon.scale.set(0.85);
        g.addChild(icon);
        g.position.set(Math.round(this.sx(X, Y)), Math.round(this.sy(X, Y) - lift - 10));
        g.alpha = b.built ? 1 : 0.55;
        this.overLayer.addChild(g);
      }
      const label = new Text({ text: name, resolution: 2, style: { fontFamily: FONT, fontSize: field ? 10 : 11, fontWeight: field ? '500' : '700', fill: field ? 0xdfe8c8 : 0xf6e7c4, stroke: { color: 0x0a0d14, width: 3, join: 'round' }, fontStyle: b.built ? 'normal' : 'italic' } });
      label.anchor.set(0.5, 0);
      this.labelLayer.addChild(label);
      this.signs.push({ g, label, X, Y, lift: field ? 0 : lift - 4, field });
    }
  }

  /** Windmill sails and water wheels, turning over their buildings. */
  private syncSails(c: Colony, dt: number): void {
    let key = this.sailKey;
    if (this.checked) { key = ''; for (const b of c.blds) if ((b.k === 'windmill' || b.k === 'watermill') && b.built) key += `${b.id}${this.facades.get(b.id)?.top ?? ''},`; }
    if (key !== this.sailKey) {
      this.sailKey = key;
      for (const s of this.sails) s.g.destroy();
      this.sails = [];
      for (const b of c.blds) {
        if ((b.k !== 'windmill' && b.k !== 'watermill') || !b.built) continue;
        // (a picture of the mill has its own wheel or sails)
        const fc = this.facades.get(b.id);
        if (fc && !fc.key.startsWith('block:')) continue;
        const mill = b.k === 'watermill';
        const cell = cells(shapeOf(b)).find((q) => q.ch === (mill ? 'U' : 'G'));
        if (!cell) continue;
        const g = new Graphics();
        if (mill) drawWheel(g); else drawSails(g);
        const X = b.x + cell.dx + 0.5;
        const Y = b.y + cell.dy + 0.5;
        const f = this.facades.get(b.id);
        g.position.set(Math.round(this.sx(X, Y)), Math.round(mill ? this.sy(X, Y) - 6 : f ? f.top + 14 : this.sy(X, Y) - 40));
        g.scale.set(mill ? 0.7 : 0.9, mill ? 0.7 : 0.9);
        g.zIndex = mill ? X + Y + 0.3 : b.x + b.w + b.y + b.h + 1;
        g.rotation = (b.id % 7) * 0.4;
        this.world.addChild(g);
        this.sails.push({ g, mill });
      }
    }
    const wind = c.weather === 3 ? 3 : c.weather === 2 || c.weather === 1 ? 1.5 : c.weather === 5 ? 0.4 : 1;
    for (const s of this.sails) s.g.rotation += dt * (s.mill ? 0.0012 : 0.0006 * wind);
  }

  /**
   * A besieging host's camp, the tournament lists, fires and carts: the ground (trodden earth, sand, the tilt's
   * cloth) stays a flat drawing under the world; what stands up (tents, pavilions, banners, posts, ladders, the
   * ram, cook fires, the riders of a course, flames over burning tiles, carts on the roads) stands in the
   * depth-sorted layer as pixel placeholders.
   */
  private syncCamp(c: Colony, tf: number): void {
    const sg = c.siege && c.siege.phase < 2 ? c.siege : undefined;
    const ck = sg ? `${sg.band}|${sg.x},${sg.y}|${sg.ladders}|${sg.ram}|${sg.phase}` : '';
    const tn = c.nb?.tn;
    const on = tn && tn.x >= 0 ? tn : undefined;
    const lk = on ? `${on.day}|${on.x},${on.y},${on.h}|${on.kn.length}` : '';
    if (ck !== this.campKey) { this.campKey = ck; if (sg) drawCamp(this.camp, sg); else this.camp.clear(); }
    if (lk !== this.listsKey) { this.listsKey = lk; if (on) drawLists(this.lists, on); else this.lists.clear(); }
    if (ck + '#' + lk !== this.sceneKey) {
      this.sceneKey = ck + '#' + lk;
      for (const o of this.sceneObjs) this.dropObj(o);
      this.sceneObjs = [];
      const parts: Part[] = [...(sg ? campParts(sg) : []), ...(on ? listParts(on) : [])];
      for (const q of parts) {
        if (q.k === 'fire') continue; // (the fires flicker: drawn each frame below)
        const pic = this.art.paint(`part:${q.k}:${q.hue}`, () => paintPart(q.k, q.hue));
        this.sceneObjs.push(this.stand(pic, q.X, q.Y, q.X + q.Y + 0.05, { tile: Math.floor(q.Y) * c.w + Math.floor(q.X) }));
      }
      this.sceneFires = parts.filter((q) => q.k === 'fire');
    }
    // things that move: flames, riders, carts (a pool of plain sprites, reused frame to frame)
    let n = 0;
    const put = (pic: Pic, X: number, Y: number, z: number, rot = 0): void => {
      let sp = this.dyn[n];
      if (!sp) { sp = new Sprite(); this.world.addChild(sp); this.dyn[n] = sp; }
      n++;
      sp.texture = pic.tex;
      sp.visible = true;
      sp.rotation = rot;
      sp.position.set(Math.round(this.sx(X, Y) - pic.ax), Math.round(this.sy(X, Y) - pic.ay));
      sp.zIndex = z;
    };
    const flick = Math.floor(tf * 24);
    const t = this.viewT;
    for (const q of this.sceneFires) put(this.art.paint(`part:fire:0:${(flick + q.n) % 4}`, () => paintPart('fire', 0, (flick + q.n) % 4)), q.X, q.Y, q.X + q.Y + 0.05);
    const nat = c.nat;
    if (nat?.fire.length && (!nat.wf || tf >= nat.wf.t0)) {
      for (let j = 0; j < nat.fire.length && n < 160; j += 2) {
        const i = nat.fire[j];
        const X = (i % c.w) + 0.5;
        const Y = Math.floor(i / c.w) + 0.5;
        if (X < t.x0 || X > t.x1 || Y < t.y0 || Y > t.y1) continue;
        put(this.art.paint(`part:fire:0:${(flick + i) % 4}`, () => paintPart('fire', 0, (flick + i) % 4)), X, Y, X + Y + 0.05);
      }
    }
    if (on) {
      for (const r of joustRiders(on, tf)) {
        const knight = this.art.key('folk', 'knight', r.hue) ?? this.art.paint('fig:knight', () => paintFigure('#8a929d', 1));
        if (r.down) { put(knight, r.X, r.Y, r.X + r.Y + 0.1, -Math.PI / 2); continue; }
        const horse = this.art.key('folk', 'herd:horse');
        const right = (on.h ? r.dir : -r.dir) > 0;
        if (horse) put(right ? horse : this.art.mirror(horse), r.X, r.Y, r.X + r.Y + 0.1);
        const kp = right ? knight : this.art.mirror(knight);
        put(kp, r.X, r.Y - 0.01, r.X + r.Y + 0.11);
        const sp = this.dyn[n - 1];
        sp.y -= 10;
      }
    }
    // carts on the roads (Life moves them; drawn here as the cart picture, facing the way they go)
    const cart = this.art.key('prop', 'cart');
    if (cart) for (const ch of this.lifeLayer.children) {
      if (!ch.visible || n > 220) continue;
      const X = ch.x / TS;
      const Y = ch.y / TS;
      const dx = Math.cos(ch.rotation) - Math.sin(ch.rotation);
      put(dx >= 0 ? cart : this.art.mirror(cart), X, Y, X + Y + 0.06);
    }
    this.lifeLayer.visible = false;
    for (let k = n; k < this.dyn.length; k++) this.dyn[k].visible = false;
  }

  private placeLabels(): void {
    const s = this.cam.scale.x;
    const cx = this.cam.x;
    const cy = this.cam.y;
    for (const sg of this.signs) {
      sg.label.visible = !!sg.big || s >= (sg.field ? 2 : 1.5);
      if (sg.label.visible) sg.label.position.set(Math.round(cx + this.sx(sg.X, sg.Y) * s), Math.round(cy + (this.sy(sg.X, sg.Y) - sg.lift) * s + 1));
      sg.g.visible = s >= 1;
    }
    for (const v of this.pawns.values()) if (v.label.visible) v.label.position.set(Math.round(cx + this.sx(v.X, v.Y) * s), Math.round(cy + (this.sy(v.X, v.Y) + 2) * s + 1));
    for (const g of this.guests.values()) {
      if (g.label.visible) g.label.position.set(Math.round(cx + this.sx(g.X, g.Y) * s), Math.round(cy + (this.sy(g.X, g.Y) + 2) * s + 1));
      if (g.talk.visible) g.talk.position.set(Math.round(cx + this.sx(g.X, g.Y) * s), Math.round(cy + (this.sy(g.X, g.Y) - 26) * s));
    }
  }

  // ---------- light and weather ----------

  private lighting(tf: number, dt: number): void {
    const c = this.c;
    const hour = (((tf % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY) / TICKS_PER_HOUR;
    let k = 0;
    while (k < SKY.length - 2 && SKY[k + 1][0] <= hour) k++;
    const a = SKY[k];
    const b = SKY[k + 1];
    const u = Math.max(0, Math.min(1, (hour - a[0]) / (b[0] - a[0])));
    const wx = WX[c.weather] ?? WX[0];
    const ease = Math.min(1, dt * 0.004);
    const sky = this.sky;
    for (let i = 0; i < 3; i++) sky[i] += ((a[i + 1] + (b[i + 1] - a[i + 1]) * u) * wx[i] - sky[i]) * ease;
    sky[3] += (Math.min(1, a[4] + (b[4] - a[4]) * u + wx[3]) - sky[3]) * ease;
    sky[4] += (wx[4] - sky[4]) * ease;
    this.night.tint = (Math.round(sky[0] * 255) << 16) | (Math.round(sky[1] * 255) << 8) | Math.round(sky[2] * 255);
    const dark = sky[3];
    let n = 0;
    if (dark > 0.04) {
      const t = this.viewT;
      for (let i = 0; i < this.fires.length; i++) {
        const f = this.fires[i];
        if (f.X < t.x0 || f.X > t.x1 || f.Y < t.y0 || f.Y > t.y1) continue;
        // a street lamp gives no light until the lamplighter has been
        if (f.lamp >= 0 && !this.street.lampLit(c, tf, f.lamp)) continue;
        this.light(n++, f.X, f.Y, f.r, dark * 0.5 * (0.9 + 0.1 * Math.sin(this.time * 0.009 + i * 1.7)), f.lamp >= 0 ? 18 : 6);
      }
      // rooms with someone awake inside glow from within
      for (const id of this.homeIn) {
        const bl = this.blds.get(id);
        if (!bl || !bl.built || OPEN_AIR.has(bl.k)) continue;
        this.light(n++, bl.x + bl.w / 2, bl.y + bl.h / 2, Math.max(bl.w, bl.h) * 0.75, dark * 0.3, 16);
      }
    }
    for (let i = n; i < this.lights.length; i++) this.lights[i].visible = false;
  }

  private light(i: number, X: number, Y: number, tiles: number, alpha: number, lift: number): void {
    let s = this.lights[i];
    if (!s) {
      s = new Sprite(this.glowTex);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.tint = 0xffb35c;
      this.lightLayer.addChild(s);
      this.lights[i] = s;
    }
    s.visible = true;
    s.position.set(this.sx(X, Y), this.sy(X, Y) - lift);
    s.scale.set((tiles * HW * 2.4) / 128, (tiles * HW * 1.6) / 128);
    s.alpha = alpha;
  }

  /** Rain, snow, fog and lightning over the map in screen space (laid out from hashes, not chance). */
  private weather(dt: number, tf: number): void {
    const w = this.c.weather;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const want = w === 2 ? 90 : w === 3 ? 170 : w === 4 ? 120 : 0;
    if (w !== this.wxKind) {
      this.wxKind = w;
      while (this.drops.length < want) {
        const i = this.drops.length;
        const s = new Sprite(this.rainTex);
        s.anchor.set(0.5);
        this.wxLayer.addChild(s);
        this.drops.push({ s, x: hash(i, 1) * sw, y: hash(i, 2) * sh, v: 0.6 + hash(i, 3) * 0.6 });
      }
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        d.s.visible = i < want;
        d.s.texture = w === 4 ? this.snowTex : this.rainTex;
        d.s.rotation = w === 4 ? 0 : 0.22;
        d.s.alpha = w === 4 ? 0.85 : 0.4;
        d.s.scale.set(w === 4 ? 0.3 + d.v * 0.35 : 1);
      }
    }
    for (let i = 0; i < want && i < this.drops.length; i++) {
      const d = this.drops[i];
      if (w === 4) { d.y += d.v * 0.07 * dt; d.x += Math.sin(this.time * 0.0012 + i) * 0.02 * dt; }
      else { d.y += d.v * (w === 3 ? 1.5 : 1.1) * dt; d.x -= d.v * 0.26 * dt; }
      if (d.y > sh + 12) { d.y = -12; d.x = hash(i, Math.floor(this.time)) * (sw + 80); }
      if (d.x < -12) d.x += sw + 24;
      d.s.position.set(d.x, d.y);
    }
    this.fog.visible = this.sky[4] > 0.01;
    this.fog.alpha = this.sky[4];
    // lightning: a flash on the odd tick of a storm, the same tick in every browser
    if (w === 3 && Math.floor(tf) !== Math.floor(tf - dt / 400) && hash(Math.floor(tf), 99) < 0.04) this.flash = 1;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.004);
    this.flashG.visible = this.flash > 0;
    this.flashG.alpha = this.flash * 0.3;
  }

  private sizeOverlays(): void {
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    this.fog.clear().rect(0, 0, sw, sh).fill(0xc7d0da);
    this.flashG.clear().rect(0, 0, sw, sh).fill(0xffffff);
  }

  // ---------- selection and camera ----------

  selectBld(id: number): void {
    this.selBld = id;
    this.selG.clear();
    const b = id && this.c ? this.c.blds.find((x) => x.id === id) : undefined;
    if (!b) return;
    const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].flatMap(([x, y]) => [this.sx(x, y), this.sy(x, y)]);
    this.selG.poly(pts).stroke({ width: 1, color: 0x7c8cff, alpha: 0.95 });
  }

  screenOf(id: Id): { x: number; y: number } | null {
    const v = this.pawns.get(id);
    const s = this.cam.scale.x;
    return v ? { x: this.cam.x + this.sx(v.X, v.Y) * s, y: this.cam.y + this.sy(v.X, v.Y) * s } : null;
  }

  private centre(): [number, number] {
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const i = this.inset;
    return [i.left + Math.max(40, sw - i.left - i.right) / 2, i.top + Math.max(40, sh - i.top - i.bottom) / 2];
  }

  private setZoom(i: number, px?: number, py?: number): void {
    const ni = Math.max(0, Math.min(this.zooms.length - 1, i));
    const s0 = this.cam.scale.x;
    const s1 = this.zooms[ni];
    this.zi = ni;
    const [cx, cy] = px === undefined ? this.centre() : [px, py!];
    this.cam.x = cx - ((cx - this.cam.x) * s1) / s0;
    this.cam.y = cy - ((cy - this.cam.y) * s1) / s0;
    this.cam.scale.set(s1);
    this.clamp();
  }

  home(): void {
    const [cx, cy] = this.centre();
    this.anim = null;
    // a phone starts a step further out
    const want = this.app.screen.width < 700 ? 1 : 2;
    this.zi = Math.max(0, this.zooms.findIndex((z) => z >= want));
    const s = this.zooms[this.zi];
    this.cam.scale.set(s);
    this.cam.position.set(cx - this.sx(this.c.cx + 0.5, this.c.cy + 0.5) * s, cy - this.sy(this.c.cx + 0.5, this.c.cy + 0.5) * s);
    this.clamp();
  }

  /** Smoothly centre on a tile, zooming in if far out. `minZoom` is in the classic view's units. */
  focusTile(x: number, y: number, minZoom = 1.3): void {
    const want = minZoom >= 1.5 ? 3 : 2;
    if (this.zooms[this.zi] < want) this.setZoom(this.zooms.findIndex((z) => z >= want));
    const s = this.cam.scale.x;
    const [cx, cy] = this.centre();
    this.anim = { x: this.cam.x, y: this.cam.y, fx: cx - this.sx(x + 0.5, y + 0.5) * s, fy: cy - (this.sy(x + 0.5, y + 0.5) - 10) * s, t: 0 };
  }

  focusPawn(id: Id, minZoom = 1.5): void {
    const v = this.pawns.get(id);
    if (v) this.focusTile(v.X - 0.5, v.Y - 0.5, minZoom);
  }

  focusGuest(id: number, minZoom = 1.5): void {
    const g = this.guests.get(id);
    if (g) this.focusTile(g.X - 0.5, g.Y - 0.5, minZoom);
  }

  private stepCamera(dt: number): void {
    const a = this.anim;
    if (a) {
      a.t = Math.min(1, a.t + dt / 450);
      const e = 1 - (1 - a.t) ** 3;
      this.cam.x = a.x + (a.fx - a.x) * e;
      this.cam.y = a.y + (a.fy - a.y) * e;
      if (a.t >= 1) this.anim = null;
      this.clamp();
    } else if (this.followId) {
      const v = this.pawns.get(this.followId);
      if (v) {
        const s = this.cam.scale.x;
        const [cx, cy] = this.centre();
        const k = Math.min(1, dt * 0.008);
        this.cam.x += (cx - this.sx(v.X, v.Y) * s - this.cam.x) * k;
        this.cam.y += (cy - (this.sy(v.X, v.Y) - 10) * s - this.cam.y) * k;
        this.clamp();
      }
    }
    // whole device pixels, so the art stays crisp
    this.cam.x = Math.round(this.cam.x * this.res) / this.res;
    this.cam.y = Math.round(this.cam.y * this.res) / this.res;
  }

  private clamp(): void {
    if (!this.c) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const s = this.cam.scale.x;
    const x0 = -this.c.h * HW;
    const x1 = this.c.w * HW;
    const y1 = (this.c.w + this.c.h) * HH;
    this.cam.x = Math.min(sw / 2 - x0 * s, Math.max(sw / 2 - x1 * s, this.cam.x));
    this.cam.y = Math.min(sh / 2, Math.max(sh / 2 - y1 * s, this.cam.y));
  }

  /** What a tap landed on: the frontmost picture with a pixel there, then the nearest person, then the ground. */
  private pick(px: number, py: number): void {
    const c = this.c;
    const s = this.cam.scale.x;
    const wx = (px - this.cam.x) / s;
    const wy = (py - this.cam.y) / s;
    const kids = this.world.children;
    const slack = Math.max(1, Math.round(3 / s));
    let hit: Obj | undefined;
    // first everything but the open room's own floor and furniture (a table drawn in front of someone sitting
    // at it must not take the tap), then the room
    for (let pass = 0; pass < 2 && !hit; pass++) for (let i = kids.length - 1; i >= 0 && !hit; i--) {
      const k = kids[i];
      const o = this.objs.get(k);
      if (!o || !k.visible || k.alpha < 0.3 || o.ghost || !!o.inner !== (pass === 1)) continue;
      // people and visitors are small: forgive a near miss
      const loose = o.pawn !== undefined || o.guest !== undefined;
      let lx: number;
      let ly: number;
      if (loose) {
        // people and visitors: the point taken into their own picture, so one lying asleep is hit where they lie
        const lp = o.spr.toLocal(new Point(px, py));
        lx = lp.x;
        ly = lp.y;
      } else {
        lx = o.ox + wx - k.x;
        ly = wy - k.y;
      }
      if (lx < -slack || ly < -slack || lx > o.pic.w + slack || ly > o.pic.h + slack) continue;
      if (loose) { for (let dy = -slack; dy <= slack && !hit; dy++) for (let dx = -slack; dx <= slack && !hit; dx++) if (opaque(o.pic, lx + dx, ly + dy)) hit = o; }
      else if (o.bld !== undefined && !(o.ox <= lx && lx < o.ox + (k as Sprite).width)) continue;
      else if (opaque(o.pic, lx, ly)) hit = o;
    }
    const X = (wx / HW + wy / HH) / 2;
    const Y = (wy / HH - wx / HW) / 2;
    const tx = Math.floor(X);
    const ty = Math.floor(Y);
    const inside = tx >= 0 && ty >= 0 && tx < c.w && ty < c.h;
    const tile = inside ? ty * c.w + tx : -1;
    if (hit?.guest !== undefined) {
      const v = (c as { vis?: { l: Visitor[] } }).vis?.l.find((x) => x.id === hit!.guest);
      this.onPick({ guest: v ? v.g : hit.guest, tile });
      return;
    }
    if (hit?.pawn !== undefined) { this.onPick({ pawn: hit.pawn, tile }); return; }
    // a tree or a prop says nothing by itself: look for a person near the pointer, then at the ground
    if (hit && hit.bld === undefined && hit.grave === undefined) hit = undefined;
    if (!hit) {
      // nobody under the pointer: anyone within a few pixels of it
      let best: Id = 0;
      let bd = (10 / s) ** 2;
      for (const [id, v] of this.pawns) {
        if (v.hidden || !v.root.visible) continue;
        const d = (this.sx(v.X, v.Y) - wx) ** 2 + (this.sy(v.X, v.Y) - 10 - wy) ** 2;
        if (d < bd) { bd = d; best = id; }
      }
      if (best) { this.onPick({ pawn: best, tile }); return; }
    }
    if (hit) { this.onPick({ bld: hit.bld, grave: hit.grave, tile: hit.tile }); return; }
    if (inside) this.onPick({ bld: c.sb[tile] || undefined, grave: c.st[tile] === B.GRAVE ? tile : undefined, tile });
    else this.onPick({ tile });
  }

  private bindInput(): void {
    const el = this.app.canvas;
    el.style.touchAction = 'none';
    const pts = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
    let pinch: { d0: number; z0: number } | null = null;
    let wheel = 0;
    const pos = (e: PointerEvent): { x: number; y: number } => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      const p = pos(e);
      pts.set(e.pointerId, p);
      this.anim = null;
      if (pts.size === 1) start = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y, moved: false };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: this.zi };
        if (start) start.moved = true;
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = pos(e);
      const last = pts.get(e.pointerId);
      if (last) pts.set(e.pointerId, p);
      if (pinch && pts.size === 2 && last) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        // pan with the fingers' midpoint, step the zoom as they spread (whole steps only)
        this.cam.x += (p.x - last.x) / 2;
        this.cam.y += (p.y - last.y) / 2;
        const want = pinch.z0 + Math.round(Math.log2(Math.max(0.1, d / Math.max(1, pinch.d0))) * 2);
        if (want !== this.zi) this.setZoom(want, (a.x + b.x) / 2, (a.y + b.y) / 2);
        this.clamp();
        this.onUserMove();
        return;
      }
      if (start && pts.size === 1) {
        const dx = p.x - start.x;
        const dy = p.y - start.y;
        if (!start.moved && Math.abs(dx) + Math.abs(dy) > 6) { start.moved = true; this.onUserMove(); }
        if (start.moved) { this.cam.x = start.cx + dx; this.cam.y = start.cy + dy; this.clamp(); }
      }
    });
    const up = (e: PointerEvent): void => {
      const p = pos(e);
      if (e.type === 'pointerup' && start && !start.moved && pts.size === 1) this.pick(p.x, p.y);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) start = null;
      if (pts.size === 1) { const [q] = [...pts.values()]; start = { x: q.x, y: q.y, cx: this.cam.x, cy: this.cam.y, moved: true }; }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.anim = null;
      wheel += e.deltaY;
      if (Math.abs(wheel) < 40) return;
      this.setZoom(this.zi + (wheel < 0 ? 1 : -1), e.offsetX, e.offsetY);
      wheel = 0;
    }, { passive: false });
  }
}

/** The screen direction of a step whose screen offsets are (dx, dy) in half-tile units. */
function screenDir(dx: number, dy: number): string {
  return dy > 0 || (dy === 0 && dx > 0) ? (dx >= 0 ? 'south-east' : 'south-west') : dx >= 0 ? 'north-east' : 'north-west';
}

/** Which way someone standing faces: the last step of the walk that brought them, else where they came from, else a steady pick. */
function standDir(p: Pawn, W: number): string {
  const a = p.act;
  let dx = 0;
  let dy = 0;
  if (a.path && a.path.length > 1) {
    const i0 = a.path[a.path.length - 2];
    const i1 = a.path[a.path.length - 1];
    dx = (i1 % W) - (i0 % W);
    dy = Math.floor(i1 / W) - Math.floor(i0 / W);
  } else { dx = a.tx - a.sx; dy = a.ty - a.sy; }
  if (!dx && !dy) return ['south', 'south-east', 'south-west', 'east', 'west'][p.id % 5];
  return screenDir(dx - dy, dx + dy);
}

/** Which face of a watermill its wheel is on ('E', 'S', or '' for the hidden faces). */
function wheelFace(b: Bld): '' | 'S' | 'E' {
  const u = cells(shapeOf(b)).find((q) => q.ch === 'U');
  if (!u) return '';
  return u.dx === b.w - 1 ? 'E' : u.dy === b.h - 1 ? 'S' : '';
}

function glowCanvas(size = 128, core = 0): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(Math.max(0.01, core * 0.5), 'rgba(255,255,255,1)');
    grad.addColorStop(0.5 + core * 0.3, `rgba(255,255,255,${0.35 + core * 0.5})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return cv;
}

function rainCanvas(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 3;
  cv.height = 20;
  const g = cv.getContext('2d');
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 20);
    grad.addColorStop(0, 'rgba(200,220,255,0)');
    grad.addColorStop(1, 'rgba(200,220,255,0.9)');
    g.fillStyle = grad;
    g.fillRect(1, 0, 1.4, 20);
  }
  return cv;
}

/** With an expedition or on the road to a neighbour: the banner, a pack, or a sack of what they found. */
function trekHeld(c: Colony, p: Pawn): string {
  if (c.nb?.go.some((g) => g.id === p.id)) return 'xpack';
  const q = c.exp?.l[0];
  if (!q || !q.ids.includes(p.id)) return '';
  if (q.lead === p.id) return 'xbanner';
  return q.m === 3 && (q.relic >= 0 || q.silver + q.goods * 3 + q.iron * 3 >= 30) ? 'xloot' : 'xpack';
}

function heldFor(p: Pawn, blds: Map<number, Bld>): string {
  const a = p.act;
  if (a.k === 'work' && a.b && a.w !== 'build') {
    if (a.d === 77) return 'sheet';
    const k = blds.get(a.b)?.k;
    const t = k ? TECH_HELD[k] : undefined;
    if (t) return t;
  }
  if (a.k === 'fight') return a.b === 1 ? 'bow' : p.prof === 'guard' || p.prof === 'scout' ? 'spear' : 'sword';
  if (a.k === 'subdue') return '';
  if (a.k === 'duel') return 'sword';
  if (a.k === 'aid') return a.d === 1 ? 'sack' : a.d === 2 ? 'hoe' : a.d === 4 ? 'pick' : a.d === 5 ? 'pot' : a.d === 6 ? 'book' : '';
  if (a.k === 'music') return 'lute';
  if (a.k === 'read' || a.k === 'study') return 'book';
  if (a.k === 'shop') return 'basket';
  if (a.k === 'lamps') return 'lightpole';
  if (a.k === 'work' && a.w) {
    const want = TOOL_FOR[a.w];
    if (want) return p.tool && p.tool[0] === want ? want : '';
    return WORK_HELD[a.w] ?? '';
  }
  if ((p.prof === 'guard' || p.prof === 'scout') && a.k !== 'eat' && a.k !== 'relax' && a.k !== 'drink' && a.k !== 'bathe') return 'spear';
  return '';
}

export { PAL };
