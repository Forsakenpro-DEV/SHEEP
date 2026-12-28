// Playing together, over https://trystero.dev: browsers talk to each other directly, there is no server of our own. Whoever makes the room is its host for as long as it lasts.
// Everyone moves their own body. While a monster holds a sheep, the monster's game moves that sheep and tells the others. Whatever arrives is checked before it is used.
import * as THREE from 'three';
import { clone } from './lib/SkeletonUtils.js';
import { V, Q, UP, turnY, clamp } from './world.js';
import { Arms } from './arms.js';
import { Dummy, FLOAT } from './dummy.js';
import { TRUNK, HEAD, ARML, ARMR, dress } from './limp.js';
import * as gore from './gore.js';
import * as sfx from './sfx.js';

const APP = 'forsakenpro-dev/sheep', LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', MOST = 8, RATE = 1 / 20, KINDS = ['sheep', 'maw', 'marrow'], MAPS = ['fold', 'farm'], ANYWHERE = new THREE.Box3(V(-200, -50, -200), V(200, 90, 200));
const r3 = x => Math.round(x * 1000) / 1000, flat = (...a) => a.flatMap(v => v.toArray()).map(r3), nums = (a, n) => Array.isArray(a) && a.length === n && a.every(x => Number.isFinite(x) && Math.abs(x) < 1e3), vec = (a, i = 0) => V(a[i], a[i + 1], a[i + 2]), turn = (a, i) => { const q = Q().set(a[i], a[i + 1], a[i + 2], a[i + 3]); return q.lengthSq() > .1 ? q.normalize() : Q(); };
const LONG = 56;                                                        // numbers in one state

// Someone else (or you, seen as something that can be grabbed). As a sheep it is what a dummy is, only that a person moves it
export class Peer extends Dummy {
  constructor(net, id, own) {
    super(net.world, net.scene, net.models.sheep, 'Peer', V(0, -20, 0), 0); Object.assign(this, { net, id, me: !!own, bounds: ANYWHERE, who: 'sheep', state: null, rigs: { sheep: this.arms }, life: 0, buds: [], held: [], steps: 0, map: '', ghost: true, vel: V() });
    if (own) { this.root.removeFromParent(); this.arms = own; this.root = own.root; } else this.root.visible = false;
  }
  get prey() { return !this.me && this.shown && this.who === 'sheep' && !this.caught; }
  get shown() { return !!this.state && this.map === this.net.here() && !this.ghost; }
  destroy() { super.destroy(); for (const m of [...this.buds, ...this.held]) m?.removeFromParent(); }

