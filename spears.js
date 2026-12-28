// A grown one points forward from under the wrist, and is a climbing spike: stabbed into a surface by a squeezing hand it holds until that hand opens.
// MARROW's bone spears. Squeezing an empty hand grows one under that wrist. The other hand pulls it out, and an arm swing throws it. Each one is good for one throw.
// A throw that is nearly right bends a little towards the sheep. Full strength for 8 m, harmless from 11. Stabbed with one that is still in the wrist, a sheep stays on it until that hand opens. A thrown spear never catches a sheep: it slows it for a few seconds, or until someone pulls it out.
import * as THREE from 'three';
import { V, Q, UP, clamp } from './world.js';
import { at, facing } from './arms.js';
import { TRUNK, HEAD, ARML, ARMR } from './limp.js';
import * as gore from './gore.js';
import * as sfx from './sfx.js';

export const GROW = 4, STRONG = 8, SPENT = 11, SLOW = 3;
const LONG = .78, THROW = 1.5, FASTEST = 15, FALL = 3.2, LIES = 8, NEAR = .21, BEND = .105, DEEP = .12, THICK = { [TRUNK]: .32, [HEAD]: .22, [ARML]: .16, [ARMR]: .16 };
export const power = far => clamp((SPENT - far) / (SPENT - STRONG), 0, 1);

