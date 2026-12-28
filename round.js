// Be the monster: vote for a map, one player is the monster, the sheep have to last until the time is up. The host decides everything here and the others follow. Alone you are your own host, and the sheep are dummies.
import * as THREE from 'three';
import { V, rand } from './world.js';

export const LONG = 240, HEAD_START = 12, SHOW = 7, MAPS = { farm: 'THE FARM', fold: 'THE FOLD' }, SOON = 12;
const FOLD = { sheep: [V(0, .1, 7), V(1.4, .1, 6.6), V(-1.4, .1, 6.6), V(2.6, .1, 7.2), V(-2.6, .1, 7.2), V(.8, .1, 5.4), V(-.8, .1, 5.4), V(3.6, .1, 6)], monster: V(-9, 4.25, -15), dummies: [V(-6, .1, 3), V(6, .1, -3), V(9, 4.25, -10), V(-9.6, 4.3, 0), V(5, .1, 6), V(9, 4.25, -22), V(16, 4.25, -30)] };
const pick = a => a[Math.floor(Math.random() * a.length)], from = a => V(a[0], a[1] + .05, a[2]), clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Round {
  // ctx: net, places(map) (the farm's own data), begin({map, at, yaw, who, ghost, dummies}), home(), say, dummies()
  constructor(ctx) { Object.assign(this, ctx, { phase: 'lobby', votes: new Map(), left: 0, count: -1, map: '', monster: null, was: null, players: [], caught: new Set(), win: '', due: 0, busy: false, tally: { farm: 0, fold: 0 }, warned: 0, frozen: 0 }); }
  get playing() { return this.phase !== 'lobby'; }
  get mine() { return this.monster === this.net.id; }
  reset() { const was = this.playing; Object.assign(this, { phase: 'lobby', count: -1, monster: null, players: [], win: '', frozen: 0, tally: { farm: 0, fold: 0 } }); this.votes.clear(); this.caught.clear(); if (was) this.home(); }

  vote(map) { if (this.phase !== 'lobby') return; if (this.net.hosting) this.voted(this.net.id, map); else { this.net.tell({ t: 'vote', map }, this.net.host); } this.say(`You voted for ${MAPS[map]}.` + (this.net.on ? '' : ' Nobody else is here, so you get dummies to hunt.'), 4); }
  voted(id, map) { if (this.phase !== 'lobby' || !MAPS[map]) return; this.votes.set(id, map); const all = this.net.everyone.every(p => this.votes.has(p)); this.count = all ? Math.min(3, this.count < 0 ? 3 : this.count) : this.count < 0 ? SOON : this.count; this.send(); }
  quit() { if (!this.playing) return; if (this.net.hosting) { this.phase = 'lobby'; this.votes.clear(); this.count = -1; this.send(); this.reset(); } else this.say('Only the host can end the round.', 4); }
  hear(m, who) {
    if (m.t === 'vote' && this.net.hosting && this.net.on) this.voted(who, m.map);
    if (m.t !== 'state' || this.net.hosting || who !== this.net.host) return; const id = x => typeof x === 'string', ok = ['lobby', 'play', 'end'].includes(m.phase) && (m.map === '' || MAPS[m.map]) && [m.left, m.count, m.frozen].every(Number.isFinite) && [m.caught, m.players].every(a => Array.isArray(a) && a.length < 20 && a.every(id)) && m.tally && Number.isInteger(m.tally.farm) && Number.isInteger(m.tally.fold); if (!ok) return;
    const before = this.phase; Object.assign(this, { phase: m.phase, map: m.map, left: m.left, count: m.count, frozen: m.frozen, monster: id(m.monster) ? m.monster : null, players: m.players, win: m.win === 'monster' ? 'monster' : m.win === 'sheep' ? 'sheep' : '', caught: new Set(m.caught), tally: { farm: m.tally.farm, fold: m.tally.fold } });
    if (before === 'lobby' && this.phase !== 'lobby') this.begun(); if (before === 'play' && this.phase === 'end') this.ended(); if (before !== 'lobby' && this.phase === 'lobby') this.home();
  }
  send(to) { this.tally = { farm: 0, fold: 0 }; for (const m of this.votes.values()) this.tally[m]++; const { phase, map, monster, players, win, tally } = this; if (this.net.on) this.net.tell({ t: 'state', phase, map, monster, players, win, tally, left: Math.round(this.left * 10) / 10, count: Math.round(this.count * 10) / 10, frozen: Math.round(this.frozen * 10) / 10, caught: [...this.caught] }, to); this.due = 2; }
  joined(id, here) { if (!this.net.hosting) return; if (here) this.send(id); else { this.votes.delete(id); if (this.phase === 'play' && id === this.monster) this.finish('sheep'); else this.check(); this.send(); } }

  start() {
    const all = this.net.everyone, best = Math.max(this.tally.farm, this.tally.fold), solo = all.length < 2; this.map = pick(Object.keys(MAPS).filter(m => this.tally[m] === best)); this.players = all; this.monster = pick(all.length > 1 ? all.filter(p => p !== this.was) : all); this.was = this.monster; this.caught.clear(); this.votes.clear(); this.win = ''; this.phase = 'play'; this.count = -1; this.left = LONG; this.frozen = solo ? 0 : HEAD_START; this.solo = solo; this.set = false; this.send(); this.begun();
  }
  async begun() {
    this.warned = 0; const spots = await this.places(this.map); if (this.phase === 'lobby') return; const S = spots ? { sheep: spots.spawns.map(from), monster: from(spots.monster), dummies: spots.dummies.map(from) } : FOLD, i = this.players.indexOf(this.net.id), solo = this.net.hosting && this.players.length < 2, me = this.mine, late = i < 0 || this.caught.has(this.net.id);
    this.begin({ map: this.map, at: (me ? S.monster : S.sheep[Math.max(0, i) % S.sheep.length]).clone(), yaw: me && spots ? Math.PI : 0, monster: me, ghost: late, dummies: solo ? S.dummies : [] }); this.set = true;
    this.say(late ? 'A round is on. Nobody can see you until the next one.' : solo ? 'You are the monster. Catch all the sheep before the time is up.' : me ? `You are the monster. You can move in ${Math.ceil(this.frozen)} seconds.` : 'You are a sheep. Run and hide, the monster is coming.', 8);
  }
  hit(id) { if (this.phase === 'play' && this.net.hosting) { this.caught.add(id); this.check(); this.send(); } }
  check() { if (this.phase !== 'play' || !this.net.hosting || this.solo) return; const here = new Set(this.net.everyone); if (this.players.filter(p => p !== this.monster && here.has(p)).every(p => this.caught.has(p))) this.finish('monster'); }
  finish(win) { if (this.phase !== 'play') return; this.win = win; this.phase = 'end'; this.left = SHOW; this.send(); this.ended(); }
  ended() { this.say(this.win === 'monster' ? this.mine ? 'You caught them all. You win.' : 'The monster caught everyone.' : this.mine ? 'Time is up. The sheep win.' : 'Time is up. The sheep made it.', SHOW); }

  update(dt) {
    this.frozen = Math.max(0, this.frozen - dt); const host = this.net.hosting;
    if (this.phase === 'lobby') { if (this.count >= 0) { this.count -= dt; if (this.count < 0) { if (host) this.start(); else this.count = 0; } } }
    else { this.left = Math.max(0, this.left - dt);
      if (this.phase === 'play') { for (const s of [10, 30, 60]) if (this.left < s && (!this.warned || this.warned > s)) { this.warned = s; this.say(s === 60 ? 'One minute left.' : `${s} seconds left.`, 3); break; } if (host && this.solo && this.set && this.dummies().every(d => d.caught)) this.finish('monster'); else if (host && !this.left) this.finish('sheep'); }
      else if (host && !this.left) { this.phase = 'lobby'; this.send(); this.home(); } }
    if (host && this.net.on && (this.due -= dt) < 0) this.send();
  }
  get status() {
    const n = this.net.everyone.length, room = this.net.on ? `Room ${this.net.code} · ${n} ${n === 1 ? 'player' : 'players'}` : '';
    const now = this.phase === 'play' ? clock(this.left) + (this.solo ? ` · ${this.dummies().filter(d => !d.caught).length} sheep left` : ` · ${Math.max(0, this.players.length - 1 - this.caught.size)} sheep left`) : this.phase === 'lobby' && this.count >= 0 ? `Starting in ${Math.ceil(this.count)}` : ''; return [room, now].filter(Boolean).join(' · ');
  }
}

