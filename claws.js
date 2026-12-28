// What MAW's two hands do, after SealedMine's MonsterHands. One hand on a sheep: it hangs from that hand. Both hands on the same sheep: it stretches, and then it tears. Each hand keeps what it was holding.
import { RAPIER, V, Q, UP, turnY, clamp, inBall } from './world.js';
import { Limp, all, PARTS, TRUNK, HEAD, isArm, thick, rest } from './limp.js';
import * as sfx from './sfx.js';

export const TEARS = .5, PULL = 1.1;                                    // metres of stretch, and the seconds that takes with a mouse

export class Claws {
  constructor(world, player) { this.world = world; this.player = player; this.hands = [-1, 1].map(side => ({ side, limp: null, part: 0, spot: V(), at: V(), palm: null, turn: null, skew: V(), slack: V(), twist: Q(), lag: Q(), speared: false, down: false, spent: false, fist: world.physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()) })); this.pull = this.longer = 0; }
  other(h) { return this.hands[h === this.hands[0] ? 1 : 0]; }
  get full() { return this.hands.some(h => h.limp); }
  get double() { const [a, b] = this.hands; return !!a.limp && a.limp === b.limp && !!a.limp.owner; }

  // Mouse: what it holds turns with the view, so the other hand cannot aim at another part. The wheel picks it
  get parts() { const h = this.hands.find(h => h.limp), l = h?.limp; return l?.owner && !h.palm && !this.double ? PARTS.filter(i => l.has(i) && (i !== h.part || i === TRUNK)) : []; }
  scroll(way) { const p = this.parts, h = this.hands.find(h => !h.limp); if (!p.length || !h) return; const now = p.indexOf(this.find(h, [])?.part); this.choice = p[(now + way + p.length) % p.length]; }

  // What this hand would take. In VR whatever is at the palm, with a mouse whatever is nearest the middle of the view
  find(h, dummies) {
    const { eye, look } = this.player, mine = this.other(h).limp, owned = mine?.owner; let best = h.palm ? (h.down ? .3 : .5) + (owned ? .15 : 0) : owned ? 1.4 : .49, hit = null;
    const score = (p, i) => h.palm ? Math.max(0, p.distanceTo(h.palm) - thick(i)) + (owned && i === TRUNK ? .12 : 0) : p.distanceTo(eye) > 2.7 ? 9 : look.angleTo(p.clone().sub(this.player.view)), Try = (of, dummy, limp, part) => { for (const p of h.palm ? of.spots(part) : [of.point(part)]) { const s = score(p, part); if (s < best && !this.world.blocked(h.palm || eye, p)) { best = s; hit = { dummy, limp, part }; } } };
    if (owned && this.parts.includes(this.choice)) return { dummy: null, limp: mine, part: this.choice };
    if (owned) for (const i of PARTS) if (mine.has(i) && (i !== this.other(h).part || i === TRUNK)) Try(mine, null, mine, i);
    if (owned && (hit || !h.palm)) return hit;
    for (const d of dummies) if (!d.caught && !d.limp) for (const i of PARTS) if (d.has[i]) Try(d, d, null, i);
    for (const l of all) if (l !== mine) for (const i of PARTS) if (l.has(i)) Try(l, null, l, i);
    return hit;
  }

  grip(h, grip, dummies) {
    if (h.limp?.gone) h.limp = null;
    const f = !h.limp && !h.spent && (h.palm || grip && !h.down) && this.find(h, dummies);     // a real hand may squeeze first and touch after
    if (h.palm && f && !h.near) this.player.buzz(h, .2, 15); h.near = !!f;                         // a tick when something is in reach
    if (!grip) { h.spent = false; if (h.limp) this.release(h); }
    else if (f) { const l = f.limp || f.dummy.goLimp(); this.second = h; this.hold(h, l, f.part); sfx.play('Grab', h.at, this.player.who === 'marrow' ? .12 : 1); this.player.buzz(h, .5, 60); if (this.double) this.start(l); }
    h.down = grip;
  }
  // How the hand is turned, and the place that holds: the palm, or a point on the spear under it
  way(h) { return h.palm ? h.turn : turnY(this.player.yaw); }
  target(h) { return h.palm ? h.skew.clone().applyQuaternion(h.turn).add(h.palm) : this.player.reach(h.side); }
  // MARROW ran a sheep through: it stays on the spear like in a hand, until that hand opens
  impale(i, d, part, at) { const h = this.hands[i]; if (h.limp) return; const l = d.goLimp(); this.second = h; this.hold(h, l, part, at); h.down = true; }
  hold(h, l, part, tip) {
    h.speared = !!tip; if (tip) h.skew.copy(tip).sub(h.palm).applyQuaternion(h.turn.clone().invert()); else h.skew.set(0, 0, 0);
    const c = l.point(part), from = tip || h.palm || this.player.eye, p = l.parts[part]; h.limp = l; h.part = part; l.holders++; h.at.copy(from).sub(c); h.palm ? h.at.clampLength(0, thick(part) * (tip ? .5 : 1)) : h.at.setLength(thick(part)); h.at.add(c);
    h.spot.copy(h.at).sub(p.p).applyQuaternion(p.q.clone().invert()); if (p.body) this.hook(h);
  }
  hook(h) { h.fist.setTranslation(h.at, true); h.fist.setNextKinematicTranslation(h.at); const l = h.limp, p = l.parts[h.part]; if (l.fixed && l.fixed.hand !== h) return l.hook(h, h.fist, h.part, h.spot);      // two hands on a loose piece: the second one only pulls
    const way = this.way(h).clone().invert(), ahead = l.owner && V(0, 0, 1).applyQuaternion(l.rootPose().r), stand = l.owner ? turnY(Math.atan2(ahead.x, ahead.z)).multiply(rest.turn[h.part]) : p.q.clone(); h.twist.copy(way).multiply(stand); h.lag.copy(stand).invert().multiply(p.q); h.slack.copy(h.at).sub(this.target(h)); l.fix(h, h.part);
  }
  release(h) {
    const both = this.double, l = h.limp, o = this.other(h); l.unhook(h); h.limp = null; this.choice = null; l.holders--; this.hush();
    if (both) { l.wake(); o.at.copy(l.point(o.part)); o.spot.copy(l.parts[o.part].center); this.hook(o); return; } if (o.limp === l) this.hook(o); if (!l.holders) l.fling(V().copy(h.fist.linvel()).clampLength(0, 9));      // leaves with the speed of the hand, not with whatever its limbs were doing
    if (l.speed > 2.5) sfx.play('Throw', h.at, this.player.who === 'marrow' ? .15 : .6);
  }
  letGo() { for (const h of this.hands) { if (h.limp) this.release(h); h.spent = true; } }
  toss(v) { const held = new Set(this.hands.map(h => h.limp).filter(Boolean)); if (!held.size) return; this.letGo(); for (const l of held) l.fling(v); sfx.play('Throw', this.player.eye); }   // a mouse cannot swing

  // Both hands on: which way it comes apart
  start(l) {
    const b = this.second, a = this.other(b); this.cut = isArm(a.part) && isArm(b.part) ? TRUNK : b.part !== TRUNK ? b.part : a.part; this.torn = this.cut === b.part ? b : a; this.pull = this.longer = 0; this.creaked = false; this.yaw = null;
    for (const h of this.hands) h.half = isArm(h.part) ? Math.sign(rest.at[h.part].x) : h.side; l.drop();
  }
  hush() { try { this.creak?.stop(); } catch { /* already over */ } this.creak = null; }

  // After the player has moved, before the physics step
  carry(dt) {
    if (this.double) return this.stretch(dt);
    for (const h of this.hands) { if (!h.limp) continue; const l = h.limp, p = l.parts[h.part], to = this.target(h).add(h.slack.multiplyScalar(Math.exp(-(h.palm ? 25 : 12) * dt)));
      if (l.fixed?.hand === h) { const q = this.way(h).clone().multiply(h.twist).multiply(h.lag.slerp(Q(), 1 - Math.exp(-16 * dt))).normalize(); h.at.copy(to); l.follow(to.clone().sub(h.spot.clone().applyQuaternion(q)), q); } else h.at.copy(h.spot).applyQuaternion(p.q).add(p.p); h.fist.setNextKinematicTranslation(to); }
  }
  stretch(dt) {
    const l = this.hands[0].limp, C = this.torn, O = this.other(C), { cut, player } = this, right = V(1, 0, 0).applyQuaternion(turnY(player.yaw)), vr = C.palm && O.palm, dir = V(), mid = V(); let ends;
    if (vr) { const c = this.target(C), o = this.target(O); dir.subVectors(c, o); ends = Math.max(.05, dir.length()); dir.normalize(); mid.addVectors(c, o).multiplyScalar(.5); }
    else { if (cut === HEAD) dir.copy(UP); else dir.copy(right).multiplyScalar(C.side); mid.copy(player.front(isArm(C.part) && isArm(O.part) ? .6 : .92)).add(inBall(.012 * this.pull ** 2)); }
    const toMaw = cut === HEAD ? 0 : (C.half * Math.sign(dir.dot(right)) || 1), at = longer => { const lay = l.layout(cut, longer, toMaw); return { lay, c: l.held(lay, C.part, cut, longer, C.half), o: l.held(lay, O.part, cut, longer, O.half) }; };
    if (vr) {                                                            // as long as the hands are apart, but never all at once
      const a = at(0), b = at(TEARS), d = a.c.clone().sub(a.o), w = b.c.sub(b.o).sub(d).divideScalar(TEARS), aa = w.lengthSq(), bb = d.dot(w), disc = bb * bb - aa * (d.lengthSq() - ends * ends), want = disc < 0 ? 0 : clamp((-bb + Math.sqrt(disc)) / aa, 0, TEARS);
      this.longer += clamp(want - this.longer, -2 * dt, TEARS / .5 * dt); this.pull = this.longer > TEARS - 1e-3 ? 1 : Math.min(.99, this.longer / TEARS); player.buzz(C, .15 + .5 * this.pull, 20); player.buzz(O, .15 + .5 * this.pull, 20);
    } else { this.pull += dt / PULL; this.longer = TEARS * (1 - (1 - clamp(this.pull, 0, 1)) ** 2); }   // gives easily at first, then goes tight
    const { lay, c, o } = at(this.longer), d = c.clone().sub(o), flat = v => Math.hypot(v.x, v.z);
    if (cut === HEAD) this.yaw ??= player.yaw + Math.PI + 1.75;               // side on, or its own face hides the neck getting longer
    else if (flat(dir) > .15 && flat(d) > .05 || this.yaw === null) this.yaw = Math.atan2(dir.x, dir.z) - Math.atan2(d.x, d.z);
    const face = turnY(this.yaw); face.premultiply(Q().setFromUnitVectors(d.normalize().applyQuaternion(face), dir)); const root = mid.sub(c.clone().add(o).multiplyScalar(.5).applyQuaternion(face)); l.pose(lay, root, face, cut, 1 - Math.exp((vr ? -25 : -16) * dt));
    [[C, c], [O, o]].forEach(([h, p]) => { h.at.copy(p).applyQuaternion(face).add(root); h.at.addScaledVector(player.eye.clone().sub(h.at).normalize(), thick(h.part) * .8); });
    if (!this.creaked && this.pull > .12) { this.creaked = true; this.creak = sfx.play('Stretch', root); }
    if (this.pull >= 1) this.tear(l, dir);
  }
  tear(l, dir) {
    this.choice = null; this.hush(); const C = this.torn, O = this.other(C), cut = this.cut, on = h => h.speared ? this.target(h) : undefined, piece = l.owner.tear(cut, dir.clone()); this.tears = (this.tears || 0) + 1; l.holders = 0; for (const h of this.hands) { h.limp = null; this.player.buzz(h, 1, 180); } this.player.kick?.();
    if (cut !== TRUNK) { this.hold(C, piece, C.part, on(C)); this.hold(O, l, O.part, on(O)); return; }
    for (const h of this.hands) { const half = h.half > 0 ? l : piece; this.hold(h, half, half.has(h.part) ? h.part : TRUNK, on(h)); }
  }
}