// Along +Y: a wet root, a crooked shaft with knuckles in it, a split point
function shape() {
  const rings = [[0, .010], [.03, .021], [.07, .017], [.16, .0135], [.27, .0125], [.31, .0175], [.35, .0125], [.47, .0115], [.55, .0150], [.59, .0105], [.70, .0065], [LONG, 0]], n = 6, p = [], c = [], bone = new THREE.Color(0xd9c8b6), blood = new THREE.Color(0x7c1a24);
  const ring = ([y, r], i) => Array.from({ length: n }, (_, k) => { const a = (k + i * .3) / n * Math.PI * 2; return V(Math.cos(a) * r + .010 * Math.sin(y * 9), y, Math.sin(a) * r + .006 * Math.sin(y * 14 + 1)); });
  for (let i = 0; i + 1 < rings.length; i++) { const a = ring(rings[i], i), b = ring(rings[i + 1], i + 1); for (let k = 0; k < n; k++) { const m = (k + 1) % n; for (const v of [a[k], b[k], a[m], a[m], b[k], b[m]]) { p.push(v.x, v.y, v.z); const q = bone.clone().lerp(blood, clamp(1.15 - v.y / .15, 0, 1) + (v.y > .6 ? .35 : 0)); c.push(q.r, q.g, q.b); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}

const STICKS = { [TRUNK]: 'Chest', [HEAD]: 'Head', [ARML]: 'ForearmL', [ARMR]: 'ForearmR' };

export class Spears {
  constructor(world, scene, player) {
    Object.assign(this, { world, scene, player, geometry: shape(), material: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), loose: [], hands: [-1, 1].map(side => ({ side, grown: 0, grow: false, held: null, pin: null, in: null, last: null, down: false, was: [], bud: null })) });
    for (const h of this.hands) { h.bud = this.mesh(); h.bud.visible = false; }
  }
  mesh() { const m = new THREE.Mesh(this.geometry, this.material); m.frustumCulled = false; this.scene.add(m); return m; }
  get armed() { return this.player.who === 'marrow'; }
  // It is rooted inside the forearm and comes out of the inner side of the wrist, forward past the palm and the fingers
  spike(fingers, back) { return fingers.clone().addScaledVector(back, -.24).normalize(); }
  root(wrist, fingers, back, k) { return wrist.clone().addScaledVector(fingers, -.12 * k).addScaledVector(back, -.028 * k); }
  bud(h, a = this.player.body.sides[h.side < 0 ? 0 : 1], k = this.player.size) { const turn = facing(a.hand).multiply(a.basis.clone().invert()), back = V(0, 1, 0).applyQuaternion(turn); const fingers = V(0, 0, 1).applyQuaternion(turn); return { from: this.root(at(a.hand), fingers, back, k), dir: this.spike(fingers, back) }; }
  // VR: does this hand hang on its spear? It goes in by stabbing with a squeezed hand, or by squeezing when it is already in something
  stab(h, i, palm, fingers, back, fresh) {
    const k = this.player.size, dir = this.spike(fingers, back), from = this.root(palm.clone().addScaledVector(fingers, -this.player.body.sides[i].palm * k), fingers, back, k), n = LONG * k, into = h.last ? palm.clone().sub(h.last).dot(dir) / this.dt : 0; h.last = palm.clone();
    if (into > 1) { let part, on; const d = (this.dummies || []).find(d => !d.caught && !d.limp && [TRUNK, HEAD, ARML, ARMR].some(p => { if (!d.has[p]) return false; const c = d.point(p), far = clamp(c.clone().sub(from).dot(dir), 0, n), q = from.clone().addScaledVector(dir, far); part = p; on = from.clone().addScaledVector(dir, clamp(far, n * .4, n * .85)); return c.distanceTo(q) < THICK[p]; })); if (d && d !== h.in) { d.slow = SLOW; this.on?.stab(d); const spot = d.point(TRUNK); gore.stain(spot, V(0, -1, 0), 2, .3); sfx.play('Splat', spot, .4, 1.3); this.player.buzz(h, .8, 80); if (h.down) { h.in = h.last = null; this.impale?.(i, d, part, on); return; } } h.in = d; } else if (into < -.5) h.in = null;
    if (h.pin || !h.down || !(fresh || into > .7)) return; const hit = this.world.ray(from, dir, n - DEEP * k); if (!hit) return;
    h.pin = palm.clone(); this.put(h.bud, from, dir, k); this.stick(h, hit.point);
  }
  stick(h, p) { sfx.play('Impact', p, .12, 1.6); this.player.buzz(h, .7, 60); this.sticks = (this.sticks || 0) + 1; }
  put(m, from, dir, size) { m.position.copy(from); m.quaternion.setFromUnitVectors(UP, dir); m.scale.setScalar(size); }
  // In a fist: the shaft lies across the palm under the closed fingers, and the point comes out on the thumb's side
  carry(h, palm, fingers, back) { const k = this.player.size, aim = V().crossVectors(back, fingers).multiplyScalar(h.side).normalize(); this.put(h.held.mesh, palm.clone().addScaledVector(back, -.022 * k).addScaledVector(aim, -.4 * LONG * k), aim, k); }
  along(m, p) { const d = V(0, 1, 0).applyQuaternion(m.quaternion), n = LONG * m.scale.y; return p.distanceTo(m.position.clone().addScaledVector(d, clamp(p.clone().sub(m.position).dot(d), 0, n))); }

  // What a hand with this palm could take: a grown spear on the other wrist, or one that sticks in a sheep. Not one that has been thrown and lies around
  reach(h, palm, far) {
    const o = this.hands[h.side < 0 ? 1 : 0]; if (this.armed && o.grown >= 1 && !o.pin && this.along(o.bud, palm) < far) return { wrist: o };
    let best = null; for (const s of this.loose) if (s.sheep) { const d = this.along(s.mesh, palm); if (d < far) { far = d; best = { spear: s }; } } return best;
  }
  take(h, f) {
    let s = f.spear; if (f.wrist) { f.wrist.grown = 0; f.wrist.bud.visible = false; s = { mesh: this.mesh() }; sfx.play('Tear', f.wrist.bud.position, .10, 2.1); this.player.buzz(f.wrist, .7, 90); } else { this.loose.splice(this.loose.indexOf(s), 1); this.on?.pull(s); this.free(s); }
    h.held = s; h.was = []; this.player.buzz(h, .5, 60);
  }
  free(s) { if (!s.sheep) return; s.sheep.slow = 0; gore.stain(s.mesh.position, V(0, -1, 0), 2, .25); sfx.play('Guts', s.mesh.position, .25, 1.3); s.sheep = null; }
  // VR: true while this hand is busy with a spear, so it grabs nothing else
  grip(i, palm, fingers, back, squeeze, busy) {
    const h = this.hands[i]; h.grow = false; if (!palm) { if (h.held) this.letGo(h); h.down = false; h.pin = h.last = null; return false; }
    const on = squeeze > (h.down ? .25 : .4); if (h.held) { h.was.push(palm.clone()); if (h.was.length > 7) h.was.shift(); this.carry(h, palm, fingers, back); if (!on) this.letGo(h); }
    else if (on && !h.down && !busy) { const f = this.reach(h, palm, .17 * this.player.size); if (f) this.take(h, f); }
    const fresh = on && !h.down; h.down = on; h.grow = on && !h.held && !busy; if (!on || h.grown < 1) h.pin = null; if (this.armed && h.grown >= 1 && !h.held && !busy) this.stab(h, i, palm, fingers, back, fresh); return !!(h.held || h.pin);
  }
  letGo(h, v) {
    const s = h.held, n = h.was.length; h.held = null; if (!this.player.vr) s.mesh.position.copy(this.player.eye).addScaledVector(this.player.look, .2);      // with a mouse it flies from the middle of the view, so it goes where you aim
    v ??= n > 3 ? h.was[n - 1].clone().sub(h.was[n - 4]).divideScalar(3 * this.dt) : V(); v.multiplyScalar(THROW).clampLength(0, FASTEST); const hard = v.length() > 3.5 && this.armed && !s.used; if (hard) this.assist(s.mesh.position, v); s.used = true;
    Object.assign(s, { flying: true, from: s.mesh.position.clone(), v, hard, age: 0, sheep: null }); this.loose.push(s); s.id = Math.random().toString(36).slice(2, 10); s.ghost = false; this.on?.throw(s); if (hard) sfx.play('Swing', s.from, .12, 1.5);
  }
  // Spears of the others: how one flies, where it sticks, and that it is gone
  ghost(id, a) { const m = this.mesh(), v = V(a[7], a[8], a[9]).clampLength(0, FASTEST); m.position.set(a[0], a[1], a[2]); m.quaternion.set(a[3], a[4], a[5], a[6]).normalize(); m.scale.setScalar(clamp(a[10], .5, 2)); this.loose.push({ id, mesh: m, flying: true, from: m.position.clone(), v, hard: v.length() > 3.5, age: 0, sheep: null, used: true, ghost: true }); sfx.play('Swing', m.position, .12, 1.5); }
  stuck(id, d, i, at, slow) { let s = this.loose.find(s => s.id === id); if (!s) this.loose.push(s = { id, mesh: this.mesh(), v: V(), used: true, ghost: true }); if (!STICKS[i]) return; Object.assign(s, { flying: false, age: 0, sheep: d, bone: d.arms.bones[STICKS[i]], stuck: new THREE.Matrix4().fromArray(at) }); d.slow = slow; const p = d.point(i); gore.stain(p, V(0, -1, 0), 2, .3); sfx.play('Splat', p, .5, 1.3); }
  gone(id) { const s = this.loose.find(s => s.id === id); if (s) { this.loose.splice(this.loose.indexOf(s), 1); if (s.sheep) s.sheep.slow = 0; s.mesh.removeFromParent(); } }
  // Turns the throw at most BEND towards the sheep nearest its path, and only if it was within NEAR of it
  assist(from, v) {
    const speed = v.length(), dir = v.clone().normalize(); let best = NEAR, to = null;
    for (const d of this.dummies || []) if (!d.caught && !d.limp) { const p = d.point(TRUNK), t = p.distanceTo(from) / speed; if (t * speed > SPENT || this.world.blocked(from, p)) continue; p.addScaledVector(d.heading, d.arms.velocity.length() * t).addScaledVector(UP, FALL * t * t / 2); const w = p.sub(from).normalize(), a = w.angleTo(dir); if (a < best) { best = a; to = w; } }
    if (to) v.copy(dir.lerp(to, Math.min(1, BEND / Math.max(best, 1e-4))).setLength(speed));
  }
  // Mouse: holding E grows them, then E pulls one out and a click throws it where you look. E next to one that sticks in a sheep pulls that out
  key() {
    const h = this.hands.find(h => h.held); if (h) return this.letGo(h, V()); const { eye, look } = this.player, near = this.loose.find(s => s.sheep && [.6, 1.2, 1.8, 2.4].some(d => this.along(s.mesh, eye.clone().addScaledVector(look, d)) < .3)), wrist = this.armed && this.hands.find(h => h.grown >= 1);
    if (near) this.take(this.hands[1], { spear: near }); else if (wrist) this.take(this.hands[wrist.side < 0 ? 1 : 0], { wrist });
  }
  get holding() { return this.hands.find(h => h.held); }
  wipe() { for (const s of this.loose.splice(0)) s.mesh.removeFromParent(); }
  clear() { for (const h of this.hands) { h.grown = 0; h.pin = h.in = h.last = null; h.bud.visible = false; h.held?.mesh.removeFromParent(); h.held = null; } }      // turned into someone else

  update(dt, dummies) {
    this.dt = dt; this.dummies = dummies; const k = this.player.size;
    for (const h of this.hands) {
      if (this.armed && h.grow && h.grown < 1) { const was = h.grown; h.grown = Math.min(1, h.grown + dt / GROW); if (was < .02 && h.grown >= .02 || was < .6 && h.grown >= .6) sfx.play('Impact', h.bud.position, .05, 2.4); if (was < 1 && h.grown === 1) this.player.buzz(h, .35, 40); }
      h.bud.visible = this.armed && h.grown > .02; if (h.bud.visible && !h.pin) { const { from, dir } = this.bud(h); this.put(h.bud, from, dir, k); h.bud.scale.set(k * (.5 + .5 * h.grown), k * h.grown, k * (.5 + .5 * h.grown)); }
    }
    this.loose = this.loose.filter(s => (s.flying ? this.fly(s, dt, dummies) : this.stay(s, dt)) || (s.mesh.removeFromParent(), false));
  }
  fly(s, dt, dummies) {
    const m = s.mesh, n = LONG * m.scale.y, far = m.position.distanceTo(s.from) + n, p = power(far); s.v.y -= (s.hard && far < STRONG ? FALL : 14) * dt; if (far > SPENT) { s.v.x *= Math.exp(-3 * dt); s.v.z *= Math.exp(-3 * dt); }
    const dir = s.v.clone().normalize(); if (s.hard) m.quaternion.slerp(Q().setFromUnitVectors(UP, dir), 1 - Math.exp(-18 * dt)); const point = V(0, 1, 0).applyQuaternion(m.quaternion), tip = m.position.clone().addScaledVector(point, n), step = s.v.length() * dt;
    if (s.hard && p > 0 && !s.ghost) for (const d of dummies) {
      if (d.caught || d.limp) continue;
      for (const i of [HEAD, TRUNK, ARML, ARMR]) { if (!d.has[i]) continue; const c = d.point(i), t = clamp(c.clone().sub(tip).dot(dir), 0, step), q = tip.clone().addScaledVector(dir, t); if (c.distanceTo(q) < THICK[i]) return this.hit(s, d, i, c.lerp(q, .45), point, p); }
    }
    const h = this.world.ray(tip.clone().addScaledVector(dir, -.15), dir, step + .15); m.position.addScaledVector(s.v, dt);
    if (h) { s.flying = false; s.age = 0; if (s.hard && p > 0) m.position.copy(h.point).addScaledVector(point, -n + .07); else { const flat = point.clone().addScaledVector(h.normal, -point.dot(h.normal)); if (flat.length() < .1) flat.set(1, 0, 0).addScaledVector(h.normal, -h.normal.x); this.put(m, h.point.clone().addScaledVector(h.normal, .02), flat.normalize(), m.scale.y); if (h.normal.y < .5) { s.flying = true; s.hard = false; s.v.copy(h.normal); } } sfx.play('Impact', h.point, s.hard ? .16 : .06, 1.9); }
    return m.position.y > -5 && (s.age += dt) < 12;
  }
  hit(s, d, i, spot, point, p) {
    s.flying = false; s.age = 0; s.sheep = d; d.slow = SLOW * p; const bone = d.arms.bones[STICKS[i]]; s.bone = bone; s.mesh.position.copy(spot).addScaledVector(point, -LONG * s.mesh.scale.y * .86); s.mesh.updateMatrixWorld(true); bone.updateWorldMatrix(true, false);
    s.stuck = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(s.mesh.matrixWorld); gore.stain(spot, V(0, -1, 0), 2, .3); sfx.play('Splat', spot, .5, 1.3); this.hits = (this.hits || 0) + 1; this.on?.hit(s, d, i); return true;
  }
  stay(s, dt) {
    if (s.sheep) { const d = s.sheep; if (d.gone || d.caught || d.limp) { s.sheep = null; Object.assign(s, { flying: true, hard: false, from: s.mesh.position.clone(), v: V(), age: 0 }); return !d.gone; } if (d.slow > 0) { s.bone.updateWorldMatrix(true, false); const x = V(); s.mesh.matrix.multiplyMatrices(s.bone.matrixWorld, s.stuck).decompose(s.mesh.position, s.mesh.quaternion, x); return true; } this.free(s); Object.assign(s, { flying: true, hard: false, from: s.mesh.position.clone(), v: V(), age: 0 }); return true; }      // it has worked itself out
    return (s.age += dt) < LIES;
  }
}
