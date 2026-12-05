// What a colonist does next, and what comes of what they just did. Every choice carries a
// short reason so the UI can explain it.

import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, seasonOf } from '../config';
import { SHORE, cacheOf, featList } from './cache';
import { spots, shapeOf } from './data/buildings';
import { RACES } from './data/races';
import { foodDays, hasFood, takeMeal } from './econ';
import { variety } from './farm';
import { bump, log } from './events';
import { attack, canFight, isWarden, onTower, pickFoe } from './combat';
import { WALL_W, frame, insideWall, octo } from './town';
import { wallPosts } from './walls';
import { throneTile } from './castle';
import { isDown, needsRest, wound } from './health';
import { accuse, murder } from './crime';
import { die } from './life';
import { MARKET_POP, buy, goMarket, marketOpen, pickShop } from './market';
import { bedFor, equip, findJob, finishWork } from './jobs';
import { addLore } from './tech';
import { guestCall, guestSpot, metGuest } from './visit';
import { natAct, natDone } from './nature';
import { endBreak, feltTemp, hasThought, think } from './mood';
import { findPath, walkTicks } from './path';
import { STAGE, gainXp, has, idleAct, mkAct, pawnById, per, posAt, stage, stat } from './pawn';
import { Rand, S } from './rng';
import { addFact, attracted, favourite, insult, interact, learn, opinion } from './social';
import { expAct } from './exped';
import { meetFor } from './gear';
import { neighAct } from './neigh';
import { benchFor, lampAct, lampDone, processionAct } from './street';
import { AX, B, type ActK, type Bld, type Colony, type Pawn, type WorkK } from './types';

interface ActOpts { adj?: boolean; b?: number; o?: number; w?: WorkK; d?: number }

/** On the night watch: sleeps by day. */
const nightShift = (p: Pawn): boolean => p.prof === 'guard' && p.id % 2 === 0;

function moveMult(c: Colony, p: Pawn, st: number): number {
  let v = stat(p, 'move');
  if (st === STAGE.CHILD || st === STAGE.ELDER) v *= 0.8;
  else if (st === STAGE.BABY) v *= 0.4;
  if (p.hp < 50) v *= 0.7;
  if (p.drunk > 60) v *= 0.8;
  return v;
}

/** Walk to (x,y) and do something there for dur ticks. False if there is no way to get there. */
export function setAct(c: Colony, p: Pawn, k: ActK, x: number, y: number, dur: number, why: string, o: ActOpts = {}): boolean {
  // while a host is camped outside, nobody goes out past the wall but to fight
  if (c.siege && c.siege.phase !== 2 && k !== 'fight' && k !== 'flee' && beyondWall(c, x, y) && !beyondWall(c, p.x, p.y)) return false;
  let found = findPath(c, p.x, p.y, x, y, !!o.adj);
  if (!found) return false;
  // someone is already standing (or headed) where this walk ends: stand beside them, not on them
  if (ASIDE.has(k) && c.pawns.length > 1) {
    const end0 = found.path[found.path.length - 1];
    const ex = end0 % c.w, ey = Math.floor(end0 / c.w);
    if (taken(c, p, ex, ey)) {
      const kc = cacheOf(c);
      const R = c.sb[end0] ? 2 : 3;
      let best = -1, bd = 1e9;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const nx = ex + dx, ny = ey + dy;
        if ((!dx && !dy) || nx < 1 || ny < 1 || nx >= c.w - 1 || ny >= c.h - 1) continue;
        const i = ny * c.w + nx;
        // the same room (or the same open ground), on the same kind of footing, and still beside what they came for
        if (!kc.walk[i] || !kc.reach[i] || c.sb[i] !== c.sb[end0] || (c.st[i] !== c.st[end0] && c.st[i] !== B.FLOOR_WOOD && c.st[i] !== B.FLOOR_STONE && c.st[i] !== B.FLOOR_BARE && c.st[i] !== B.FLOOR_FINE && c.st[i] !== 0)) continue;
        if (o.adj && (Math.abs(nx - x) > 1 || Math.abs(ny - y) > 1)) continue;
        if (!c.sb[i] && c.feat[i]) continue;
        const d = dx * dx + dy * dy;
        if (d < bd && !taken(c, p, nx, ny)) { bd = d; best = i; }
      }
      if (best >= 0) { const alt = findPath(c, p.x, p.y, best % c.w, Math.floor(best / c.w), false); if (alt && alt.cost <= found.cost + 900) found = alt; }
    }
  }
  const t = c.tick;
  const walk = walkTicks(found.cost, moveMult(c, p, stage(c, p)));
  const end = found.path[found.path.length - 1];
  p.act = { k, t0: t, ta: t + walk, t1: t + walk + Math.max(1, dur), sx: p.x, sy: p.y, tx: end % c.w, ty: Math.floor(end / c.w), path: undefined, w: o.w, b: o.b, o: o.o, d: o.d, why };
  if (found.path.length > 1) {
    p.act.path = found.path;
    for (const i of found.path) if (c.wear[i] < 250) c.wear[i] += 2;
  }
  return true;
}

/** What people do side by side: for these, nobody ends a walk on a tile someone else has (see setAct). */
const ASIDE = new Set<ActK>(['work', 'darts', 'shop', 'sell', 'read', 'study', 'pray', 'drink', 'relax', 'bathe', 'music', 'dice', 'hobby', 'play', 'visit', 'stargaze', 'court']);

const bldOf = (c: Colony, k: string): Bld | undefined => c.blds.find((b) => b.k === k && b.built);

function taken(c: Colony, self: Pawn, x: number, y: number): boolean {
  for (const o of c.pawns) if (o !== self && o.act.tx === x && o.act.ty === y) return true;
  return false;
}

/** A free seat (or other furniture) in a building, else any floor tile inside. */
function seat(c: Colony, p: Pawn, b: Bld, chars: string, r: Rand): [number, number] {
  const list = spots(shapeOf(b), chars);
  const start = list.length ? r.int(list.length) : 0;
  for (let k = 0; k < list.length; k++) {
    const cell = list[(start + k) % list.length];
    if (!taken(c, p, b.x + cell.dx, b.y + cell.dy)) return [b.x + cell.dx, b.y + cell.dy];
  }
  const floor = spots(shapeOf(b), '.');
  if (floor.length) {
    const cell = r.pick(floor);
    return [b.x + cell.dx, b.y + cell.dy];
  }
  return [b.x + Math.floor(b.w / 2), b.y + Math.floor(b.h / 2)];
}

function randomSpot(c: Colony, r: Rand, cx: number, cy: number, min: number, max: number): [number, number] | null {
  const k = cacheOf(c);
  for (let tries = 0; tries < 14; tries++) {
    const x = cx + r.range(-max, max);
    const y = cy + r.range(-max, max);
    if (x < 1 || y < 1 || x >= c.w - 1 || y >= c.h - 1) continue;
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < min * min) continue;
    const i = y * c.w + x;
    if (!k.reach[i] || k.walk[i] > 20 || c.st[i]) continue;
    return [x, y];
  }
  return null;
}