  // ---- seen from afar
  take(a) {
    const s = this.state, bits = a[0]; this.state = a; const who = KINDS[bits & 3] || 'sheep', life = a[1]; this.map = MAPS[bits >> 2 & 1]; this.ghost = !!(bits >> 3 & 1);
    if (!s || life !== this.life) { this.life = life; this.renew([!!(bits >> 4 & 1), !!(bits >> 5 & 1)]); }
    if (who !== this.who) { this.who = who; if (this.shown && who === 'maw') sfx.play('Snarl', vec(a, 3)); if (this.limp) this.stopLimp(vec(a, 3), a[6]); if (!this.rigs[who]) { const rig = clone(this.net.models[who]); this.rigs[who] = new Arms(rig, ...(who === 'maw' ? [.5, .28] : [.36, .16])); rig.scale.setScalar(this.net.sizes[who].size); this.root.add(rig); } this.arms = this.rigs[who]; for (const n in this.rigs) this.rigs[n].root.visible = n === who; }
    if (!s || vec(s, 3).distanceTo(vec(a, 3)) > 3) { this.pos.copy(vec(a, 3)); this.yaw = a[6]; }
    if (a[2] !== this.steps) { this.steps = a[2]; const w = this.net.sizes[who]; if (this.shown && s) sfx.play('Step', this.pos, bits >> 6 & 1 ? w.step : w.walk, w.pitch); }
  }
  renew(arms = [true, true]) { this.stumps.forEach(gore.heal); this.stumps = []; this.net.junk(this.loose.splice(0)); this.limp?.destroy(); this.limp = null; this.caught = false; this.slow = 0; this.has = [true, true, true, arms[0], true, arms[1]]; const s = this.rigs.sheep; if (!this.me) { dress(s.root, i => this.has[i]); this.root.visible = true; } if (this.lost.length && !this.me) this.bleed(['', '', 'UpperArmL', '', 'UpperArmR'].map(n => s.bones[n])); }
  stand(dt) {
    const a = this.state; if (!a) return; const near = 1 - Math.exp(-14 * dt), by = a[6] - this.yaw; this.pos.lerp(vec(a, 3), near); this.yaw += Math.atan2(Math.sin(by), Math.cos(by)) * near; this.vel.set(a[7], 0, a[8]); this.heading.copy(this.vel).clampLength(0, 1); this.place();
    const A = this.arms; A.root.position.set(0, FLOAT * this.net.sizes[this.who].size, 0); A.root.quaternion.identity(); A.velocity.copy(this.vel);
    A.sides.forEach((s, i) => { const k = 11 + i * 10, on = a[0] >> 7 + i & 1; if (!on) { s.hold = s.turn = null; s.now = false; s.fist = undefined; s.near = null; return; } const to = vec(a, k), q = turn(a, k + 3); s.near = s.near ? s.near.lerp(to, near) : to; s.hold = s.near; s.now = true; s.turn = s.turn ? s.turn.slerp(q, near) : q; s.fist = [a[k + 7], a[k + 8], a[k + 9]].map(x => clamp(x, 0, 1)); });
    A.update(dt); const head = A.bones.Head; if (head) { this.look ??= {}; const rest = this.look[this.who] ??= head.quaternion.clone(); head.quaternion.copy(rest); head.updateWorldMatrix(true, false); const w = head.getWorldQuaternion(Q()), side = clamp(Math.atan2(Math.sin(a[9] - this.yaw), Math.cos(a[9] - this.yaw)), -1.1, 1.1), nod = Q().setFromAxisAngle(V(1, 0, 0).applyQuaternion(turnY(this.yaw + side)), clamp(-a[10], -.8, .8)).multiply(turnY(side)); head.quaternion.copy(head.parent.getWorldQuaternion(Q()).invert().multiply(nod.multiply(w))); }
    this.spears(a);
  }
  spears(a) {
    const S = this.net.spears(), k = this.net.sizes[this.who].size;
    [0, 1].forEach(i => {
      const grown = this.who === 'marrow' ? clamp(a[31 + i], 0, 1) : 0, on = this.shown && grown > .02; if (on || this.buds[i]) { const m = this.buds[i] ??= S.mesh(); m.visible = on; if (on) { const { from, dir } = S.bud(null, this.arms.sides[i], k); S.put(m, from, dir, k); m.scale.set(k * (.5 + .5 * grown), k * grown, k * (.5 + .5 * grown)); } }
      const has = this.shown && a[0] >> 9 + i & 1; if (has || this.held[i]) { const m = this.held[i] ??= S.mesh(), j = 34 + i * 8; m.visible = !!has; if (has) { m.position.copy(vec(a, j)); m.quaternion.copy(turn(a, j + 3)); m.scale.setScalar(clamp(a[j + 7], .5, 2)); } }
    });
  }

