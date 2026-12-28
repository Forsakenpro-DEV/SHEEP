// MARROW's bone spears. One grows out of the back of each wrist. The other hand pulls it out, and an arm swing throws it.
// Full strength for 8 m, harmless from 11. A spear never catches a sheep: it slows it for a few seconds, or until someone pulls it out.
import * as THREE from 'three';
import { V, Q, UP, clamp } from './world.js';
import { at, facing } from './arms.js';
import { TRUNK, HEAD, ARML, ARMR } from './limp.js';
import * as gore from './gore.js';
import * as sfx from './sfx.js';

export const GROW = 4, STRONG = 8, SPENT = 11, SLOW = 3;
const LONG = .78, THROW = 1.5, FASTEST = 15, FALL = 3.2, LIES = 8, THICK = { [TRUNK]: .32, [HEAD]: .22, [ARML]: .16, [ARMR]: .16 };
export const power = far => clamp((SPENT - far) / (SPENT - STRONG), 0, 1);

// Along +Y: a wet root, a crooked shaft with knuckles in it, a split point
function shape() {
  const rings = [[0, .010], [.03, .021], [.07, .017], [.16, .0135], [.27, .0125], [.31, .0175], [.35, .0125], [.47, .0115], [.55, .0150], [.59, .0105], [.70, .0065], [LONG, 0]], n = 6, p = [], c = [], bone = new THREE.Color(0xd9c8b6), blood = new THREE.Color(0x7c1a24);
  const ring = ([y, r], i) => Array.from({ length: n }, (_, k) => { const a = (k + i * .3) / n * Math.PI * 2; return V(Math.cos(a) * r + .010 * Math.sin(y * 9), y, Math.sin(a) * r + .006 * Math.sin(y * 14 + 1)); });
  for (let i = 0; i + 1 < rings.length; i++) { const a = ring(rings[i], i), b = ring(rings[i + 1], i + 1); for (let k = 0; k < n; k++) { const m = (k + 1) % n; for (const v of [a[k], b[k], a[m], a[m], b[k], b[m]]) { p.push(v.x, v.y, v.z); const q = bone.clone().lerp(blood, clamp(1.15 - v.y / .15, 0, 1) + (v.y > .6 ? .35 : 0)); c.push(q.r, q.g, q.b); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}

export class Spears {
  constructor(world, scene, player) {
    Object.assign(this, { world, scene, player, geometry: shape(), material: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), loose: [], hands: [-1, 1].map(side => ({ side, grown: 0, held: null, down: false, was: [], bud: null })) });
    for (const h of this.hands) { h.bud = this.mesh(); h.bud.visible = false; }
  }
  mesh() { const m = new THREE.Mesh(this.geometry, this.material); m.frustumCulled = false; this.scene.add(m); return m; }
  get armed() { return this.player.who === 'marrow'; }
  // Along the back of the forearm and away from it, so it never gets between the hand and the floor
  bud(h) { const a = this.player.body.sides[h.side < 0 ? 0 : 1], w = at(a.hand), up = at(a.fore).sub(w).normalize(), out = V(0, 1, 0).applyQuaternion(facing(a.hand).multiply(a.basis.clone().invert())); return { from: w.addScaledVector(out, .02 * this.player.size).addScaledVector(up, .05), dir: up.multiplyScalar(.86).addScaledVector(out, .5).normalize() }; }
  put(m, from, dir, size) { m.position.copy(from); m.quaternion.setFromUnitVectors(UP, dir); m.scale.setScalar(size); }
  along(m, p) { const d = V(0, 1, 0).applyQuaternion(m.quaternion), n = LONG * m.scale.y; return p.distanceTo(m.position.clone().addScaledVector(d, clamp(p.clone().sub(m.position).dot(d), 0, n))); }

  // What a hand with this palm could take: a grown spear on the other wrist, one that sticks in a sheep, one on the floor
  reach(h, palm, far) {
    const o = this.hands[h.side < 0 ? 1 : 0]; if (this.armed && o.grown >= 1 && this.along(o.bud, palm) < far) return { wrist: o };
    let best = null; for (const s of this.loose) if (!s.flying) { const d = this.along(s.mesh, palm); if (d < far) { far = d; best = { spear: s }; } } return best;
  }
  take(h, f) {
    let s = f.spear; if (f.wrist) { f.wrist.grown = 0; f.wrist.bud.visible = false; s = { mesh: this.mesh() }; sfx.play('Tear', f.wrist.bud.position, .10, 2.1); this.player.buzz(f.wrist, .7, 90); } else { this.loose.splice(this.loose.indexOf(s), 1); this.free(s); }
    h.held = s; h.was = []; this.player.buzz(h, .5, 60);
  }
  free(s) { if (!s.sheep) return; s.sheep.slow = 0; gore.stain(s.mesh.position, V(0, -1, 0), 2, .25); sfx.play('Guts', s.mesh.position, .25, 1.3); s.sheep = null; }
  // VR: true while this hand is busy with a spear, so it grabs nothing else
  grip(i, palm, aim, squeeze, busy) {
    const h = this.hands[i]; if (!palm) { if (h.held) this.letGo(h); h.down = false; return false; }
    const on = squeeze > (h.down ? .25 : .4); if (h.held) { h.was.push(palm.clone()); if (h.was.length > 7) h.was.shift(); this.put(h.held.mesh, palm.clone().addScaledVector(aim, -.36 * LONG * this.player.size), aim, this.player.size); if (!on) this.letGo(h); }
    else if (on && !h.down && !busy) { const f = this.reach(h, palm, .17 * this.player.size); if (f) this.take(h, f); }
    h.down = on; return !!h.held;
  }
  letGo(h, v) {
    const s = h.held, n = h.was.length; h.held = null; if (!this.player.vr) s.mesh.position.copy(this.player.eye).addScaledVector(this.player.look, .2);      // with a mouse it flies from the middle of the view, so it goes where you aim
    v ??= n > 3 ? h.was[n - 1].clone().sub(h.was[n - 4]).divideScalar(3 * this.dt) : V(); v.multiplyScalar(THROW).clampLength(0, FASTEST); const hard = v.length() > 3.5 && this.armed;
    Object.assign(s, { flying: true, from: s.mesh.position.clone(), v, hard, age: 0, sheep: null }); this.loose.push(s); if (hard) sfx.play('Swing', s.from, .12, 1.5);
  }
  // Mouse: E pulls one out, a click throws it where you look. E next to one that sticks in a sheep pulls that out
  key() {
    const h = this.hands.find(h => h.held); if (h) return this.letGo(h, V()); const { eye, look } = this.player, near = this.loose.find(s => !s.flying && [.6, 1.2, 1.8, 2.4].some(d => this.along(s.mesh, eye.clone().addScaledVector(look, d)) < .3)), wrist = this.armed && this.hands.find(h => h.grown >= 1);
    if (near) this.take(this.hands[1], { spear: near }); else if (wrist) this.take(this.hands[wrist.side < 0 ? 1 : 0], { wrist });
  }
  get holding() { return this.hands.find(h => h.held); }
  clear() { for (const h of this.hands) { h.grown = 0; h.bud.visible = false; h.held?.mesh.removeFromParent(); h.held = null; } }      // turned into someone else

  update(dt, dummies) {
    this.dt = dt; const k = this.player.size;
    for (const h of this.hands) {
      if (this.armed && !h.held) { const was = h.grown; h.grown = Math.min(1, h.grown + dt / GROW); if (was < .02 && h.grown >= .02 || was < .6 && h.grown >= .6) sfx.play('Impact', h.bud.position, .05, 2.4); if (was < 1 && h.grown === 1) this.player.buzz(h, .35, 40); }
      h.bud.visible = this.armed && h.grown > .02; if (h.bud.visible) { const { from, dir } = this.bud(h); this.put(h.bud, from, dir, k); h.bud.scale.set(k * (.5 + .5 * h.grown), k * h.grown, k * (.5 + .5 * h.grown)); }
      if (h.held && !this.player.vr) { const a = this.player.look, p = this.player.eye.clone().add(V(h.side * .28, -.2, 0).applyQuaternion(Q().setFromAxisAngle(UP, this.player.yaw))).addScaledVector(a, .25); this.put(h.held.mesh, p, a, k); }
    }
    this.loose = this.loose.filter(s => (s.flying ? this.fly(s, dt, dummies) : this.stay(s, dt)) || (s.mesh.removeFromParent(), false));
  }
  fly(s, dt, dummies) {
    const m = s.mesh, n = LONG * m.scale.y, far = m.position.distanceTo(s.from) + n, p = power(far); s.v.y -= (s.hard && far < STRONG ? FALL : 14) * dt; if (far > SPENT) { s.v.x *= Math.exp(-3 * dt); s.v.z *= Math.exp(-3 * dt); }
    const dir = s.v.clone().normalize(); if (s.hard) m.quaternion.slerp(Q().setFromUnitVectors(UP, dir), 1 - Math.exp(-18 * dt)); const point = V(0, 1, 0).applyQuaternion(m.quaternion), tip = m.position.clone().addScaledVector(point, n), step = s.v.length() * dt;
    if (s.hard && p > 0) for (const d of dummies) {
      if (d.caught || d.limp) continue;
      for (const i of [HEAD, TRUNK, ARML, ARMR]) { if (!d.has[i]) continue; const c = d.point(i), t = clamp(c.clone().sub(tip).dot(dir), 0, step), q = tip.clone().addScaledVector(dir, t); if (c.distanceTo(q) < THICK[i]) return this.hit(s, d, i, c.lerp(q, .45), point, p); }
    }
    const h = this.world.ray(tip.clone().addScaledVector(dir, -.15), dir, step + .15); m.position.addScaledVector(s.v, dt);
    if (h) { s.flying = false; s.age = 0; if (s.hard && p > 0) m.position.copy(h.point).addScaledVector(point, -n + .07); else { const flat = point.clone().addScaledVector(h.normal, -point.dot(h.normal)); if (flat.length() < .1) flat.set(1, 0, 0).addScaledVector(h.normal, -h.normal.x); this.put(m, h.point.clone().addScaledVector(h.normal, .02), flat.normalize(), m.scale.y); if (h.normal.y < .5) { s.flying = true; s.hard = false; s.v.copy(h.normal); } } sfx.play('Impact', h.point, s.hard ? .16 : .06, 1.9); }
    return m.position.y > -5 && (s.age += dt) < 12;
  }
  hit(s, d, i, spot, point, p) {
    s.flying = false; s.age = 0; s.sheep = d; d.slow = SLOW * p; const b = d.arms.bones, bone = i === HEAD ? b.Head : i === TRUNK ? b.Chest : i === ARML ? b.ForearmL : b.ForearmR; s.bone = bone; s.mesh.position.copy(spot).addScaledVector(point, -LONG * s.mesh.scale.y * .86); s.mesh.updateMatrixWorld(true); bone.updateWorldMatrix(true, false);
    s.stuck = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(s.mesh.matrixWorld); gore.stain(spot, V(0, -1, 0), 2, .3); sfx.play('Splat', spot, .5, 1.3); this.hits = (this.hits || 0) + 1; return true;
  }
  stay(s, dt) {
    if (s.sheep) { const d = s.sheep; if (d.gone || d.caught || d.limp) { s.sheep = null; Object.assign(s, { flying: true, hard: false, from: s.mesh.position.clone(), v: V(), age: 0 }); return !d.gone; } if (d.slow > 0) { s.bone.updateWorldMatrix(true, false); const x = V(); s.mesh.matrix.multiplyMatrices(s.bone.matrixWorld, s.stuck).decompose(s.mesh.position, s.mesh.quaternion, x); return true; } this.free(s); Object.assign(s, { flying: true, hard: false, from: s.mesh.position.clone(), v: V(), age: 0 }); return true; }      // it has worked itself out
    return (s.age += dt) < LIES;
  }
}
