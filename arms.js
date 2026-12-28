// Moves the arms of a character with UpperArm / Forearm / Hand bones: walking, swinging, holding on, or following a player's own hands.
import * as THREE from 'three';
import { V, Q, UP, clamp } from './world.js';

const up = Object.freeze(V(0, 1, 0)), smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const bonesOf = root => { const b = {}; root.traverse(o => { if (o.isBone) b[o.name] = o; }); return b; };   // the loader drops the dots: UpperArm.L is UpperArmL
const at = b => b.getWorldPosition(V()), facing = b => b.getWorldQuaternion(Q());
function rotate(bone, by) { const world = facing(bone).premultiply(by); bone.quaternion.copy(facing(bone.parent).invert().multiply(world)); bone.updateMatrixWorld(true); }
export function frame(fingers, back) { const f = fingers.clone().normalize(), b = back.clone().addScaledVector(f, -back.dot(f)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(b, f), b, f)); }

export class Arms {
  constructor(root, stride = .32, lift = .2) {
    this.root = root; this.stride = stride; this.lift = lift; this.velocity = V(); this.phase = 0; this.hideHead = false; root.updateMatrixWorld(true); this.bones = bonesOf(root); this.sides = [this.find('L', 1), this.find('R', -1)];
  }
  find(s, side) {
    const b = this.bones, a = { side, upper: b['UpperArm' + s], fore: b['Forearm' + s], hand: b['Hand' + s], swing: 0, grip: 0, curl: 1, last: V(), hold: null, turn: null };
    a.rest = this.root.worldToLocal(at(a.hand)); a.long = [a.fore.position.clone(), a.hand.position.clone()]; a.keep = [a.upper, a.fore, a.hand].map(x => x.quaternion.clone());
    a.fingers = Object.values(b).filter(x => /^(Index|Middle|Thumb)/.test(x.name) && x.name.endsWith(s)); a.open = a.fingers.map(x => x.quaternion.clone());
    const tip = b['Index03' + s], thumb = b['Thumb01' + s], near = c => { a.curl = c; this.curl(a, 1); a.hand.updateMatrixWorld(true); const d = at(tip).distanceTo(at(thumb)); this.curl(a, 0); return d; }; a.curl = near(1) < near(-1) ? 1 : -1;   // whichever way brings the fingertip to the thumb
    a.hand.updateMatrixWorld(true); const wrist = at(a.hand), fingers = at(b['Middle01' + s]).add(at(b['Index01' + s])).multiplyScalar(.5).sub(wrist), out = at(thumb).sub(wrist);
    a.basis = frame(fingers, side > 0 ? V().crossVectors(out, fingers) : V().crossVectors(fingers, out)).invert().multiply(facing(a.hand)); a.palm = fingers.length() * .8; return a;
  }
  // t: how far to close, 0 to 1, or a value for each of index, middle and thumb
  curl(a, t) { a.fingers.forEach((f, i) => f.quaternion.copy(a.open[i]).multiply(Q().setFromAxisAngle(V(1, 0, 0), a.curl * (t.length ? t['IMT'.indexOf(f.name[0])] : t) * (f.name.startsWith('Thumb') ? 20 : 48) * Math.PI / 180))); }
  swing(i) { this.sides[i].swing = 1; }
  update(dt, aim) {
    const flat = this.velocity.clone().setY(0), speed = flat.length(), go = clamp(speed / 1.5, 0, 1), way = speed > .001 ? flat.divideScalar(speed) : flat; this.phase += speed * dt / (this.stride * 4) * Math.PI * 2;
    if (this.bones.Neck) this.bones.Neck.scale.setScalar(this.hideHead ? .001 : 1); this.root.updateMatrixWorld(true);
    for (const a of this.sides) {
      [a.upper, a.fore, a.hand].forEach((b, i) => b.quaternion.copy(a.keep[i])); a.upper.updateMatrixWorld(true); const p = this.phase + (a.side > 0 ? Math.PI : 0);
      const target = this.root.localToWorld(V(a.rest.x * .82, a.rest.y + .02 + this.lift * go * Math.max(0, -Math.sin(p)), a.rest.z)).addScaledVector(way, this.stride * go * Math.cos(p));
      a.grip = clamp(a.grip + (a.hold ? 9 : -9) * dt, 0, 1); if (a.hold) a.last.copy(a.hold); if (a.now) a.grip = 1; if (a.grip > 0) target.lerp(a.last, smooth(a.grip));
      if (a.swing > 0 && aim) { const t = 1 - a.swing; a.swing = Math.max(0, a.swing - dt / .38); target.lerpVectors(aim.localToWorld(V(-a.side * .5, .28, -.42).lerp(V(a.side * .22, -.22, -.62), smooth(t * 1.5))), target.clone(), clamp((t - .7) / .3, 0, 1)); }
      this.solve(a, target); if (a.turn) { a.hand.quaternion.copy(facing(a.hand.parent).invert().multiply(a.turn.clone().multiply(a.basis))); a.hand.updateMatrixWorld(true); }
      this.curl(a, a.fist ?? a.grip);
    }
  }
  solve(a, target) {
    const full = k => { a.fore.position.copy(a.long[0]).multiplyScalar(k); a.hand.position.copy(a.long[1]).multiplyScalar(k); a.upper.updateMatrixWorld(true); }; full(1);
    if (a.now) { const s = at(a.upper), e = at(a.fore), most = (s.distanceTo(e) + e.distanceTo(at(a.hand))) * .985; full(clamp(s.distanceTo(target) / most, 1, 1.7)); }      // the arm gets as long as it must: the hand is always where the real one is
    const s = at(a.upper), e = at(a.fore), h = at(a.hand), n = s.distanceTo(e), m = e.distanceTo(h), to = target.clone().sub(s), d = clamp(to.length(), Math.abs(n - m) + .01, n + m - .002), dir = to.normalize();
    const bend = V(a.side * .8, .35, -.45).applyQuaternion(facing(this.root)); bend.addScaledVector(dir, -bend.dot(dir)).normalize(); const c = clamp((n * n + d * d - m * m) / (2 * n * d), -1, 1);
    const elbow = s.clone().addScaledVector(dir, n * c).addScaledVector(bend, n * Math.sqrt(1 - c * c));
    rotate(a.upper, Q().setFromUnitVectors(e.sub(s).normalize(), elbow.sub(s).normalize())); const e2 = at(a.fore), h2 = at(a.hand); rotate(a.fore, Q().setFromUnitVectors(h2.sub(e2).normalize(), s.addScaledVector(dir, d).sub(e2).normalize()));
  }
}
export { smooth, up, at, facing };