  // ---- in somebody's hands
  goLimp() { this.start.copy(this.pos); const l = super.goLimp(); this.mine = true; this.net.tell({ t: 'grab', to: this.id }); return l; }
  puppet(by) { if (this.limp) return; this.by = by; this.mine = false; super.goLimp(); this.limp.drop(); this.creaked = false; this.pose = null; if (this.me) this.limp.parts[HEAD].bone.scale.setScalar(.001); sfx.play('Grab', this.limp.point(TRUNK)); }
  update(dt) {
    if (this.caught) return; this.slow = Math.max(0, this.slow - dt); if (!this.me && !this.shown) { this.root.visible = false; if (this.state && !this.limp) this.spears(this.state); return; }
    if (this.limp && this.mine) { this.lie(dt); if (this.limp) { const l = this.limp; l.age = (l.age || 0) + dt; if (l.age > RATE) { l.age = 0; this.net.tell({ t: 'pose', to: this.id, p: this.posed(l) }); } } }
    else if (this.limp) this.follow(dt); else if (!this.me) { this.root.visible = true; this.stand(dt); }
    const at = this.limp ? this.limp.point(TRUNK) : (this.me ? this.net.me() : this.pos).clone().addScaledVector(UP, .5); if (this.lost.length && this.who === 'sheep' && ((this.drip -= dt) < 0 || at.distanceTo(this.dripped) > .7)) { this.drip = 2; this.dripped.copy(at); gore.stain(at, V(0, -1, 0), 2, .3); }
  }
  // The hand that holds a sheep, as its owner's page shows it. A held sheep is sent as it lies in that hand, so on every page it stays there
  inHand(sides, i) { const s = sides?.[i], p = s && (s.near || s.hold); return p ? { p: p.clone(), q: (s.turn || s.hand.getWorldQuaternion(Q()).multiply(s.basis.clone().invert())).clone().normalize() } : null; }
  posed(l) { const h = this.net.claws().hands, i = l.fixed ? h.indexOf(l.fixed.hand) : -1, F = i < 0 ? null : this.inHand(this.net.mine().arms.sides, i), back = F?.q.clone().invert(); const body = l.root.getObjectByName('Sheep_Body'); let w = 0; body.traverse(o => { if (o.morphTargetInfluences) w = o.morphTargetInfluences[0]; }); return [r3(w), l.root.getObjectByName('Neck_Stretch').visible ? 1 : 0, ...l.parts.flatMap(p => [...(F ? flat(p.p.clone().sub(F.p).applyQuaternion(back), back.clone().multiply(p.q)) : flat(p.p, p.q)), r3(p.on ? p.bone.scale.y : 1)]), F ? i : -1]; }
  follow(dt) { const a = this.pose, l = this.limp; if (!a) return; const near = 1 - Math.exp(-14 * dt), by = a[50] === 0 || a[50] === 1 ? a[50] : -1, F = by < 0 ? { p: V(), q: Q() } : this.inHand(this.net.peers.get(this.by)?.arms.sides, by); if (!F) return;
    if (this.lies?.l !== l || this.lies.by !== by) { const back = F.q.clone().invert(); this.lies = { l, by, parts: l.parts.map(p => ({ p: p.p.clone().sub(F.p).applyQuaternion(back), q: back.clone().multiply(p.q) })) }; }
    l.wide(clamp(a[0], 0, 1) * .3); l.root.getObjectByName('Neck_Stretch').visible = !!a[1]; let long = 0; l.parts.forEach((p, i) => { const k = 2 + i * 8; const r = this.lies.parts[i]; r.p.lerp(vec(a, k), near); r.q.slerp(turn(a, k + 3), near); p.p.copy(r.p).applyQuaternion(F.q).add(F.p); p.q.copy(F.q).multiply(r.q); const y = clamp(a[k + 7], .5, 6); if (!(this.me && i === HEAD) && p.on) p.bone.scale.set(1, y, 1); long = Math.max(long, y - 1, a[0], a[1]); }); l.show(); if (long > .12 && !this.creaked) { this.creaked = true; sfx.play('Stretch', l.point(TRUNK)); } if (long < .02) this.creaked = false; }
  getUp() { super.getUp(); this.mine = false; this.net.tell({ t: 'up', to: this.id, p: flat(this.pos), y: r3(this.yaw) }); if (this.state) { this.state[3] = this.pos.x; this.state[4] = this.pos.y; this.state[5] = this.pos.z; } }
  stopLimp(at, yaw = this.yaw) { if (!this.limp) return; this.limp.destroy(); this.limp = null; this.mine = false; this.pos.copy(at); this.yaw = yaw; this.root.visible = true; dress(this.rigsOwn, i => this.has[i]); this.rise = 1; this.bleed(['', '', 'UpperArmL', '', 'UpperArmR'].map(n => this.sheepBones[n])); }
  get rigsOwn() { return (this.me ? this.arms : this.rigs.sheep).root; }
  get sheepBones() { return (this.me ? this.arms : this.rigs.sheep).bones; }
  tear(cut, way) {
    const mine = this.mine; if (mine) this.net.tell({ t: 'tear', to: this.id, cut, way: flat(way) }); const piece = super.tear(cut, way); if (!mine) this.limp?.drop(); if (this.me && this.limp) this.limp.parts[HEAD].bone.scale.setScalar(.001);
    if (this.caught) this.net.caught(this); return piece;
  }
}