function isNight(p: Pawn, hour: number): boolean {
  if (nightShift(p)) return hour >= 8 && hour < 16;
  if (has(p, 'nightowl')) return hour >= 2 && hour < 10;
  if (has(p, 'earlybird')) return hour >= 20 || hour < 4;
  return hour >= 22 || hour < 5;
}

function goEat(c: Colony, p: Pawn, r: Rand, why: string): boolean {
  // as often as not a meal is taken at home, at their own table, if they have one (the food comes from the common store either way)
  if (p.home && why === 'hungry' && stage(c, p) > STAGE.BABY && r.chance(0.5)) {
    const home = c.blds.find((b) => b.id === p.home);
    if (home && spots(shapeOf(home), 'c').length) {
      const [x, y] = seat(c, p, home, 'c', r);
      if (setAct(c, p, 'eat', x, y, 3, why, { b: home.id })) return true;
    }
  }
  const hall = bldOf(c, 'hall') ?? bldOf(c, 'tavern');
  if (hall && stage(c, p) > STAGE.BABY) {
    const [x, y] = seat(c, p, hall, 'c', r);
    if (setAct(c, p, 'eat', x, y, 3, why, { b: hall.id })) return true;
  }
  return setAct(c, p, 'eat', p.x, p.y, 3, why);
}

function goSleep(c: Colony, p: Pawn, why: string): boolean {
  const sl = stat(p, 'sleep');
  const dur = Math.max(20, Math.min(120, Math.ceil(((100 - p.rest) / (11.5 / sl)) * TICKS_PER_HOUR) + 4));
  const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
  if (home) {
    const cell = spots(shapeOf(home), 'b')[home.beds.indexOf(p.id)];
    if (cell && setAct(c, p, 'sleep', home.x + cell.dx, home.y + cell.dy, dur, why, { b: home.id })) return true;
  }
  const hall = bldOf(c, 'hall');
  if (hall && p.rest > 6) {
    const cell = spots(shapeOf(hall), '.');
    const pick = cell[(p.id * 7) % cell.length];
    if (setAct(c, p, 'sleep', hall.x + pick.dx, hall.y + pick.dy, dur, why)) return true;
  }
  return setAct(c, p, 'sleep', p.x, p.y, dur, why);
}

function attend(c: Colony, p: Pawn, r: Rand): boolean {
  const g = c.gath!;
  const k = cacheOf(c);
  const keep = g.b ? c.blds.find((b) => b.id === g.b && b.k === 'keep') : undefined;
  // the ruler hears petitions from the throne
  if (keep && g.k === 'audience' && p.id === g.a) {
    const th = throneTile(c, keep);
    if (th >= 0 && setAct(c, p, 'attend', th % c.w, Math.floor(th / c.w), Math.max(1, g.t1 - c.tick), g.k)) { p.act.t1 = g.t1 + 1; return true; }
  }
  // a feast in the keep fills the great hall and spills out into the courtyard
  const spread = keep && g.k === 'feast' ? 4 : 2;
  for (let tries = 0; tries < 8; tries++) {
    const x = g.x + r.range(-spread, spread);
    const y = g.y + r.range(-spread, spread);
    if (x < 0 || y < 0 || x >= c.w || y >= c.h) continue;
    const i = y * c.w + x;
    if (!k.walk[i] || !k.reach[i]) continue;
    // not in the lord's chambers or the chapel: the great hall, or out in the courtyard
    if (keep && c.sb[i] === keep.id && Math.max(Math.abs(x - g.x), Math.abs(y - g.y)) > 2) continue;
    if (setAct(c, p, 'attend', x, y, Math.max(1, g.t1 - c.tick), g.k)) { p.act.t1 = g.t1 + 1; return true; }
  }
  return false;
}

function wantsToAttend(c: Colony, p: Pawn, st: number): boolean {
  const g = c.gath!;
  if (st < STAGE.CHILD || p.brk || p.food < 12) return false;
  if (g.k === 'wedding') {
    if (p.id === g.a || p.id === g.o) return true;
    const a = pawnById(c, g.a ?? 0);
    const b = pawnById(c, g.o ?? 0);
    if (!a || !b) return false;
    return opinion(c, p, a) > -25 && opinion(c, p, b) > -25;
  }
  if (g.k === 'funeral') return p.rel[g.a ?? 0]?.f !== -1;
  if (g.k === 'audience') return p.id === g.a || (st >= STAGE.ADULT && (p.coin < 3 || p.mood < 40 || p.rank >= 4 || p.id % 4 === 0));
  if (g.k === 'trial') return p.id === g.a || p.id === g.o || st >= STAGE.ADULT;
  if (g.k === 'sermon') {
    if (p.id === g.a) return true;
    const priest = pawnById(c, g.a ?? 0);
    if (!priest) return false;
    return priest.faith === p.faith ? p.dev >= 2 || (p.dev === 1 && p.id % 2 === 0) : p.dev === 0 && p.id % 5 === 0;
  }
  return true;
}

