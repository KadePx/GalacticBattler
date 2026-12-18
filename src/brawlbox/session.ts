// Brawlbox: a lobby and a battle shared between browsers. The host's browser is the hub.
// The battle is lockstep: nobody sends units, only commands. Every 100 ms the host seals a "turn"
// (the commands that arrived) and everyone plays the same turns in the same order. Fingerprints
// are compared now and then, and a browser that has drifted gets the whole state from the host.

import { DEFAULTS, hashOf, newGame, restore, snapshot, tick, TICK, type Cmd, type Game, type Settings } from './sim';

export const TURN_TICKS = 3;
const HASH_EVERY = 20; // turns
export const MAX_PLAYERS = 8;

export interface LobbyPlayer { id: string; name: string; team: number; bot: boolean }
export interface Lobby { players: LobbyPlayer[]; set: Settings; playing: boolean }
export type Msg =
  | { t: 'hello'; name: string }
  | { t: 'team'; team: number }
  | { t: 'cmd'; c: Cmd }
  | { t: 'hash'; turn: number; h: number }
  | { t: 'lobby'; lobby: Lobby; you: string }
  | { t: 'start'; seed: number; lobby: Lobby; snap?: string; turn?: number; sub?: number; pending?: Cmd[][]; you?: string }
  | { t: 'turn'; n: number; cmds: Cmd[] }
  | { t: 'snap'; turn: number; sub: number; snap: string; pending: Cmd[][] }
  | { t: 'end' };

export interface HostNet { broadcast(m: Msg): void; sendTo(id: string, m: Msg): void; onJoin: (id: string) => void; onLeave: (id: string) => void; onMsg: (id: string, m: Msg) => void }
export interface ClientNet { send(m: Msg): void; close(): void; onMsg: (m: Msg) => void; onClose: () => void }

const cleanName = (s: unknown) => (typeof s === 'string' ? s.replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 14) : '') || 'Player';
const BOT_NAMES = ['Botley', 'Sir Clanks', 'Tin Tim', 'Rusty', 'Bolt', 'Gizmo', 'Widget', 'Cog'];

export class Session {
  lobby: Lobby = { players: [], set: { ...DEFAULTS }, playing: false };
  game: Game | null = null;
  me = -1;        // my seat in the battle (index into game.players), -1 when watching
  myId = 'host';
  resyncs = 0;
  onLobby: () => void = () => {};
  onStart: () => void = () => {};
  onEnd: () => void = () => {};
  onClosed: (why: string) => void = () => {};

  private turns: Cmd[][] = [];  // sealed turns not yet played; turns[0] is number `played + 1`
  private played = 0;           // turns fully played
  private sub = 0;              // ticks into the current turn
  private acc = 0;
  private sealed = 0;           // host: turns sealed so far
  private sealAcc = 0;
  private inbox: Cmd[] = [];    // host: commands for the next turn
  private hashes = new Map<number, number>();

  private constructor(readonly isHost: boolean, private host: HostNet | null, private client: ClientNet | null, name: string) {
    if (host) {
      this.lobby.players.push({ id: 'host', name: cleanName(name), team: 0, bot: false });
      host.onJoin = () => {};
      host.onLeave = (id) => {
        // in the lobby the seat goes; in a battle the army stays and fights on
        if (!this.lobby.playing) this.lobby.players = this.lobby.players.filter((p) => p.id !== id);
        this.pushLobby();
      };
      host.onMsg = (id, m) => this.fromPlayer(id, m);
    }
    if (client) {
      this.myId = '';
      client.onMsg = (m) => this.fromHost(m);
      client.onClose = () => this.onClosed('The host left.');
      client.send({ t: 'hello', name: cleanName(name) });
    }
  }
  static host(net: HostNet | null, name: string) { return new Session(true, net ?? { broadcast() {}, sendTo() {}, onJoin() {}, onLeave() {}, onMsg() {} }, null, name); }
  static join(net: ClientNet, name: string) { return new Session(false, null, net, name); }

  // ------------------------------------------------------------ the lobby

  private pushLobby() {
    for (const p of this.lobby.players) if (p.id !== 'host' && !p.bot) this.host!.sendTo(p.id, { t: 'lobby', lobby: this.lobby, you: p.id });
    this.onLobby();
  }
  private freeTeam() {
    const n = [0, 0, 0, 0];
    for (const p of this.lobby.players) n[p.team]++;
    return n[0] <= n[1] ? 0 : 1;
  }
  setTeam(team: number, id = this.myId) {
    if (team < 0 || team > 3 || this.lobby.playing) return;
    if (!this.isHost) { this.client!.send({ t: 'team', team }); return; }
    const p = this.lobby.players.find((q) => q.id === id);
    if (p) { p.team = team; this.pushLobby(); }
  }
  setSettings(set: Partial<Settings>) { if (this.isHost && !this.lobby.playing) { Object.assign(this.lobby.set, set); this.pushLobby(); } }
  addBot() {
    if (!this.isHost || this.lobby.playing || this.lobby.players.length >= MAX_PLAYERS) return;
    const n = this.lobby.players.filter((p) => p.bot).length;
    this.lobby.players.push({ id: 'bot' + Date.now().toString(36) + n, name: BOT_NAMES[n % BOT_NAMES.length], team: this.freeTeam(), bot: true });
    this.pushLobby();
  }
  kick(id: string) { if (this.isHost && id !== 'host' && !this.lobby.playing) { this.lobby.players = this.lobby.players.filter((p) => p.id !== id); this.pushLobby(); } }