export class Net {
  // ctx: world, scene, models, sizes, body(): your own Arms, here(), me(): where you stand, spears(), claws(), mine(): your state, on: what the rest of the game wants to know
  constructor(ctx) { Object.assign(this, ctx); this.peers = new Map(); this.trash = []; this.due = 0; this.self = null; this.life = 0; this.id = 'me'; this.host = null; this.code = ''; }
  get on() { return !!this.room; }
  get hosting() { return !this.room || this.host === this.id; }           // alone, you are your own host
  get you() { return this.self ??= new Peer(this, 'me', this.body()); }
  get prey() { return [...this.peers.values()].filter(p => p.prey); }
  get everyone() { return [this.id, ...this.peers.keys()]; }
  find(id) { return id === this.id ? this.you : this.peers.get(id); }
  junk(limps) { for (const l of limps) this.trash.push({ l, left: 12 }); }
  tell(m, to) { if (this.room) this.word.send(m, to ? { target: to } : undefined).catch(() => {}); }

  async open(code) {
    this.leave(); const make = !code; code ||= Array.from(crypto.getRandomValues(new Uint8Array(4)), x => LETTERS[x % LETTERS.length]).join(''); const { joinRoom } = await import('./lib/trystero/nostr/index.mjs');
    const room = joinRoom({ appId: APP, password: code, maxUsers: MOST, identity: 'none' }, code); this.room = room; this.code = code;
    this.word = room.makeAction('word'); this.body_ = room.makeAction('body'); room.onError(e => { if (room !== this.room) return; if (e.code === 'room-full') this.leave('That room is full.'); else if (e.code === 'peer-connect-failed') this.events.say('Someone could not connect. Their network blocks direct connections.'); });
    this.word.onMessage((m, { peerId }) => { if (room === this.room) this.hear(m, peerId); });
    this.body_.onMessage((a, { peerId }) => { if (room === this.room && nums(a, LONG)) this.peers.get(peerId)?.take(a); });
    const { peerId: id } = await room.getSelf(); if (room !== this.room) throw new Error('Stopped.'); this.id = id; if (make) this.host = id;
    room.onPeerJoin(({ peerId }) => { if (room !== this.room || this.peers.has(peerId)) return; this.peers.set(peerId, new Peer(this, peerId)); if (this.host === this.id) this.tell({ t: 'host' }, peerId); this.events.changed(peerId, true); }, { replay: true });
    room.onPeerLeave(({ peerId }) => { if (room !== this.room) return; const p = this.peers.get(peerId); if (!p) return; if (this.you.by === peerId && this.you.limp) this.loose(); this.peers.delete(peerId); p.destroy(); if (peerId === this.host) this.leave('The host left, so the room is closed.'); else this.events.changed(peerId, false); });
    if (!make && !this.host) await new Promise((ok, bad) => { this.waiting = ok; setTimeout(() => bad(new Error('No room with the code ' + code + ' answered.')), 25000); }).catch(e => { if (room === this.room) this.leave(); throw e; });
    return code;
  }
  leave(why) { if (!this.room) return; const r = this.room; this.room = null; if (this.you.limp) this.loose(); for (const p of this.peers.values()) p.destroy(); this.peers.clear(); this.host = null; this.id = 'me'; this.code = ''; try { r.leave(); } catch { /* already closed */ } this.events.left(why || ''); }
  loose() { const at = this.you.limp.point(TRUNK); this.you.stopLimp(at); this.events.free(at); }