function leisure(c: Colony, p: Pawn, r: Rand, st: number, hour: number, why: string): boolean {
  const hall = bldOf(c, 'hall');
  const tavern = bldOf(c, 'tavern');
  const shrine = bldOf(c, 'shrine');
  const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
  const pub = tavern ?? hall;
  const adult = st >= STAGE.ADULT;
  const evening = hour >= 17 || hour < 2;
  const fair = c.weather < 2 && c.temp > 2;
  const opts: [string, number][] = [];
  const w = (k: string, n: number): void => { if (n > 0) opts.push([k, n]); };

  if (p.soc < 50 || r.chance(0.2)) w('visit', 2.2 + per(p, AX.SOCIABLE) + (p.sp ? 1 : 0));
  const urged = p.urge && p.urge[2] > c.tick ? pawnById(c, p.urge[1]) : undefined;
  if (urged && !urged.gone && urged.act.k !== 'sleep') w('urge', 7);
  if (p.crush && adult) w('woo', 2.4 + per(p, AX.FLIRT) * 0.6 + (p.goal === 'love' && !p.dreamT ? 1 : 0));
  if (pub && adult && c.stock.ale >= 1 && !has(p, 'teetotal') && p.drunk < (has(p, 'drunkard') ? 80 : 35)) w('drink', (has(p, 'drunkard') ? 5 : 1.1) * (p.race === 'dwarf' ? 1.6 : 1) * (evening ? 1.6 : 0.25));
  if (pub || home) w('relax', 2);
  if (fair && hour >= 6 && hour < 21) w('walk', 1 + (p.race === 'elf' ? 1.2 : 0) + (has(p, 'wanderlust') ? 1 : 0) + (has(p, 'loner') ? 0.8 : 0));
  if (p.dev >= 1 || (p.goal === 'faith' && !p.dreamT)) w('pray', Math.max(1, p.dev) * 0.7 + (has(p, 'pious') ? 1.5 : 0) + (p.mood < 35 ? 0.8 : 0) + (p.goal === 'faith' && !p.dreamT ? 1 : 0));
  if (pub && adult && evening) w('dice', 0.9 + (p.ba === 'gambler' ? 2.5 : 0) + Math.max(0, per(p, AX.GREED)) * 0.5);
  if (adult && p.pas.some((x) => x > 0)) w('hobby', 1.3 + per(p, AX.DILIGENT) * 0.4 + (p.goal === 'craft' && !p.dreamT ? 1 : 0));
  if ((hour >= 20 || hour < 4) && c.weather === 0) w('stargaze', 0.5 + Math.max(0, per(p, AX.CURIOUS)) + (p.race === 'elf' ? 0.8 : 0));
  if (fair && seasonOf(c.tick) === 1 && hour >= 8 && hour < 19 && featList(c, SHORE).length) w('bathe', 0.6);
  if (pub && adult && evening && (has(p, 'storyteller') || p.sk[10] >= 9)) w('perform', 1.6);
  const games = bldOf(c, 'gamehall');
  const baths = bldOf(c, 'bathhouse');
  const school = bldOf(c, 'school');
  if (games && adult) {
    w('chess', 0.8 + Math.max(0, per(p, AX.CURIOUS)) * 0.8 + p.sk[11] * 0.05);
    w('darts', 0.8 + (evening ? 0.6 : 0) + p.sk[1] * 0.05);
    if (p.prof === 'bard' || p.pas[10] > 0 || has(p, 'storyteller')) w('music', p.prof === 'bard' ? 2.6 : 0.8);
  }
  if (baths && c.stock.wood >= 30 && st >= STAGE.CHILD) w('hotbath', 1 + (c.temp < 8 ? 0.9 : 0) + (p.inj.length || p.ill ? 1 : 0));
  if (school && adult && (p.sk[11] >= 4 || per(p, AX.CURIOUS) > 0.2)) w('read', 0.5 + Math.max(0, per(p, AX.CURIOUS)) * 1.2 + (p.pas[11] > 0 ? 1 : 0));
  const grief = p.th.find((t) => t.o && t.x > c.tick && (t.k === 'died_spouse' || t.k === 'died_child' || t.k === 'died_parent' || t.k === 'died_friend' || t.k === 'died_sibling'));
  const grave = grief ? c.dead.find((d) => d.id === grief.o && d.grave >= 0) : undefined;
  if (grave && hour >= 6 && hour < 21) w('mourn', 1.6);
  // on other days the masters of the trades sell from their shops
  if (adult && p.coin >= 6 && hour >= 8 && hour < 19 && c.pawns.length >= MARKET_POP && !marketOpen(c)) w('shop', 0.3 + (p.coin >= 60 ? 0.5 : 0));
  // a visitor in town draws a little crowd
  const gc = c.vis && c.vis.l.length ? guestCall(c, p, st, hour) : null;
  if (gc) w('guest', gc[1]);

  let total = 0;
  for (const o of opts) total += o[1];
  for (let tries = 0; tries < 3 && total > 0; tries++) {
    let roll = r.float() * total;
    let k = opts[0][0];
    for (const o of opts) {
      roll -= o[1];
      if (roll <= 0) { k = o[0]; break; }
    }
    const dur = 10 + r.int(10);
    switch (k) {
      case 'visit': {
        const o = favourite(c, p, r);
        if (!o) break;
        const oi = posAt(c, o, c.tick + 2);
        const love = o.id === p.sp || attracted(c, p, o, opinion(c, p, o));
        if (setAct(c, p, love && adult ? 'court' : 'visit', oi % c.w, Math.floor(oi / c.w), 6, o.id === p.sp ? 'love' : 'friend', { adj: true, o: o.id })) return true;
        break;
      }
      case 'urge': {
        if (!urged) break;
        const oi = posAt(c, urged, c.tick + 2);
        if (setAct(c, p, p.urge![0] === 'court' ? 'court' : 'visit', oi % c.w, Math.floor(oi / c.w), 6, 'urge', { adj: true, o: urged.id })) return true;
        break;
      }
      case 'woo': {
        const o = pawnById(c, p.crush);
        if (!o || o.gone || o.act.k === 'sleep') break;
        const oi = posAt(c, o, c.tick + 2);
        if (setAct(c, p, 'court', oi % c.w, Math.floor(oi / c.w), 6, 'crush', { adj: true, o: o.id })) return true;
        break;
      }
      case 'drink': {
        const [x, y] = seat(c, p, pub!, 'c', r);
        if (setAct(c, p, 'drink', x, y, dur + 4, why === 'bored' ? 'drinkbored' : 'drink', { b: pub!.id })) return true;
        break;
      }
      case 'relax': {
        // on a fair day, a bench in the street does as well as a chair indoors
        if (fair && hour >= 8 && hour < 19 && r.chance(0.8)) {
          const s = benchFor(c, p, (n) => r.int(n));
          if (s && setAct(c, p, 'relax', s[0], s[1], dur, 'bench')) return true;
        }
        const b = pub && (!home || r.chance(0.6)) ? pub : home!;
        const [x, y] = seat(c, p, b, 'c', r);
        if (setAct(c, p, 'relax', x, y, dur, 'relax', { b: b.id })) return true;
        break;
      }
      case 'walk': {
        const s = randomSpot(c, r, c.cx, c.cy, 9, 20);
        if (s && setAct(c, p, 'walk', s[0], s[1], 6, 'walk')) return true;
        break;
      }
      case 'pray': {
        if (shrine) {
          const [x, y] = seat(c, p, shrine, 'p', r);
          if (setAct(c, p, 'pray', x, y, dur, 'pray', { b: shrine.id })) return true;
        } else if (setAct(c, p, 'pray', p.x, p.y, 8, 'pray')) return true;
        break;
      }
      case 'dice': {
        const [x, y] = seat(c, p, pub!, 'c', r);
        if (setAct(c, p, 'dice', x, y, dur, 'dice', { b: pub!.id })) return true;
        break;
      }
      case 'hobby': {
        const mine: number[] = [];
        for (let s = 0; s < p.pas.length; s++) if (p.pas[s] > 0) mine.push(s);
        const s = r.pick(mine);
        const shop = s === 7 ? bldOf(c, 'smithy') : s === 6 ? bldOf(c, 'workshop') : s === 5 ? hall : undefined;
        const b = shop ?? home ?? hall;
        if (b) {
          const [x, y] = seat(c, p, b, 'cwlat', r);
          if (setAct(c, p, 'hobby', x, y, dur, 'hobby', { b: b.id, d: s })) return true;
        } else if (setAct(c, p, 'hobby', p.x, p.y, dur, 'hobby', { d: s })) return true;
        break;
      }
      case 'stargaze': {
        const s = randomSpot(c, r, c.cx, c.cy, 4, 12);
        if (s && setAct(c, p, 'stargaze', s[0], s[1], dur, 'stargaze')) return true;
        break;
      }
      case 'bathe': {
        const shore = featList(c, SHORE);
        const i = shore[r.int(Math.min(8, shore.length))];
        if (setAct(c, p, 'bathe', i % c.w, Math.floor(i / c.w), 8, 'bathe', { adj: true })) return true;
        break;
      }
      case 'guest': {
        const s = guestSpot(c, gc![0], r);
        if (s && setAct(c, p, 'listen', s[0], s[1], dur, 'guest', { d: gc![0].id })) return true;
        break;
      }
      case 'perform': {
        let crowd = 0;
        for (const o of c.pawns) if (o !== p && o.act.b === pub!.id && c.tick >= o.act.ta && o.act.k !== 'sleep') crowd++;
        if (crowd < 3) break;
        const [x, y] = seat(c, p, pub!, '.', r);
        if (setAct(c, p, 'perform', x, y, 10, 'perform', { b: pub!.id })) return true;
        break;
      }
      case 'chess': {
        // sit across from someone already at the board if there is anyone
        const chairs = spots(shapeOf(games!), 'c');
        let pick: [number, number] | null = null;
        for (const ch of chairs) {
          const x = games!.x + ch.dx;
          const y = games!.y + ch.dy;
          if (taken(c, p, x, y)) continue;
          const across = c.pawns.some((o) => o !== p && o.act.k === 'chess' && o.act.ty === y && Math.abs(o.act.tx - x) === 2);
          if (across) { pick = [x, y]; break; }
          if (!pick) pick = [x, y];
        }
        if (pick && setAct(c, p, 'chess', pick[0], pick[1], dur + 6, 'chess', { b: games!.id })) return true;
        break;
      }
      case 'darts': {
        const [x, y] = seat(c, p, games!, 'D', r);
        if (setAct(c, p, 'darts', x, y + 1, dur, 'darts', { b: games!.id })) return true;
        break;
      }
      case 'music': {
        const [x, y] = seat(c, p, games!, 'm', r);
        if (setAct(c, p, 'music', x, y, dur + 4, 'music', { b: games!.id })) return true;
        break;
      }
      case 'hotbath': {
        const [x, y] = seat(c, p, baths!, 'T', r);
        if (setAct(c, p, 'bathe', x, y, 10, 'hotbath', { b: baths!.id })) return true;
        break;
      }
      case 'read': {
        const [x, y] = seat(c, p, school!, 'c', r);
        if (setAct(c, p, 'read', x, y, dur, 'read', { b: school!.id })) return true;
        break;
      }
      case 'shop': {
        const sh = pickShop(c, p, r);
        const b = sh ? c.blds.find((x) => x.id === sh[0]) : undefined;
        if (!sh || !b) break;
        const [x, y] = seat(c, p, b, '.', r);
        if (setAct(c, p, 'shop', x, y, 4, 'shopping', { b: b.id, o: sh[2], d: sh[1] })) return true;
        break;
      }
      case 'mourn': {
        if (grave && setAct(c, p, 'mourn', grave.grave % c.w, Math.floor(grave.grave / c.w), 8, 'grief', { adj: true, o: grave.id })) return true;
        break;
      }
      default: break;
    }
  }
  return false;
}

