// A limp sheep or a piece of one, after SealedMine's Ragdoll: its own copy of the bones, held together by joints. Two hands pulling on it stretch it instead.
import * as THREE from 'three';
import { clone } from './lib/SkeletonUtils.js';
import { RAPIER, V, Q, UP, PIECE, clamp, turnY } from './world.js';
import { at as where, facing, bonesOf } from './arms.js';
import * as sfx from './sfx.js';
import * as gore from './gore.js';

export const TRUNK = 0, HEAD = 1, ARML = 3, ARMR = 5, PARTS = [TRUNK, HEAD, ARML, ARMR], isArm = i => i === ARML || i === ARMR;   // an arm is taken by its forearm; 2 and 4 are the upper arms
const names = ['Spine', 'Head', 'UpperArmL', 'ForearmL', 'UpperArmR', 'ForearmR'], joined = [-1, 0, 0, 2, 0, 4], mass = [6, 2.5, 1.2, 1, 1.2, 1];
const skins = { Gore_Head: 1, Gore_Half_L: 2, Gore_Forearm_L: 3, Gore_Half_R: 4, Gore_Forearm_R: 5 }, WIDEST = .3, BEND = [0, .9, 1.5, 1.4, 1.5, 1.4];      // how far each joint swings freely when limp, in radians
export const all = new Set(), thick = i => i === TRUNK ? .19 : i === HEAD ? .17 : .03;
let world, scene; export const rest = { at: [], turn: [], wrist: [] };   // the sheep's own standing pose, from its root

export function setup(w, s, sheep) { world = w; scene = s; const b = bonesOf(sheep); names.forEach((n, i) => { rest.at[i] = where(b[n]); rest.turn[i] = facing(b[n]); }); rest.wrist[ARML] = where(b.HandL); rest.wrist[ARMR] = where(b.HandR); }

// Whole skin while nothing is missing, otherwise the ready-cut pieces of what is there
export function dress(rig, has) {
  const whole = names.every((_, i) => has(i)); for (const n in skins) rig.getObjectByName(n).visible = !whole && has(skins[n]);
  for (const n of ['Sheep_Body', 'Sheep_Strap']) rig.getObjectByName(n).visible = whole; rig.getObjectByName('Neck_Stretch').visible = false;
}
const local = (part, p) => p.clone().sub(part.p).applyQuaternion(part.q.clone().invert());

export class Limp {
  static from(rig, owner, has, velocity) {
    rig.updateWorldMatrix(true, true); const body = clone(rig), root = new THREE.Group(); rig.matrixWorld.decompose(body.position, body.quaternion, body.scale); root.add(body); scene.add(root); root.updateMatrixWorld(true);
    const l = new Limp(root, owner), b = bonesOf(root); l.parts = names.map(n => ({ on: true, bone: b[n], p: where(b[n]), q: facing(b[n]), shapes: [], center: null }));
    const up = where(b.Chest).sub(where(b.Spine)).normalize(), headUp = UP.clone().applyQuaternion(l.parts[HEAD].q.clone().multiply(rest.turn[HEAD].clone().invert())), S = where(b.Spine), C = where(b.Chest), H = where(b.Head), add = (p, d, x) => p.clone().addScaledVector(d, x);
    const shape = (i, from, to, r) => l.parts[i].shapes.push({ from: local(l.parts[i], from), to: local(l.parts[i], to), r });
    shape(0, add(S, up, .03), add(S, up, .1), .11); shape(0, add(C, up, .1), add(C, up, .15), .2); shape(1, add(H, headUp, .06), add(H, headUp, .13), .17);
    for (const f of [ARML, ARMR]) {
      const s = f === ARML ? 'L' : 'R', a = where(b['UpperArm' + s]), e = where(b['Forearm' + s]), w = where(b['Hand' + s]);
      shape(f - 1, a.clone().lerp(e, .3), e, .05); shape(f, e, w, .07); shape(f, w, add(w, w.clone().sub(e).normalize(), .06), .045); l.parts[f].center = local(l.parts[f], e.clone().lerp(w, .92)); l.parts[f - 1].center = V();
    }
    l.parts[TRUNK].center = local(l.parts[TRUNK], add(C, up, .1)); l.parts[HEAD].center = local(l.parts[HEAD], add(H, headUp, .1));
    for (const p of l.parts) root.attach(p.bone); l.only(i => has[i]); l.wake(velocity); return l;
  }
  constructor(root, owner) { this.root = root; this.owner = owner; this.holders = 0; this.hooks = new Map(); this.quiet = this.lying = 0; all.add(this); }
  destroy() { this.drop(); this.root.removeFromParent(); all.delete(this); this.gone = true; }
  has(i) { return this.parts[i].on; }
  point(i) { const p = this.parts[i]; return p.center.clone().applyQuaternion(p.q).add(p.p); }
  spots(i) { const p = [this.point(i)]; if (isArm(i)) p.push(this.parts[i].p.clone()); return p; }      // anywhere along the forearm will do for a real hand
  get speed() { return Math.max(0, ...this.parts.map(p => p.body ? V().copy(p.body.linvel()).length() : 0)); }
  rootPose() { const t = this.parts[TRUNK], r = t.q.clone().multiply(rest.turn[TRUNK].clone().invert()); return { r, p: t.p.clone().sub(rest.at[TRUNK].clone().applyQuaternion(r)) }; }
  show() { for (const p of this.parts) if (p.on) { p.bone.position.copy(p.p); p.bone.quaternion.copy(p.q); } }

