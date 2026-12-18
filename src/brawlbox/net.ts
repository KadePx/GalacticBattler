// Brawlbox: peer-to-peer links over WebRTC data channels. The host's browser is the hub: every
// player holds one channel to it. /api/lobby only passes the handshake (see functions/api/lobby.ts).

import type { ClientNet, HostNet, Msg } from './session';

const RTC: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
const CHUNK = 14_000;

async function api(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await fetch('/api/lobby', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(String(out.error ?? r.status));
  return out;
}
const token = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((v) => 'abcdefghijklmnopqrstuvwxyz0123456789'[v % 36]).join('');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The whole handshake travels in one message each way, so wait until every route is known. */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((done) => {
    const t = setTimeout(done, 2500);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } });
  });
}

/** Long messages (a resync is the whole battle) go over in pieces. */
function sendOn(ch: RTCDataChannel, msg: Msg) {
  if (ch.readyState !== 'open') return;
  const s = JSON.stringify(msg);
  if (s.length <= CHUNK) { ch.send('J' + s); return; }
  const id = token(6), n = Math.ceil(s.length / CHUNK);
  for (let i = 0; i < n; i++) ch.send(`P${id}:${i}:${n}:` + s.slice(i * CHUNK, (i + 1) * CHUNK));
}
function receiver(onMsg: (m: Msg) => void) {
  const parts = new Map<string, string[]>();
  return (e: MessageEvent) => {
    const s = String(e.data);
    if (s[0] === 'J') { onMsg(JSON.parse(s.slice(1))); return; }
    const a = s.indexOf(':'), b = s.indexOf(':', a + 1), c = s.indexOf(':', b + 1);
    const id = s.slice(1, a), i = +s.slice(a + 1, b), n = +s.slice(b + 1, c);
    let list = parts.get(id);
    if (!list) { list = []; parts.set(id, list); }
    list[i] = s.slice(c + 1);
    if (list.filter((x) => x !== undefined).length === n) { parts.delete(id); onMsg(JSON.parse(list.join(''))); }
  };
}

/** Open a room and answer whoever knocks. */
export async function hostRoom(): Promise<HostNet & { room: string; close(): void }> {
  const key = token(24);
  const { room } = (await api({ op: 'open', key })) as { room: string };
  const peers = new Map<string, { pc: RTCPeerConnection; ch: RTCDataChannel | null }>();
  let after = 0, open = true;
  const net: HostNet & { room: string; close(): void } = {
    room,
    onJoin: () => {}, onLeave: () => {}, onMsg: () => {},
    sendTo(id, msg) { const p = peers.get(id); if (p?.ch) sendOn(p.ch, msg); },
    broadcast(msg) { for (const p of peers.values()) if (p.ch) sendOn(p.ch, msg); },
    close() {
      open = false;
      for (const p of peers.values()) p.pc.close();
      void api({ op: 'close', room, key }).catch(() => {});
    },
  };
  async function answer(id: string, sdp: string) {
    peers.get(id)?.pc.close();
    const pc = new RTCPeerConnection(RTC);
    const peer = { pc, ch: null as RTCDataChannel | null };
    peers.set(id, peer);
    let joined = false;
    const gone = () => { if (peers.get(id) === peer) { peers.delete(id); if (joined) net.onLeave(id); } };
    pc.ondatachannel = (e) => {
      const ch = e.channel;
      ch.onopen = () => { peer.ch = ch; joined = true; net.onJoin(id); };
      ch.onmessage = receiver((m) => net.onMsg(id, m));
      ch.onclose = gone;
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone(); };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    await api({ op: 'send', room, key, to: id, body: pc.localDescription!.sdp });
  }
  void (async () => {
    while (open) {
      try {
        const { msgs } = (await api({ op: 'poll', room, key, after })) as { msgs: { id: number; from: string; body: string }[] };
        for (const m of msgs) { after = Math.max(after, m.id); void answer(m.from, m.body).catch((e) => console.warn('[brawlbox] answer failed', e)); }
      } catch (e) { console.warn('[brawlbox] lobby poll failed', e); }
      await sleep(document.hidden ? 4000 : 1500);
    }
  })();
  return net;
}

/** Knock on a room and wait for the host to answer. */
export async function joinRoom(room: string): Promise<ClientNet> {
  const me = token(8);
  const pc = new RTCPeerConnection(RTC);
  const ch = pc.createDataChannel('game', { ordered: true });
  const net: ClientNet = { onMsg: () => {}, onClose: () => {}, send: (m) => sendOn(ch, m), close: () => pc.close() };
  ch.onmessage = receiver((m) => net.onMsg(m));
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  await api({ op: 'send', room, from: me, to: 'host', body: pc.localDescription!.sdp });
  let after = 0, sdp = '';
  for (let i = 0; i < 40 && !sdp; i++) {
    await sleep(700);
    const { msgs } = (await api({ op: 'poll', room, me, after })) as { msgs: { id: number; from: string; body: string }[] };
    for (const m of msgs) { after = Math.max(after, m.id); if (m.from === 'host') sdp = m.body; }
  }
  if (!sdp) { pc.close(); throw new Error('The host did not answer'); }
  await pc.setRemoteDescription({ type: 'answer', sdp });
  await new Promise<void>((ok, fail) => {
    const t = setTimeout(() => fail(new Error('Could not connect to the host. Some networks block direct connections.')), 15_000);
    ch.onopen = () => { clearTimeout(t); ok(); };
  });
  ch.onclose = () => net.onClose();
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') net.onClose(); };
  return net;
}