  // ---- what the others say
  hear(m, from) {
    if (!m || typeof m !== 'object') return; if (m.t === 'host') { if (!this.host) { this.host = from; this.waiting?.(); } return; } const who = this.peers.get(from); if (!who) return; const to = typeof m.to === 'string' ? this.find(m.to) : null;
    if (['state', 'vote', 'caught'].includes(m.t)) return this.events.round(m, from);
    if (m.t === 'throw' && nums(m.p, 11) && typeof m.id === 'string') { if (who.shown) this.spears().ghost(m.id, m.p); return; }
    if (m.t === 'no') { if (who.mine) { this.claws().letGo(); who.stopLimp(who.pos); } return; } if (!to || to === who) return; const mine = to.me;
    if (m.t === 'grab') { if (mine && (to.caught || this.events.safe() || to.limp && to.by !== from)) return this.tell({ t: 'no' }, from); if (to.caught || to.limp) return; if (mine) { this.claws().letGo(); to.pos.copy(this.me()); } to.puppet(from); }
    else if (m.t === 'spear') { if (nums(m.at, 16) && typeof m.id === 'string' && Number.isInteger(m.i) && m.slow > 0 && m.slow <= 5) { this.spears().stuck(m.id, to, m.i, m.at, m.slow); if (mine) this.events.hurt(); } }
    else if (m.t === 'stab') { to.slow = 3; gore.stain(to.limp ? to.limp.point(TRUNK) : to.point(TRUNK), V(0, -1, 0), 2, .3); sfx.play('Splat', to.point(TRUNK), .4, 1.3); if (mine) this.events.hurt(); }
    else if (m.t === 'pull') { to.slow = 0; if (typeof m.id === 'string') this.spears().gone(m.id); }
    else if (to.by !== from || !to.limp || to.mine) return;                // the rest only counts from whoever holds this sheep
    else if (m.t === 'pose') { if (nums(m.p, 51)) to.pose = m.p; }
    else if (m.t === 'up') { if (!nums(m.p, 3) || !Number.isFinite(m.y)) return; to.stopLimp(vec(m.p), m.y); if (mine) this.events.free(vec(m.p)); }
    else if (m.t === 'tear') { if ([TRUNK, HEAD, ARML, ARMR].includes(m.cut) && to.has[m.cut] && nums(m.way, 3)) { if (to.pose) to.follow(1); to.tear(m.cut, vec(m.way)); if (mine) this.events.torn(); } }
  }
  caught(p) { this.events.caught(p); }
  renew() { this.life++; this.you.renew(); dress(this.you.arms.root, () => true); }

  update(dt) {
    for (const p of [...this.peers.values()].sort((a, b) => !!a.limp - !!b.limp)) p.update(dt); this.you.update(dt); for (const t of this.trash) if ((t.left -= dt) < 0) t.l.destroy(); this.trash = this.trash.filter(t => t.left > 0);
    if (this.room && (this.due -= dt) < 0) { this.due = RATE; this.body_.send(this.state()).catch(() => {}); }
  }
  state() {
    const m = this.mine(), S = this.spears(), y = this.you, a = m.arms.sides, bits = KINDS.indexOf(m.who) | MAPS.indexOf(this.here()) << 2 | (m.ghost ? 8 : 0) | (y.has[ARML] ? 16 : 0) | (y.has[ARMR] ? 32 : 0) | (m.vr ? 64 : 0) | (a[0].hold ? 128 : 0) | (a[1].hold ? 256 : 0) | (S.hands[0].held ? 512 : 0) | (S.hands[1].held ? 1024 : 0);
    const hand = s => [...flat(s.hold || V(), s.turn || s.hand.getWorldQuaternion(Q()).multiply(s.basis.clone().invert())), ...(Array.isArray(s.fist) ? s.fist : Array(3).fill(s.fist ?? s.grip)).map(r3)], held = h => h.held ? [...flat(h.held.mesh.position, h.held.mesh.quaternion), r3(h.held.mesh.scale.x)] : Array(8).fill(0);
    return [bits, this.life, m.steps, ...flat(m.at), r3(m.yaw % 6.28319), r3(m.v.x), r3(m.v.z), r3(m.look[0] % 6.28319), r3(m.look[1]), ...hand(a[0]), ...hand(a[1]), ...S.hands.map(h => r3(h.pin ? 1 : h.grown)), 0, ...held(S.hands[0]), ...held(S.hands[1]), ...Array(6).fill(0)];
  }
}