  // Physics off: moved by pose instead
  drop() { for (const p of this.parts) if (p.body) { world.physics.removeRigidBody(p.body); p.body = null; } this.hooks.clear(); this.fixed = null; }
  // Physics on, and everything still attached springs back to its own length
  wake(velocity = V()) {
    this.drop(); this.anchors = []; this.wide(0); this.root.getObjectByName('Neck_Stretch').visible = false;
    for (const i of [0, 1, 2, 4, 3, 5]) {
      const p = this.parts[i], up = this.parts[joined[i]]; if (!p.on) continue; p.bone.scale.setScalar(1);
      const anchor = i && rest.at[i].clone().sub(rest.at[joined[i]]).applyQuaternion(rest.turn[joined[i]].clone().invert()); this.anchors[i] = anchor; if (up?.on) p.p.copy(anchor).applyQuaternion(up.q).add(up.p);
      p.locked = false; p.body = world.physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.p.x, p.p.y, p.p.z).setRotation(p.q).setLinvel(velocity.x, velocity.y, velocity.z).setLinearDamping(.05).setAngularDamping(1).setAdditionalMassProperties(.01, V(), V(.05, .05, .05), Q()));
      for (const s of p.shapes) {
        const d = s.to.clone().sub(s.from), n = d.length(), m = s.from.clone().add(s.to).multiplyScalar(.5);
        world.physics.createCollider(RAPIER.ColliderDesc.capsule(n / 2, s.r).setTranslation(m.x, m.y, m.z).setRotation(Q().setFromUnitVectors(UP, d.normalize())).setMass(mass[i] / p.shapes.length).setFriction(.8).setCollisionGroups(PIECE), p.body);
      }
      if (up?.on) world.physics.createImpulseJoint(RAPIER.JointData.spherical(anchor, V()), up.body, p.body, true);
    }
    this.before = velocity.clone(); this.topple = this.has(TRUNK); this.show();
  }
  hook(hand, fist, i, spot) { this.unhook(hand); this.hooks.set(hand, world.physics.createImpulseJoint(RAPIER.JointData.spherical(V(), spot), fist, this.parts[i].body, true)); }
  // Held fast: this part is exactly where the hand puts it, and the rest keeps its stance around it
  fix(hand, i) { this.unhook(hand); const p = this.parts[i]; p.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); this.fixed = { hand, i, held: 0, p: p.p.clone(), q: p.q.clone() }; }
  follow(p, q) { const f = this.fixed, b = this.parts[f.i].body; f.p.copy(p); f.q.copy(q); b.setNextKinematicTranslation(p); b.setNextKinematicRotation(q); }
  // Where every part is, going out from the held one (or the trunk), when they are turned like this
  chain(q) {
    const F = this.fixed || { i: TRUNK, p: this.parts[TRUNK].p }, at = []; at[F.i] = F.p.clone(); for (let n = 0; n < 3; n++) for (let i = 1; i < 6; i++) { const u = joined[i]; if (!this.has(i) || !this.has(u) || !at[i] === !at[u]) continue; const arm = this.anchors[i].clone().applyQuaternion(q[u]); if (at[u]) at[i] = arm.add(at[u]); else at[u] = at[i].clone().sub(arm); } return at;
  }
  unhook(hand) { if (this.fixed?.hand === hand) { this.parts[this.fixed.i].body?.setBodyType(RAPIER.RigidBodyType.Dynamic, true); this.fixed = null; } const j = this.hooks.get(hand); if (j) { world.physics.removeImpulseJoint(j, true); this.hooks.delete(hand); } }
  fling(v) { for (const p of this.parts) p.body?.setLinvel(v, true); }

  // In a hand, or about to stand up: turned joint by joint into its own stance, so nothing can whip or fold. Otherwise a real ragdoll: joints swing freely up to BEND and do not twist.
  before_step() {
    const F = this.fixed, alive = !!this.rising || !!F, dt = world.physics.timestep; this.top = .02 + Math.max(0, ...this.parts.map(p => p.body ? V().copy(p.body.linvel()).add(V(0, -9.81 * dt, 0)).length() : 0));
    for (const p of this.parts) if (p.body) {
      if (p.locked !== alive) { if (!alive && p === this.parts[TRUNK]) this.topple = true; p.locked = alive; p.body.lockRotations(alive, true); }
      const v = V().copy(p.body.linvel()); if (this.holders && v.length() > 9) p.body.setLinvel(v.setLength(9), true);
    }
    if (F) {      // comes along softly at first, and is still in the hand a moment later
      F.held += dt;
      const stand = F.q.clone().multiply(rest.turn[F.i].clone().invert()), q = this.parts.map((p, i) => i === F.i ? F.q : p.q.clone().slerp(stand.clone().multiply(rest.turn[i]), 1 - Math.exp(-30 * (1 + (F.held * 8) ** 2) * dt))), at = this.chain(q);
      this.parts.forEach((p, i) => { if (!p.body || i === F.i || !at[i]) return; p.body.setRotation(q[i], true); p.body.setLinvel(at[i].sub(p.body.translation()).divideScalar(dt).clampLength(0, 12), true); }); return;      // by speed, so walls still stop it
    }
    if (alive) {
      const ahead = V(0, 0, 1).applyQuaternion(this.rootPose().r).setY(0), v = V().copy(this.parts[TRUNK].body?.linvel() || V()).setY(0).multiplyScalar(-.05).clampLength(0, .15), n = v.length(), stand = turnY(ahead.length() > .1 ? Math.atan2(ahead.x, ahead.z) : 0);
      if (n > .01) stand.premultiply(Q().setFromAxisAngle(V(v.z, 0, -v.x).divideScalar(n), n)); const q = this.parts.map((p, i) => p.q.clone().slerp(stand.clone().multiply(rest.turn[i]), 1 - Math.exp(-30 * this.rising * dt))), at = this.chain(q); this.parts.forEach((p, i) => { if (!p.body) return; p.body.setRotation(q[i], true); if (i && at[i]) p.body.setLinvel(at[i].sub(p.body.translation()).divideScalar(dt).clampLength(0, 12), true); }); return;
    }
    if (this.topple && this.parts[TRUNK].body) { this.topple = false; const b = this.parts[TRUNK].body, v = V().copy(b.linvel()).setY(0), way = v.length() > .3 ? v : V(0, 0, -1).applyQuaternion(this.rootPose().r).setY(0); b.setAngvel(V(way.z, 0, -way.x).setLength(clamp(v.length(), 2.5, 5)), true); }      // it goes over the way it was moving, never balances
    this.parts.forEach((p, i) => {
      if (!p.body) return; const up = this.parts[joined[i]], w = V().copy(p.body.angvel());
      if (up?.body) {
        const off = p.q.clone().multiply(up.q.clone().multiply(rest.turn[joined[i]].clone().invert()).multiply(rest.turn[i]).invert()); if (off.w < 0) off.set(-off.x, -off.y, -off.z, -off.w); const axis = V(off.x, off.y, off.z), along = UP.clone().applyQuaternion(p.q), twist = 2 * Math.atan2(axis.dot(along), off.w), over = 2 * Math.acos(clamp(off.w, -1, 1)) - BEND[i], with_ = V().copy(up.body.angvel());
        w.lerp(with_, 1 - Math.exp(-2 * dt)); w.addScaledVector(along, -(w.clone().sub(with_).dot(along) + clamp(twist * 12, -8, 8)) * .5); if (over > 0) { axis.normalize(); const out = w.clone().sub(with_).dot(axis), back = -Math.min(8, over * 12); if (out > back) w.addScaledVector(axis, (back - out) * .85); }
      }
      const v = V().copy(p.body.linvel()), fast = v.length(); if (i && fast > 1) w.add(this.point(i).sub(p.p).normalize().cross(v.clampLength(0, 8)).multiplyScalar(-6 * dt));      // limbs trail behind in the air
      if (fast < .6) w.multiplyScalar(Math.exp(-8 * dt));      // and nothing rolls on for ever
      p.body.setAngvel(w.clampLength(0, 12), true);
    });
  }
  after_step(dt) {
    const main = this.parts.find(p => p.body); if (!main) return;
    if (!this.holders) for (const p of this.parts) if (p.body) { const v = V().copy(p.body.linvel()); if (v.length() > this.top) p.body.setLinvel(v.setLength(this.top), true); }      // let go inside a floor it would be shot out: nothing limp speeds up by itself
    for (const p of this.parts) if (p.body) { if (!this.holders) world.stop(p.body, p.p); p.p.copy(p.body.translation()); p.q.copy(p.body.rotation()); }
    if (this.fixed || this.rising) this.chain(this.parts.map(p => p.q)).forEach((at, i) => at && this.parts[i].p.copy(at)); this.show();      // drawn in one piece, also while a wall holds some of it back
    const v = V().copy(main.body.linvel()), hard = this.before.length() - v.length(); this.quiet -= dt;       // lands: louder the harder it hits
    if (hard > 1 && this.quiet < 0 && !this.holders) { this.quiet = .15; const h = clamp((hard - 1) / 7, 0, 1); sfx.play('Flop', main.p, (.2 + .8 * h) * (this.has(TRUNK) ? 1 : .75), 1.08 - .14 * h); if (this.bloody && hard > 2) gore.stain(main.p, this.before, .6, .25 + .45 * h); }
    this.before.copy(v); this.lying = v.lengthSq() > .3 || this.holders ? 0 : this.lying + dt; if (this.bloody && this.lying > .35) { this.bloody = false; gore.puddle(this.point(this.parts.indexOf(main)), this.has(TRUNK) ? 1.3 : .7); }
  }

  wide(w) { for (const n of ['Sheep_Body', 'Sheep_Strap']) this.root.getObjectByName(n).traverse(o => { if (o.morphTargetInfluences) o.morphTargetInfluences[0] = w / WIDEST; }); }
  // Where everything goes, from the sheep's root, while it hangs between two hands. cut: what is being pulled off, or TRUNK for a split down the middle. longer: metres of stretch, at the same thickness.
  layout(cut, longer, toMaw) {
    const wide = cut === TRUNK ? Math.min(WIDEST, longer * .6) : 0, p = [rest.at[0].clone(), rest.at[1].clone().addScaledVector(UP, cut === HEAD ? longer : 0)], q = [rest.turn[0].clone(), rest.turn[1].clone()], long = [];
    for (const f of [ARML, ARMR]) {
      const u = f - 1, side = Math.sign(rest.at[u].x), more = cut === f ? longer : 0, upper = rest.at[f].distanceTo(rest.at[u]), way = (cut === f || cut === TRUNK ? V(side * .85, .05, toMaw * .45) : V(side * .5, -.85, toMaw * .1)).normalize(), dir = (a, b) => b.clone().sub(a).normalize();
      p[u] = rest.at[u].clone(); p[u].x += side * wide; p[f] = p[u].clone().addScaledVector(way, upper + more); q[u] = Q().setFromUnitVectors(dir(rest.at[u], rest.at[f]), way).multiply(rest.turn[u]); q[f] = Q().setFromUnitVectors(dir(rest.at[f], rest.wrist[f]), way).multiply(rest.turn[f]); long[u] = 1 + more / upper;
    }
    return { p, q, long, wide };
  }
  // The place on that layout where a hand holds. side: which half it pulls when the sheep is split
  held(lay, part, cut, longer, side) { const h = this.parts[part].center.clone().applyQuaternion(lay.q[part]).add(lay.p[part]); if (cut === TRUNK && part === TRUNK) h.x += side * (.2 + longer * .6); return h; }
  pose(lay, root, face, cut, ease) {
    this.wide(lay.wide); this.root.getObjectByName('Neck_Stretch').visible = cut === HEAD;
    this.parts.forEach((b, i) => { if (!b.on) return; b.p.lerp(lay.p[i].clone().applyQuaternion(face).add(root), ease); b.q.slerp(face.clone().multiply(lay.q[i]), ease); if (lay.long[i]) b.bone.scale.set(1, lay.long[i], 1); });   // the bones run along their own Y
    this.show();
  }

  copy() {
    const l = new Limp(clone(this.root), null), b = bonesOf(l.root); scene.add(l.root);
    l.parts = this.parts.map((p, i) => ({ on: p.on, bone: b[names[i]], p: p.p.clone(), q: p.q.clone(), shapes: p.shapes.map(s => ({ ...s })), center: p.center.clone() })); return l;
  }
  // Cuts this part off into a limp of its own. Both are still until wake()
  split(i) { this.drop(); const c = this.copy(); c.only(x => x === i); this.only(x => x !== i); return c; }
  // Down the middle: this keeps the left half, the copy gets the right one
  halve() { this.drop(); const c = this.copy(); this.only(i => i === 0 || i === 2 || i === 3); c.only(i => i === 0 || i === 4 || i === 5); this.half(1); c.half(-1); return c; }
  half(s) {
    const t = this.parts[TRUNK], out = V(s, 0, 0).applyQuaternion(this.rootPose().r), inside = out.clone().applyQuaternion(t.q.clone().invert());
    for (const c of t.shapes) { c.r *= .6; c.from = c.from.clone().addScaledVector(inside, .1); c.to = c.to.clone().addScaledVector(inside, .1); } t.center.addScaledVector(inside, .12); for (const p of this.parts) if (p.on) p.p.addScaledVector(out, .1); this.show();
  }
  only(keep) {
    this.parts.forEach((p, i) => { p.on &&= keep(i); }); this.show(); this.root.updateMatrixWorld(true);
    for (const f of [ARML, ARMR]) {                       // both pieces share the skin around the elbow, so the bone of the missing one rides along
      if (this.has(f) === this.has(f - 1)) continue; const on = this.has(f) ? f : f - 1, off = this.has(f) ? f - 1 : f, a = this.parts[on], b = this.parts[off].bone, back = a.q.clone().multiply(rest.turn[on].clone().invert());
      a.bone.scale.setScalar(1); this.root.add(b); b.position.copy(rest.at[off]).sub(rest.at[on]).applyQuaternion(back).add(a.p); b.quaternion.copy(back).multiply(rest.turn[off]); b.scale.setScalar(1); this.root.updateMatrixWorld(true); a.bone.attach(b);
    }
    dress(this.root, i => this.has(i));
  }
}