function breakAct(c: Colony, p: Pawn, r: Rand): boolean {
  const k = p.brk!.k;
  const left = Math.max(2, p.brk!.x - c.tick);
  switch (k) {
    case 'sulk': {
      const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
      if (home) {
        const cell = spots(shapeOf(home), 'b')[home.beds.indexOf(p.id)];
        if (cell && setAct(c, p, 'sulk', home.x + cell.dx, home.y + cell.dy, Math.min(left, 20), 'break')) return true;
      }
      const s = randomSpot(c, r, c.cx, c.cy, 10, 18);
      return !!s && setAct(c, p, 'sulk', s[0], s[1], Math.min(left, 20), 'break');
    }
    case 'bingefood': {
      const hall = bldOf(c, 'hall');
      if (hall) {
        const [x, y] = seat(c, p, hall, 'c', r);
        if (setAct(c, p, 'binge', x, y, 6, 'break', { b: hall.id })) return true;
      }
      return setAct(c, p, 'binge', p.x, p.y, 6, 'break');
    }
    case 'bingedrink': {
      const pub = bldOf(c, 'tavern') ?? bldOf(c, 'hall');
      if (pub && c.stock.ale >= 1) {
        const [x, y] = seat(c, p, pub, 'c', r);
        if (setAct(c, p, 'drink', x, y, 20, 'break', { b: pub.id })) return true;
      }
      return false;
    }
    case 'wander': {
      const s = randomSpot(c, r, c.cx, c.cy, 14, 30);
      return !!s && setAct(c, p, 'wander', s[0], s[1], Math.min(left, 15), 'break');
    }
    case 'tantrum': {
      const list = c.blds.filter((b) => b.built && b.k !== 'field' && b.k !== 'graveyard');
      if (!list.length) return false;
      const b = r.pick(list);
      return setAct(c, p, 'tantrum', b.x + Math.floor(b.w / 2), b.y + b.h, 6, 'break', { b: b.id });
    }
    case 'murder': {
      let hated: Pawn | undefined;
      let low = -50;
      for (const o of c.pawns) {
        if (o === p || o.gone || stage(c, o) < STAGE.ADULT) continue;
        const op = opinion(c, p, o);
        if (op < low) { low = op; hated = o; }
      }
      if (!hated) { p.brk = { k: 'rave', x: p.brk!.x }; return false; }
      const oi = posAt(c, hated, c.tick + 2);
      return setAct(c, p, 'stalk', oi % c.w, Math.floor(oi / c.w), 2, 'break', { adj: true, o: hated.id });
    }
    case 'berserk': {
      // goes for whoever is nearest, the hated first
      let best: Pawn | undefined;
      let bd = 1e9;
      for (const o of c.pawns) {
        if (o === p || o.gone || o.act.k === 'sleep' || stage(c, o) < STAGE.CHILD) continue;
        const d = Math.abs(o.x - p.x) + Math.abs(o.y - p.y) - (opinion(c, p, o) < -40 ? 8 : 0) + r.int(4);
        if (d < bd && d < 30) { bd = d; best = o; }
      }
      if (!best) return false;
      const oi = posAt(c, best, c.tick + 1);
      return setAct(c, p, 'berserk', oi % c.w, Math.floor(oi / c.w), 2, 'break', { adj: true, o: best.id });
    }
    case 'rave': {
      let best: Pawn | undefined;
      let bd = 1e9;
      for (const o of c.pawns) {
        if (o === p || o.act.k === 'sleep' || stage(c, o) < STAGE.TEEN) continue;
        const d = Math.abs(o.x - p.x) + Math.abs(o.y - p.y) + r.int(6);
        if (d < bd) { bd = d; best = o; }
      }
      if (!best) return false;
      const oi = posAt(c, best, c.tick + 2);
      return setAct(c, p, 'rave', oi % c.w, Math.floor(oi / c.w), 4, 'break', { adj: true, o: best.id });
    }
    default: return false;
  }
}

