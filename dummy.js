// Practice sheep. Goes limp in MAW's hand and gets back up when it is dropped. Losing an arm slows it down, losing both slows it more; losing its head or being split catches it.
import * as THREE from 'three';
import { clone } from './lib/SkeletonUtils.js';
import { V, Q, UP, turnY, clamp, rand } from './world.js';
import { Arms, smooth } from './arms.js';
import { Limp, TRUNK, HEAD, ARML, ARMR, isArm, dress, rest } from './limp.js';
import * as gore from './gore.js';

export const FLOAT = .17;                                             // how high the legless bodies hang above the floor
export const PENS = { fold: new THREE.Box3(V(-14.5, 3.7, -64), V(32.5, 5.7, -25)), farm: new THREE.Box3(V(-58, -3, -58), V(58, 14, 58)) }, pen = PENS.fold.clone();      // how far dummies go
const R = .28, SPHERES = [V(0, .3, 0), V(0, .67, 0)], turnTo = d => Math.atan2(d.x, d.z);

export class Dummy {
  constructor(world, scene, sheep, kind, at, yaw) {
    Object.assign(this, { world, kind, start: at.clone(), pos: at.clone(), yaw, has: Array(6).fill(true), loose: [], heading: V(), goal: V(), velocity: V(), nextGoal: 0, drip: 0, dripped: V(), still: 0, down: 0, rise: 1, riseFrom: V(), riseTurn: Q(), limp: null, caught: false, stumps: [], slow: 0, age: 0, bounds: pen });
    this.root = new THREE.Group(); this.root.add(clone(sheep)); this.arms = new Arms(this.root.children[0]); dress(this.arms.root, i => this.has[i]); scene.add(this.root); this.place();
  }
  place() { this.root.position.copy(this.pos); this.root.quaternion.copy(turnY(this.yaw)); }
  get lost() { return [ARML, ARMR].filter(i => !this.has[i]); }
  destroy() { this.stumps.forEach(gore.heal); this.root.removeFromParent(); this.limp?.destroy(); this.loose.forEach(l => l.destroy()); this.gone = true; }
  // Where a hand goes to take this part of a sheep that still stands
  point(i) { return i === TRUNK ? this.arms.root.localToWorld(V(0, .46, 0)) : i === HEAD ? this.arms.root.localToWorld(V(0, .68, .06)) : this.arms.sides[i === ARML ? 0 : 1].hand.getWorldPosition(V()); }

  spots(i) { const p = [this.point(i)]; if (isArm(i)) p.push(this.arms.sides[i === ARML ? 0 : 1].fore.getWorldPosition(V())); return p; }

  update(dt, hunter) {
    if (this.caught) return (this.age += dt) < 15;
    this.slow = Math.max(0, this.slow - dt);                            // seconds left with a spear in it
    if (this.limp) this.lie(dt); else this.stand(dt, hunter);
    const at = this.limp ? this.limp.point(TRUNK) : this.pos.clone().addScaledVector(UP, .5);
    if (this.lost.length && ((this.drip -= dt) < 0 || at.distanceTo(this.dripped) > .7)) { this.drip = 2; this.dripped.copy(at); gore.stain(at, V(0, -1, 0), 2, rand(.22, .42)); }   // a trail anyone can follow
    return true;
  }
  stand(dt, hunter) {
    this.rise = Math.min(1, this.rise + dt / .5); const t = smooth(this.rise), a = this.arms.root; a.position.lerpVectors(this.riseFrom, V(0, FLOAT, 0), t); a.quaternion.slerpQuaternions(this.riseTurn, Q(), t);
    const speed = (this.kind === 'Run' ? 4 : 1.5) * [1, .6, .4][this.lost.length] * (this.slow > 0 ? .4 : 1), want = this.rise < 1 || this.kind === 'Still' ? V() : this.kind === 'Run' ? this.flee(dt, hunter) : this.wander(dt), d = want.clone().sub(this.heading); this.heading.add(d.clampLength(0, 6 * dt));
    this.velocity.set(this.heading.x * speed, this.velocity.y - 11 * dt, this.heading.z * speed); if (this.world.move(this.pos, SPHERES, R, this.velocity.clone().multiplyScalar(dt), this.velocity) > .6) this.velocity.y = Math.max(this.velocity.y, -.5);
    for (const k of ['x', 'z']) this.pos[k] = clamp(this.pos[k], this.bounds.min[k] + .05, this.bounds.max[k] - .05);      // steering keeps it in The Pen, a slide through the doorway must not take it out
    if (this.heading.length() > .1) { const by = turnTo(this.heading) - this.yaw; this.yaw += clamp(Math.atan2(Math.sin(by), Math.cos(by)), -7.3 * dt, 7.3 * dt); }
    this.place(); this.arms.velocity.copy(this.heading).multiplyScalar(speed); this.arms.update(dt);
  }
  goLimp() { this.limp = Limp.from(this.arms.root, this, this.has, this.arms.velocity); this.root.visible = false; this.heading.set(0, 0, 0); this.velocity.set(0, 0, 0); this.bleed(this.limp.parts.map(p => p.bone)); return this.limp; }
  lie(dt) {
    this.pos.copy(this.limp.point(TRUNK)).addScaledVector(UP, -.3); if (this.limp.holders) { this.still = this.down = this.limp.rising = 0; return; }
    this.down += dt; const at = this.limp.point(TRUNK), slow = this.lay && at.distanceTo(this.lay) < .8 * dt; this.lay = at; this.still = slow ? this.still + dt : Math.max(0, this.still - dt);      // by how far it really got: wedged in something, its speed alone only shakes
    if (this.limp.rising || this.still > .5 && this.down > 1.3 || this.down > 4) { this.limp.rising = (this.limp.rising || 0) + dt; if (this.limp.rising > .45) this.getUp(); }      // lies there, pulls itself together, stands up
  }
  getUp() {
    const { p, r } = this.limp.rootPose(), hit = this.world.ray(this.limp.point(TRUNK).addScaledVector(UP, .2), V(0, -1, 0), 3), ok = hit && this.bounds.containsPoint(hit.point.clone().addScaledVector(UP, .3)), ahead = V(0, 0, 1).applyQuaternion(r).setY(0);
    if (ahead.length() > .1) this.yaw = turnTo(ahead); this.pos.copy(ok ? hit.point : this.start).addScaledVector(UP, .03); this.root.visible = true; dress(this.arms.root, i => this.has[i]);   // carried out of The Pen: back where it came from
    if (ok) { const back = turnY(-this.yaw); this.riseFrom.copy(p).sub(this.pos).applyQuaternion(back); this.riseTurn.copy(back).multiply(r); this.rise = 0; }
    this.bleed(['', '', 'UpperArmL', '', 'UpperArmR'].map(n => this.arms.bones[n])); this.limp.destroy(); this.limp = null; this.still = this.down = 0;
  }
  bleed(bones) { this.stumps.forEach(gore.heal); this.stumps = this.lost.map(f => { const d = rest.at[f].clone().sub(rest.at[f - 1]).applyQuaternion(rest.turn[f - 1].clone().invert()), n = d.length(); return gore.stump(bones[f - 1], d.normalize(), n); }); }