// A wooden board with things to touch on it. rows: [name, () => text]
export function sign(at, title, rows, line) {
  const g = new THREE.Group(), wide = 1.7, tall = .52 + rows.length * .34, wood = new THREE.MeshLambertMaterial({ color: 0x5a3626 }), box = (x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); m.position.set(x, y, z); g.add(m); };
  const mid = .72 + tall / 2; for (const s of [-1, 1]) box(s * (wide / 2 + .06), (mid + tall / 2 + .1) / 2, -.03, .12, mid + tall / 2 + .1, .12); for (const y of [mid - tall / 2 - .05, mid + tall / 2 + .05]) box(0, y, -.03, wide + .1, .1, .1); box(0, mid, -.06, wide, tall, .05);
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: Math.round(1024 * tall / wide) }), t = new THREE.CanvasTexture(c), face = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshBasicMaterial({ map: t })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; face.position.set(0, mid, -.03); g.add(face); g.position.copy(at);
  const px = 1024 / wide, boxes = {}, y = i => .30 + i * .34; rows.forEach(([n], i) => { const top = at.y + mid + tall / 2 - y(i); boxes[n] = new THREE.Box3(V(at.x - wide / 2 + .08, top - .28, at.z - .06), V(at.x + wide / 2 - .08, top, at.z)); });
  let shown = ''; const draw = () => {
    const words = [title, ...rows.map(r => r[1]()), line()], key = words.join('|'); if (key === shown) return; shown = key; const x = c.getContext('2d'); x.fillStyle = '#cdb07c'; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = '#4a2f1a'; x.lineWidth = 14; x.strokeRect(7, 7, c.width - 14, c.height - 14); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#2b1710'; x.font = '800 84px system-ui'; x.fillText(title, 512, .16 * px);
    rows.forEach((_, i) => { x.fillStyle = '#7a1d18'; x.fillRect(.08 * px, y(i) * px, 1024 - .16 * px, .28 * px); x.fillStyle = '#f4e6c8'; x.font = '700 78px system-ui'; x.fillText(words[i + 1], 512, (y(i) + .145) * px); }); x.fillStyle = '#2b1710'; x.font = '600 50px system-ui'; x.fillText(words.at(-1), 512, c.height - .11 * px, 960); t.needsUpdate = true;
  }; draw(); return { group: g, boxes, draw };
}