/** Pick the next thing to do. */
export function decide(c: Colony, p: Pawn): void {
  const t = c.tick;
  const r = new Rand(c.seed, S.AI, t, p.id);
  const st = stage(c, p);
  const hour = hourOf(t);
  const night = isNight(p, hour);

  if (st === STAGE.BABY) {
    if (p.food < 45 && hasFood(c)) { if (setAct(c, p, 'eat', p.x, p.y, 3, 'hungry')) return; }
    if (p.rest < 35 || night) { if (goSleep(c, p, night ? 'night' : 'tired')) return; }
    const mo = pawnById(c, p.mo);
    const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
    if (home) {
      const cell = spots(shapeOf(home), '.');
      const pick = r.pick(cell);
      if (setAct(c, p, 'play', home.x + pick.dx, home.y + pick.dy, 20 + r.int(10), 'baby')) return;
    }
    if (mo && setAct(c, p, 'play', mo.x, mo.y, 15, 'baby', { adj: true })) return;
    p.act = idleAct(c, p, 20, 'baby');
    return;
  }

  if (p.brk?.k === 'seized') { p.act = idleAct(c, p, 4, 'seized'); return; }

  // Under attack: fight or hide (but nobody starves at their post)
  if (c.alarm && c.foes.length && st >= STAGE.CHILD && !(p.food < 12 && hasFood(c)) && c.tick - c.alarm < 150) {
    const able = canFight(c, p) && !p.brk;
    const f = able ? pickFoe(c, p) : null;
    const archerish = able && p.sk[1] >= 4 && (p.sk[1] > p.sk[0] + 1 || isWarden(c, p));
    const sally = c.siege?.phase === 3;
    if (f && !sally && archerish && c.walls && c.walls.done >= 1 && !insideWall(c, f.x, f.y)) {
      // raiders outside the walls: archers man the towers, gatehouses and wall-walk nearest them
      const dist = Math.max(Math.abs(f.x - p.x), Math.abs(f.y - p.y));
      const high = onTower(c, p);
      if (high && dist <= 13) {
        p.act = mkAct('fight', t, p.x, p.y, 1, 'wallpost');
        p.act.d = f.id;
        p.act.b = 1;
        return;
      }
      const post = wallPost(c, p, f);
      if (post >= 0 && setAct(c, p, 'fight', post % c.w, Math.floor(post / c.w), 1, 'wallpost', { d: f.id, b: 1 })) return;
    }
    if (f && !f.held && !sally && Math.max(Math.abs(f.x - c.cx), Math.abs(f.y - c.cy)) > 19) {
      // they have not come on yet: stand together in the middle of the colony rather than run out one by one
      const s = randomSpot(c, r, c.cx, c.cy, 0, 3);
      if (s && setAct(c, p, 'fight', s[0], s[1], 2, 'muster')) return;
    } else if (f) {
      const dist = Math.max(Math.abs(f.x - p.x), Math.abs(f.y - p.y));
      const archer = p.sk[1] >= 4 && p.sk[1] > p.sk[0] + 1;
      const high = onTower(c, p);
      if (archer && dist >= 2 && dist <= (high ? 13 : 9)) {
        p.act = mkAct('fight', t, p.x, p.y, 1, 'alarm');
        p.act.d = f.id;
        p.act.b = 1;
        return;
      }
      if (setAct(c, p, 'fight', f.x, f.y, 1, 'alarm', { adj: true, d: f.id, b: 0 })) {
        const a = p.act;
        if (archer && a.path) {
          // archers stop as soon as they have a shot
          for (let k = 0; k < a.path.length; k++) {
            const i = a.path[k];
            if (Math.max(Math.abs((i % c.w) - f.x), Math.abs(Math.floor(i / c.w) - f.y)) <= 8) {
              const cut = (k + 1) / a.path.length;
              a.path = a.path.slice(0, k + 1);
              a.tx = i % c.w;
              a.ty = Math.floor(i / c.w);
              a.ta = a.t0 + Math.max(k ? 1 : 0, Math.round((a.ta - a.t0) * cut));
              a.t1 = a.ta + 1;
              a.b = 1;
              break;
            }
          }
        }
        return;
      }
    }
    if (able && !f) {
      const s = randomSpot(c, r, c.cx, c.cy, 0, 3);
      if (s && setAct(c, p, 'fight', s[0], s[1], 2, 'muster')) return;
    }
    if (!isDown(p)) {
      const hall = bldOf(c, 'hall');
      const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
      const b = hall ?? home;
      if (b) {
        const [x, y] = seat(c, p, b, '.', r);
        if (setAct(c, p, 'hide', x, y, 6, 'alarm', { b: b.id })) return;
      }
    }
    p.act = idleAct(c, p, 4, 'alarm');
    p.act.k = isDown(p) ? 'rest' : 'hide';
    return;
  }

  // Too hurt or sick for anything but bed
  if (needsRest(p)) {
    if (p.food < 30 && hasFood(c) && setAct(c, p, 'eat', p.x, p.y, 3, 'hungry')) return;
    if (isDown(p)) { p.act = idleAct(c, p, 20, 'hurt'); p.act.k = 'rest'; return; }
    const bed = bedFor(c, p);
    if (bed >= 0 && setAct(c, p, 'rest', bed % c.w, Math.floor(bed / c.w), 30, 'hurt', { b: c.sb[bed] })) return;
    p.act = idleAct(c, p, 20, 'hurt');
    p.act.k = 'rest';
    return;
  }

  if (p.brk && breakAct(c, p, r)) return;
  if (!p.brk && st >= STAGE.ADULT && !isDown(p)) {
    const mad = c.pawns.find((o) => o !== p && o.brk?.k === 'berserk' && !o.gone && Math.abs(o.x - p.x) + Math.abs(o.y - p.y) < (isWarden(c, p) ? 40 : 12));
    if (mad && (isWarden(c, p) || (canFight(c, p) && (p.sk[0] >= 7 || p.sp === mad.id)))) {
      const oi = posAt(c, mad, t + 1);
      if (setAct(c, p, 'subdue', oi % c.w, Math.floor(oi / c.w), 2, 'subdue', { adj: true, o: mad.id })) return;
    }
  }
  // the land turning on the colony (a fire, a flood, locusts, a dragon), or a drama of its own (a lost child, a duel)
  if (c.nat && natAct(c, p, r, st, hour, (k, x, y, dur, why, o) => setAct(c, p, k, x, y, dur, why, o ?? {}))) return;
  if (p.food < 18 && hasFood(c) && goEat(c, p, r, 'starving')) return;
  if (p.rest < 8 && goSleep(c, p, 'exhausted')) return;
  // an expedition mustering, leaving or coming home: its own people, and those who see them off and welcome them back
  if (c.exp && c.exp.l.length && expAct(c, p, st, (k, x, y, dur, why) => setAct(c, p, k, x, y, dur, why))) return;
  // on a neighbour's business: an envoy or a knight taking the road, and the lists on a tournament day
  if (c.nb && (c.nb.go.length || c.nb.tn) && neighAct(c, p, st, (k, x, y, dur, why) => setAct(c, p, k, x, y, dur, why))) return;
  // dusk: whoever is free first goes round the street lamps (before a feast or a sermon, not instead of it; the two the gathering is for are let off)
  if (hour >= 17 && hour < 21 && st === STAGE.ADULT && !p.brk && p.food >= 30 && !(c.gath && (p.id === c.gath.a || p.id === c.gath.o)) && lampAct(c, p, (k, x, y, dur, why, o) => setAct(c, p, k, x, y, dur, why, o ?? {}))) return;
  // a wedding or a funeral walks to its place together
  if (c.gath && (c.gath.k === 'wedding' || c.gath.k === 'funeral') && t < c.gath.t0 && processionAct(c, p, st, (k, x, y, dur, why, o) => setAct(c, p, k, x, y, dur, why, o ?? {}))) return;
  if (c.gath && t >= c.gath.t0 - 12 && t < c.gath.t1 - 4 && wantsToAttend(c, p, st) && attend(c, p, r)) return;
  // in the dead of night people stay abed even when they have slept their fill (they used to get up and play in the dark)
  const deep = night && isNight(p, (hour + 1.5) % 24);
  if (((night && (p.rest < 80 || deep)) || p.rest < 22) && !p.brk && goSleep(c, p, night ? 'night' : 'tired')) return;
  // when food is rationed, only the ruler's table eats its fill
  if (p.food < (c.gov.laws.ration && p.rank < 5 ? 28 : 42) && hasFood(c) && goEat(c, p, r, 'hungry')) return;
  // market day: the stallholders to their stalls, everyone else round the stalls with their silver
  if (st >= STAGE.TEEN && !p.brk && !night && marketOpen(c) && goMarket(c, p, r, (x, y, k, dur, why, o, d) => setAct(c, p, k, x, y, dur, why, { o: o || undefined, d }))) return;

  if (st === STAGE.CHILD) {
    // a minstrel or a wizard in town: the children follow them about
    if (c.vis && c.vis.l.length) {
      const gc = guestCall(c, p, st, hour);
      if (gc && (gc[0].k === 'minstrel' || gc[0].k === 'wizard') && r.chance(0.35)) {
        const s = guestSpot(c, gc[0], r);
        if (s && setAct(c, p, 'listen', s[0], s[1], 8 + r.int(8), 'guest', { d: gc[0].id })) return;
      }
    }
    const school = bldOf(c, 'school');
    if (school && hour >= 8 && hour < 13 && r.chance(0.8)) {
      const [x, y] = seat(c, p, school, 'c', r);
      if (setAct(c, p, 'study', x, y, 14 + r.int(6), 'school', { b: school.id })) return;
    }
    const roll = r.float();
    if (roll < 0.6) {
      // out of doors: in the square, or as often in the street by their own door
      const hb = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
      const s = hb && r.chance(0.5) ? randomSpot(c, r, hb.x + (hb.w >> 1), hb.y + (hb.h >> 1), 2, 6) ?? randomSpot(c, r, c.cx, c.cy, 2, 9) : randomSpot(c, r, c.cx, c.cy, 2, 9);
      if (s && setAct(c, p, 'play', s[0], s[1], 10 + r.int(10), 'child')) return;
    } else if (roll < 0.85) {
      const kin = pawnById(c, r.chance(0.5) ? p.mo : p.fa) ?? favourite(c, p, r);
      if (kin) {
        const oi = posAt(c, kin, t + 2);
        if (setAct(c, p, 'visit', oi % c.w, Math.floor(oi / c.w), 8, 'family', { adj: true, o: kin.id })) return;
      }
    }
    const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
    if (home) {
      const [x, y] = seat(c, p, home, '.', r);
      if (setAct(c, p, 'play', x, y, 12, 'child')) return;
    }
    p.act = idleAct(c, p, 6, 'child');
    return;
  }

  if (!p.brk) {
    const diligent = per(p, AX.DILIGENT);
    let ws = 6;
    let we = 18;
    if (has(p, 'earlybird')) { ws = 5; we = 17; }
    else if (has(p, 'nightowl')) { ws = 10; we = 22; }
    if (has(p, 'industrious')) we += 2;
    if (has(p, 'lazy') || has(p, 'slothful')) { ws += 1; we -= 1; }
    if (st !== STAGE.ADULT) we -= 2;
    if (nightShift(p)) { ws = 18; we = 6; }
    const famine = foodDays(c) < 1.5 && !night;
    if ((ws < we ? hour >= ws && hour < we : hour >= ws || hour < we) || famine) {
      if (!famine && p.joy < 16 - diligent * 5 && leisure(c, p, r, st, hour, 'bored')) return;
      const job = findJob(c, p, r);
      if (job && setAct(c, p, 'work', job.x, job.y, job.dur, job.why, { adj: job.adj, b: job.b, w: job.w, d: job.d, o: job.o })) {
        if (job.w === 'build' && job.b) { const b = c.blds.find((x) => x.id === job.b); if (b && b.nr !== undefined) delete b.nr; }
        equip(c, p, job.w);
        return;
      }
      // no way to a building site: it is passed over for a while, and the next one taken (jobs.ts)
      if (job && job.w === 'build' && job.b) { const b = c.blds.find((x) => x.id === job.b); if (b && !b.built) b.nr = c.tick; }
      if (leisure(c, p, r, st, hour, 'idle')) return;
    } else if (leisure(c, p, r, st, hour, 'free')) return;
  }

  const s = randomSpot(c, r, c.cx, c.cy, 0, 7);
  if (s && setAct(c, p, 'wander', s[0], s[1], 4 + r.int(6), 'idle')) return;
  p.act = idleAct(c, p, 5 + r.int(5));
}