  // Takes this part off, or splits it in two for the trunk. Gives back the new piece.
  tear(cut, way) {
    const l = this.limp, arm = isArm(cut), last = !arm, at = arm ? l.parts[cut].p.clone() : l.point(cut), push = way.clone().multiplyScalar(.8); let piece; this.stumps.forEach(gore.heal);
    if (cut === TRUNK) { const head = l.has(HEAD) && l.split(HEAD); piece = l.halve(); if (head) { this.add(head); head.wake(V(0, 2.5, 0).addScaledVector(way, .3)); } } else piece = l.split(cut);
    piece.wake(push); l.wake(push.negate()); this.add(piece); l.bloody = true; if (arm) this.has[cut] = false; gore.tear(at, way, last);
    if (!last) { this.bleed(l.parts.map(p => p.bone)); return piece; }
    this.caught = true; this.add(l); this.limp = null; return piece;
  }
  add(l) { l.owner = null; l.bloody = true; this.loose.push(l); }

  // ---- getting around
  clear(dir, far) {
    const from = this.pos.clone().addScaledVector(UP, .5), side = V(-dir.z, 0, dir.x); let d = far;
    for (const s of [-.25, 0, .25]) { const h = this.world.ray(from.clone().addScaledVector(side, s), dir, far + .3); if (h) d = Math.min(d, h.distance - .3); }
    while (d > 0 && !this.bounds.containsPoint(from.clone().addScaledVector(dir, d))) d -= .5; return Math.max(0, d);   // never leaves The Pen
  }
  wander(dt) {
    if ((this.nextGoal -= dt) < 0 || this.clear(this.goal, .7) < .6) { this.nextGoal = rand(1.5, 4); let best = -1; for (let i = 0; i < 6; i++) { const d = V(0, 0, 1).applyAxisAngle(UP, rand(0, 6.283)), c = this.clear(d, 3) + Math.random(); if (c > best) { best = c; this.goal = d; } } }
    return this.goal;
  }
  flee(dt, hunter) {
    const away = this.pos.clone().sub(hunter).setY(0); if (away.length() > 7) return this.wander(dt).clone().multiplyScalar(.4); away.normalize();
    if ((this.nextGoal -= dt) < 0 || this.clear(this.goal, .8) < .7) { this.nextGoal = .25; let best = -9; const old = this.goal; for (let i = 0; i < 16; i++) { const d = V(0, 0, 1).applyAxisAngle(UP, i * Math.PI / 8), score = this.clear(d, 4) * .5 + d.dot(away) * 1.6 + d.dot(old) * .5; if (score > best) { best = score; this.goal = d; } } }
    return this.goal;
  }
}