  private fromPlayer(id: string, m: Msg) {
    if (m.t === 'hello') {
      if (this.lobby.players.some((p) => p.id === id)) return;
      if (this.lobby.playing) {
        // late: watch this battle, play the next
        this.host!.sendTo(id, { t: 'start', you: id, seed: 0, lobby: this.lobby, snap: snapshot(this.game!), turn: this.played, sub: this.sub, pending: this.turns });
        this.watchers.add(id);
        this.waiting.push({ id, name: cleanName(m.name), team: this.freeTeam(), bot: false });
        return;
      }
      if (this.lobby.players.length >= MAX_PLAYERS) return;
      this.lobby.players.push({ id, name: cleanName(m.name), team: this.freeTeam(), bot: false });
      this.pushLobby();
    } else if (m.t === 'team') this.setTeam(m.team | 0, id);
    else if (m.t === 'cmd' && this.lobby.playing && m.c && m.c.k === 's') {
      const seat = this.lobby.players.findIndex((p) => p.id === id);
      if (seat >= 0) this.inbox.push({ k: 's', p: seat, d: m.c.d | 0, x: +m.c.x || 0, z: +m.c.z || 0 });
    } else if (m.t === 'hash' && this.lobby.playing) {
      const mine = this.hashes.get(m.turn);
      if (mine !== undefined && mine !== m.h) {
        this.resyncs++;
        this.host!.sendTo(id, { t: 'snap', turn: this.played, sub: this.sub, snap: snapshot(this.game!), pending: this.turns });
      }
    }
  }
  private watchers = new Set<string>();
  private waiting: LobbyPlayer[] = [];

  private fromHost(m: Msg) {
    if (m.t === 'lobby') { this.lobby = m.lobby; this.myId = m.you; if (this.game) { this.game = null; this.onEnd(); } this.onLobby(); }
    else if (m.t === 'start') {
      this.lobby = m.lobby;
      if (m.you) this.myId = m.you;
      this.game = m.snap ? restore(m.snap) : newGame(m.lobby.set, m.lobby.players, m.seed);
      this.me = this.lobby.players.findIndex((p) => p.id === this.myId);
      this.played = m.turn ?? 0; this.turns = m.pending ? m.pending.slice() : []; this.sub = m.sub ?? 0; this.acc = 0;
      this.onStart();
    } else if (m.t === 'turn') {
      if (m.n === this.played + this.turns.length + 1) this.turns.push(m.cmds);
    } else if (m.t === 'snap') {
      this.resyncs++;
      this.game = restore(m.snap);
      this.played = m.turn; this.turns = m.pending.slice(); this.sub = m.sub;
    } else if (m.t === 'end') { this.game = null; this.onEnd(); }
  }

  // ------------------------------------------------------------ the battle

  start(seed = (Math.random() * 0x7fffffff) | 0) {
    if (!this.isHost || this.lobby.playing) return;
    this.lobby.playing = true;
    this.game = newGame(this.lobby.set, this.lobby.players, seed);
    this.me = 0;
    this.played = 0; this.sealed = 0; this.turns = []; this.sub = 0; this.acc = 0; this.sealAcc = 0; this.inbox = []; this.hashes.clear();
    this.host!.broadcast({ t: 'start', seed, lobby: this.lobby });
    this.onStart();
  }
  /** Host: back to the lobby. */
  end() {
    if (!this.isHost || !this.lobby.playing) return;
    this.lobby.playing = false; this.game = null;
    for (const w of this.waiting) if (this.lobby.players.length < MAX_PLAYERS) this.lobby.players.push(w);
    this.waiting = []; this.watchers.clear();
    this.host!.broadcast({ t: 'end' });
    this.pushLobby();
    this.onEnd();
  }
  /** Ask for something to happen in the battle. It happens for everyone a moment later. */
  send(c: Cmd) {
    if (!this.game) return;
    if (this.isHost) { if (c.k === 's') c = { ...c, p: 0 }; this.inbox.push(c); }
    else if (c.k === 's') this.client!.send({ t: 'cmd', c });
  }
  /** Run the battle forward by a frame's worth of time. */
  update(dt: number) {
    const g = this.game;
    if (!g) return;
    dt = Math.min(dt, 0.25);
    if (this.isHost) {
      this.sealAcc += dt;
      const turnLen = TURN_TICKS * TICK;
      while (this.sealAcc >= turnLen) {
        this.sealAcc -= turnLen;
        const cmds = this.inbox; this.inbox = [];
        this.sealed++;
        this.turns.push(cmds);
        this.host!.broadcast({ t: 'turn', n: this.sealed, cmds });
      }
    }
    // play what is sealed; hurry when behind
    const behind = this.turns.length;
    this.acc += dt * (behind > 12 ? 4 : behind > 3 ? 1.5 : 1);
    let budget = 12;
    while (this.acc >= TICK && this.turns.length && budget-- > 0) {
      this.acc -= TICK;
      tick(g, this.sub === 0 ? this.turns[0] : []);
      if (++this.sub === TURN_TICKS) {
        this.sub = 0; this.turns.shift(); this.played++;
        if (this.played % HASH_EVERY === 0) {
          const h = hashOf(g);
          if (this.isHost) { this.hashes.set(this.played, h); this.hashes.delete(this.played - HASH_EVERY * 30); }
          else this.client!.send({ t: 'hash', turn: this.played, h });
        }
      }
    }
    if (!this.turns.length) this.acc = Math.min(this.acc, TICK);
  }
  close() { this.client?.close(); (this.host as { close?: () => void } | null)?.close?.(); }
}