/** The action is over: apply what it did. */
export function finish(c: Colony, p: Pawn): void {
  const a = p.act;
  const t = c.tick;
  if (t < a.ta) return;
  p.x = a.tx;
  p.y = a.ty;
  const spent = Math.min(t, a.t1) - a.ta;
  const r = new Rand(c.seed, S.AI, t, p.id, 1);
  switch (a.k) {
    case 'eat': {
      const st = stage(c, p);
      // short rations while a host is camped outside: thin bowls, the pot stretched to go further
      const thin = !!c.siege && c.siege.phase !== 2 && c.tick - c.siege.t0 >= TICKS_PER_DAY;
      const kind = thin && hasFood(c) && r.chance(0.4) ? 'meal' : takeMeal(c, has(p, 'ironstomach') || p.race === 'goblin');
      if (!kind) { bump(c, 'missedMeals'); break; }
      bump(c, 'meals');
      p.food = Math.min(100, p.food + (thin ? 50 : 62));
      if (has(p, 'glutton') && p.food < 90 && takeMeal(c, true)) p.food = 100;
      if (st <= STAGE.BABY) break;
      if (kind === 'feast') think(c, p, 'atefeast');
      else if (kind === 'raw') think(c, p, 'ateraw');
      else if (kind === 'bread') think(c, p, 'atebread');
      if (kind !== 'raw') {
        const v = variety(c);
        if (v >= 5) think(c, p, 'variedfare');
        else if (v <= 2 && !has(p, 'ironstomach')) think(c, p, 'samefare');
      }
      if (!a.b) think(c, p, 'atenotable');
      else {
        for (const o of c.pawns) {
          if (o === p || o.act.k !== 'eat' || o.act.b !== a.b || t < o.act.ta) continue;
          if (r.chance(0.5)) { think(c, p, 'atetogether', o.id); think(c, o, 'atetogether', p.id); p.soc = Math.min(100, p.soc + 5); o.soc = Math.min(100, o.soc + 5); }
          break;
        }
      }
      break;
    }
    case 'sleep': {
      if (spent < 15 || stage(c, p) <= STAGE.BABY) break;
      const inBed = !!p.home && c.sb[a.ty * c.w + a.tx] === p.home;
      if (!inBed) think(c, p, 'sleptground');
      if (feltTemp(c, p, inBed || !!c.sb[a.ty * c.w + a.tx]) < 3) think(c, p, 'sleptcold');
      if (has(p, 'nightmares') && r.chance(0.4)) {
        think(c, p, 'nightmare');
        if (inBed) for (const o of c.pawns) if (o !== p && o.home === p.home && o.act.k === 'sleep') think(c, o, 'disturbed');
      } else if (inBed && p.rest >= 90 && r.chance(0.4)) think(c, p, 'sleptwell');
      break;
    }
    case 'work': finishWork(c, p, a); break;
    case 'aid': natDone(c, p, a, r); break;
    case 'fight': if (a.d !== undefined) attack(c, p, a.d, a.b === 1); break;
    case 'drink': {
      const rounds = Math.max(1, Math.round(spent / 16));
      let had = 0;
      for (let k = 0; k < rounds && c.stock.ale >= 1; k++) {
        c.stock.ale -= 1;
        if (p.coin >= 0.3) { p.coin -= 0.3; c.stock.silver += 0.3; }
        p.drunk += 30 / RACES[p.race].size;
        had++;
      }
      p.booze += had;
      if (!had) break;
      think(c, p, 'hadale');
      bump(c, 'ales', had);
      for (const o of c.pawns) {
        if (o === p || o.act.k !== 'drink' || o.act.b !== a.b || t < o.act.ta) continue;
        think(c, p, 'drankwith', o.id);
        think(c, o, 'drankwith', p.id);
        break;
      }
      if (p.drunk > 85 && p.secret && r.chance(0.18)) {
        // in their cups, the thing they swore never to say
        const sf = c.facts.find((x) => x.k === 'secret' && x.a === p.id);
        const ears = c.pawns.filter((o) => o !== p && o.act.b === a.b && o.act.k !== 'sleep' && t >= o.act.ta);
        if (sf && ears.length) {
          for (const o of ears) learn(c, o, sf);
          think(c, p, 'blabbed');
          log(c, 'blabbed', p.id, undefined, p.secret, ears.length);
        }
      }
      if (p.drunk > 85) {
        think(c, p, 'hungover');
        if (r.chance(0.3)) {
          const f = addFact(c, 'drunk', p.id, undefined, true);
          for (const o of c.pawns) if (o !== p && o.act.b === a.b && o.act.k !== 'sleep') learn(c, o, f);
          log(c, 'drunk', p.id);
        }
      }
      break;
    }
    case 'walk': think(c, p, 'goodwalk'); break;
    case 'pray': if (spent >= 6) think(c, p, 'prayed'); break;
    case 'stargaze': think(c, p, 'stargazed'); break;
    case 'bathe': {
      if (a.b) {
        // a hot bath in the bathhouse: the water is heated with wood
        c.stock.wood = Math.max(0, c.stock.wood - 0.15);
        think(c, p, 'hotbath');
        if (p.ill) p.ill.imm = Math.min(100, p.ill.imm + 3);
      } else think(c, p, 'bathed');
      break;
    }
    case 'chess': {
      const o = c.pawns.find((x) => x !== p && x.act.k === 'chess' && x.act.b === a.b && x.act.ty === a.ty && Math.abs(x.act.tx - a.tx) === 2 && t >= x.act.ta);
      gainXp(p, 11, spent / TICKS_PER_HOUR * 0.5);
      if (!o) { think(c, p, 'chessalone'); break; }
      // both players see the same game: the roll is shared
      const g = new Rand(c.seed, S.AI, Math.max(o.act.t0, a.t0), Math.min(p.id, o.id), Math.max(p.id, o.id));
      const lo = p.id < o.id ? p : o;
      const hi = p.id < o.id ? o : p;
      const loWins = lo.sk[11] + lo.sk[10] * 0.3 + g.float() * 8 > hi.sk[11] + hi.sk[10] * 0.3 + g.float() * 8;
      const won = (p === lo) === loWins;
      think(c, p, won ? 'wonchess' : 'lostchess', o.id);
      think(c, p, 'playedwith', o.id);
      p.soc = Math.min(100, p.soc + 6);
      break;
    }
    case 'darts': {
      gainXp(p, 1, spent / TICKS_PER_HOUR * 0.4);
      think(c, p, 'playeddarts');
      break;
    }
    case 'music': {
      gainXp(p, 10, spent / TICKS_PER_HOUR * 0.5);
      let n = 0;
      for (const o of c.pawns) {
        if (o === p || o.act.b !== a.b || t < o.act.ta || o.act.k === 'sleep') continue;
        think(c, o, 'heardmusic', p.id);
        o.joy = Math.min(100, o.joy + 8);
        n++;
      }
      think(c, p, n ? 'playedmusic' : 'practised');
      break;
    }
    case 'read': {
      gainXp(p, 11, spent / TICKS_PER_HOUR);
      addLore(c, 0.02 * (spent / TICKS_PER_HOUR));
      think(c, p, 'readbook');
      break;
    }
    case 'study': {
      // lessons go further with a teacher in the room
      const taught = c.pawns.some((o) => o.act.k === 'work' && o.act.w === 'teach' && o.act.b === a.b && t >= o.act.ta);
      const hrs = (spent / TICKS_PER_HOUR) * (taught ? 1.6 : 0.8);
      gainXp(p, 11, hrs * 0.8);
      gainXp(p, r.int(11), hrs * 0.3);
      addLore(c, 0.01 * hrs);
      if (taught && r.chance(0.2)) think(c, p, 'learnedsomething');
      break;
    }
    case 'play': if (stage(c, p) === STAGE.CHILD && r.chance(0.3)) think(c, p, 'playedgames'); break;
    case 'dice': {
      const win = r.chance(has(p, 'lucky') ? 0.68 : has(p, 'jinxed') ? 0.3 : 0.48);
      const stake = Math.min(p.coin, 1 + r.int(3));
      think(c, p, win ? 'wondice' : 'lostdice');
      p.coin += win ? stake + 1 : -stake;
      break;
    }
    case 'hobby': {
      const s = a.d ?? 6;
      gainXp(p, s, spent / TICKS_PER_HOUR);
      if (r.chance(0.5)) think(c, p, 'lovework');
      break;
    }
    case 'listen': if (a.why === 'guest' && spent > 0) metGuest(c, p, a.d ?? 0, r); break;
    case 'perform': {
      let n = 0;
      for (const o of c.pawns) {
        if (o === p || o.act.b !== a.b || t < o.act.ta || o.act.k === 'sleep') continue;
        think(c, o, 'heardtale', p.id);
        o.joy = Math.min(100, o.joy + 10);
        n++;
      }
      if (n) { think(c, p, 'performed'); log(c, 'story', p.id, undefined, undefined, n); }
      break;
    }
    case 'visit':
    case 'court': {
      const o = pawnById(c, a.o ?? 0);
      if (!o || o.gone || o.act.k === 'sleep') break;
      const oi = posAt(c, o, t);
      if (Math.abs((oi % c.w) - p.x) > 3 || Math.abs(Math.floor(oi / c.w) - p.y) > 3) break;
      const near = c.pawns.filter((x) => x !== p && x !== o && x.act.k !== 'sleep' && Math.abs(x.x - p.x) <= 4 && Math.abs(x.y - p.y) <= 4 && t >= x.act.ta);
      const flirt = a.k === 'court' && r.chance(0.6) && attracted(c, p, o, opinion(c, p, o));
      let force = flirt ? 'flirt' : undefined;
      if (a.why === 'urge' && p.urge && p.urge[1] === o.id) {
        // the player leaned on them: this meeting has a purpose
        const k = p.urge[0];
        force = k === 'court' ? (attracted(c, p, o, opinion(c, p, o)) ? 'flirt' : 'praise') : k === 'peace' ? 'apologise' : k === 'confront' ? 'insult' : meetFor(c, p, o, k) ?? r.pick(['deeptalk', 'praise', 'chat']);
        // (a gift tells its own story when it is handed over)
        if (k !== 'gift') log(c, 'urged', p.id, o.id, k);
        if (--p.urge[3] <= 0) p.urge = undefined;
      }
      interact(c, p, o, new Rand(c.seed, S.SOC, t, p.id, 2), near, force);
      break;
    }
    case 'rave': {
      const o = pawnById(c, a.o ?? 0);
      if (!o || o.gone) break;
      const near = c.pawns.filter((x) => x !== p && x !== o && x.act.k !== 'sleep' && Math.abs(x.x - p.x) <= 4 && Math.abs(x.y - p.y) <= 4);
      insult(c, p, o, r, near);
      p.say = ['insult', o.id, t, 0];
      o.say = ['insult', p.id, t, 0];
      break;
    }
    case 'berserk': {
      const o = pawnById(c, a.o ?? 0);
      if (!o || o.gone || !p.brk) break;
      const oi = posAt(c, o, t);
      if (Math.abs((oi % c.w) - p.x) > 1 || Math.abs(Math.floor(oi / c.w) - p.y) > 1) break;
      const witnesses = c.pawns.filter((x) => x !== p && x !== o && x.act.k !== 'sleep' && Math.abs(x.x - p.x) <= 6 && Math.abs(x.y - p.y) <= 6);
      p.say = ['brawl', o.id, t, 0];
      o.say = ['brawl', p.id, t, 0];
      if (!r.chance(0.55 + (p.sk[0] - o.sk[0]) * 0.03)) { think(c, o, 'attackedby', p.id); break; }
      const blade = c.stock.weapons >= 1 || p.prof === 'hunter' || p.prof === 'butcher';
      wound(c, o, blade ? 'cut' : 'bruise', (6 + r.int(10)) * RACES[p.race].size * (blade ? 1.4 : 1), r);
      think(c, o, 'attackedby', p.id);
      for (const x of witnesses) think(c, x, 'sawberserk', p.id);
      if (!p.brk.f) {
        const f = addFact(c, 'attack', p.id, o.id, true);
        p.brk.o = o.id;
        p.brk.f = f.id;
        for (const x of witnesses) learn(c, x, f);
        log(c, 'berserk_hit', p.id, o.id);
      }
      bump(c, 'berserkHits');
      if (o.hp <= 0 && !o.gone) {
        die(c, o, 'berserk', p.id);
        const k = addFact(c, 'killing', p.id, o.id, true);
        for (const x of witnesses) learn(c, x, k);
      } else if (canFight(c, o) && r.chance(0.45)) {
        // they hit back
        wound(c, p, 'bruise', (4 + r.int(8)) * RACES[o.race].size, r);
      }
      break;
    }
    case 'subdue': {
      const o = pawnById(c, a.o ?? 0);
      if (!o || o.gone || o.brk?.k !== 'berserk') break;
      const oi = posAt(c, o, t);
      if (Math.abs((oi % c.w) - p.x) > 1 || Math.abs(Math.floor(oi / c.w) - p.y) > 1) break;
      const us = p.sk[0] + RACES[p.race].size * 4 + (isWarden(c, p) ? 4 : 0) + r.float() * 8;
      const them = o.sk[0] + RACES[o.race].size * 4 + 3 + r.float() * 8 - (o.hp < 50 ? 3 : 0);
      if (us >= them) {
        const hurt = o.brk.o;
        const fid = o.brk.f;
        endBreak(c, o);
        o.act = idleAct(c, o, 15, 'subdued');
        think(c, o, 'subdued', p.id);
        think(c, p, 'subduedthem', o.id);
        log(c, 'subdued', p.id, o.id);
        bump(c, 'subdued');
        // whoever they hurt may want to see them answer for it
        const victim = hurt ? pawnById(c, hurt) : undefined;
        const f = fid ? c.facts.find((x) => x.id === fid) : undefined;
        if (victim && f && !victim.gone && opinion(c, victim, o) < 20) accuse(c, victim, o, 'assault', f);
      } else {
        wound(c, p, 'bruise', 5 + r.int(8), r);
        think(c, p, 'attackedby', o.id);
        log(c, 'subdue_failed', p.id, o.id);
      }
      break;
    }
    case 'stalk': {
      const o = pawnById(c, a.o ?? 0);
      if (!o || o.gone) break;
      const oi = posAt(c, o, t);
      if (Math.abs((oi % c.w) - p.x) > 2 || Math.abs(Math.floor(oi / c.w) - p.y) > 2) break;
      murder(c, p, o, r);
      if (p.brk) p.brk.x = t;
      break;
    }
    case 'tantrum': {
      const b = c.blds.find((x) => x.id === a.b);
      if (b) b.dmg = Math.min(60, b.dmg + 8 + r.int(10));
      const res = r.pick(['meal', 'ale', 'grain', 'veg', 'wood', 'tools'] as const);
      const lost = Math.min(c.stock[res], 1 + c.stock[res] * 0.08);
      c.stock[res] -= lost;
      const f = addFact(c, 'scene', p.id, undefined, true);
      for (const o of c.pawns) {
        if (o === p || o.act.k === 'sleep' || Math.abs(o.x - p.x) > 6 || Math.abs(o.y - p.y) > 6) continue;
        think(c, o, 'sawtantrum', p.id);
        learn(c, o, f);
      }
      log(c, 'tantrum', p.id, undefined, b?.k, Math.round(lost));
      break;
    }
    case 'binge': {
      let n = 0;
      while (n < 3 && takeMeal(c, true)) n++;
      if (n) p.food = 100;
      bump(c, 'binged', n);
      break;
    }
    case 'mourn': if (a.o) think(c, p, 'visitedgrave', a.o); break;
    case 'lamps': lampDone(c, p); break;
    case 'shop': if (a.d !== undefined && a.o) buy(c, p, a.d, a.o, !!a.b); break;
    default: break;
  }
  void hasThought;
  void TICKS_PER_DAY;
}

/** The nearest free place on the town wall to shoot at a foe from (a tower, a gatehouse, the wall-walk), or -1. */
function wallPost(c: Colony, p: Pawn, f: { x: number; y: number }): number {
  let best = -1;
  let bd = 1e9;
  for (const i of wallPosts(c)) {
    const x = i % c.w;
    const y = (i - x) / c.w;
    const df = Math.max(Math.abs(x - f.x), Math.abs(y - f.y));
    if (df > 12) continue;
    if (taken(c, p, x, y)) continue;
    const d = df * 2 + Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) * 0.25;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Out past the town wall's band (the wall's own stones and gates count as within, so they can be mended from inside). */
function beyondWall(c: Colony, x: number, y: number): boolean {
  return octo(x - c.cx, y - c.cy) >= frame(c).wall + WALL_W;
}
