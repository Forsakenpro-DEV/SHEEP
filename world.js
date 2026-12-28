// The map as something solid, and gorilla-style arm movement. World.sweep, pushOut and Gorilla come from Lemur Jungle, on Rapier instead of a BVH.
import * as THREE from 'three';
import RAPIER from './lib/rapier.js';

export { RAPIER };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = Object.freeze(V(0, 1, 0));
export const turnY = a => Q().setFromAxisAngle(UP, a), clamp = THREE.MathUtils.clamp, rand = (a, b) => a + Math.random() * (b - a), inBall = r => V().randomDirection().multiplyScalar(r * Math.cbrt(Math.random()));
export const MAP = (1 << 16) | 2, PIECE = (2 << 16) | 1;             // collision groups: pieces only touch the map

export class World {
  static async make(buffer) {
    await RAPIER.init(); const w = new World(), [points, indices] = new Uint32Array(buffer, 0, 2);
    w.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); w.physics.numSolverIterations = 8;
    w.map = w.physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(buffer, 8, points * 3), new Uint32Array(buffer, 8 + points * 12, indices)).setCollisionGroups(MAP).setFriction(.8));
    w.physics.step(); return w;
  }
  ray(from, dir, far) {
    const h = this.map.castRayAndGetNormal(new RAPIER.Ray(from, dir), far, false); if (!h) return null;
    const normal = V(h.normal.x, h.normal.y, h.normal.z); if (normal.dot(dir) > 0) normal.negate();
    return { distance: h.toi, normal, point: V().copy(from).addScaledVector(dir, h.toi) };
  }
  // Rapier's own check for fast bodies takes 15 ms a frame against this map. One ray along the way it moved does the job.
  stop(body, from) {
    const to = V().copy(body.translation()), d = to.sub(from), n = d.length(); if (n < .02) return; const h = this.ray(from, d.divideScalar(n), n + .02); if (!h) return;
    const v = V().copy(body.linvel()), into = v.dot(h.normal); if (into < 0) v.addScaledVector(h.normal, -into); body.setTranslation(h.point.addScaledVector(h.normal, .04), true); body.setLinvel(v, true);
  }
  blocked(a, b) { const d = V().subVectors(b, a), n = d.length(); return n > .02 && !!this.ray(a, d.divideScalar(n), n - .02); }
  closest(p, max) { const h = this.map.projectPoint(p, false), q = h && V(h.point.x, h.point.y, h.point.z), distance = q ? q.distanceTo(p) : Infinity; return distance < max ? { distance, point: q } : { distance: Infinity, point: null }; }
  overlaps(p, r) { return this.closest(p, r).distance < r; }
  // Moves a sphere from a toward b; stops where it would go deeper into a surface
  sweep(a, b, r) {
    const d = V().subVectors(b, a), len = d.length(), pos = a.clone(); if (len < 1e-6) return { pos, hit: this.overlaps(a, r * 1.05) };
    const n = Math.ceil(len / (r * .4)), q = V(); let prev = this.closest(a, r * 2).distance;
    for (let i = 1; i <= n; i++) {
      const dist = this.closest(q.copy(a).addScaledVector(d, i / n), r * 2).distance;
      if (dist < r && dist < prev - 1e-5) {
        let lo = (i - 1) / n, hi = i / n;
        for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2; if (this.closest(q.copy(a).addScaledVector(d, mid), r * 2).distance < r) hi = mid; else lo = mid; }
        return { pos: pos.copy(a).addScaledVector(d, lo), hit: true };
      }
      prev = dist;
    }
    return { pos: pos.copy(b), hit: false };
  }
  depenetrate(p, r) {
    const total = V(), c = p.clone();
    for (let i = 0; i < 4; i++) { const h = this.closest(c, r); if (h.distance >= r || h.distance < 1e-6) break; const out = V().subVectors(c, h.point).setLength(r - h.distance); c.add(out); total.add(out); }
    return total;
  }
  // Keeps spheres (offsets from pos) out of walls and floors. Moves pos, stops velocity going in, returns how much of a floor it stands on.
  pushOut(pos, offsets, r, velocity) {
    let up = 0;
    for (const o of offsets) {
      const push = this.depenetrate(V().addVectors(pos, o), r); if (push.lengthSq() < 1e-10) continue;
      pos.add(push); const n = push.normalize(); up = Math.max(up, n.y); const into = velocity.dot(n); if (into < 0) velocity.addScaledVector(n, -into);
    }
    return up;
  }
}

export class Gorilla {
  constructor(world) { this.world = world; this.velocity = V(); this.hands = [0, 1].map(() => ({ pos: V(), touching: false, lost: true })); this.history = []; this.last = null; }
  reset() { this.velocity.set(0, 0, 0); this.history.length = 0; this.last = null; this.was = false; for (const h of this.hands) { h.lost = true; h.touching = false; } }
  // rig: where the tracking space is (moved). head: the head from there, in world directions. targets: where the controllers are, or null. free: hands that go through things. size: 1 for a sheep.
  tick(dt, rig, head, targets, free, size) {
    this.last ??= rig.clone(); const R = .22 * size, HAND = .07 * size, low = head.clone().addScaledVector(UP, -.56 * size), headW = V().addVectors(rig, head), push = V(), touch = [false, false]; let pushes = 0;
    targets.forEach((target, i) => {
      const h = this.hands[i]; if (!target) { h.lost = true; return; }
      const t = target.clone(), arm = V().subVectors(t, headW); if (arm.length() > 1.5 * size) t.copy(headW).addScaledVector(arm.normalize(), 1.5 * size);
      if (h.lost || free[i]) { h.pos.copy(t); h.lost = false; return; }       // just came back: no shove
      if (h.touching && this.world.overlaps(t, HAND)) { push.add(V().subVectors(h.pos, t)); pushes++; touch[i] = true; return; }   // a planted hand sticks
      const s = this.world.sweep(h.pos, t, HAND); h.pos.copy(s.pos); if (s.hit) { push.add(V().subVectors(s.pos, t)); pushes++; touch[i] = true; }
    });
    const landed = touch.map((t, i) => t && !this.hands[i].touching); this.hands.forEach((h, i) => { h.touching = touch[i]; }); const touching = touch[0] || touch[1];
    if (pushes) {
      const before = rig.clone(), moved = this.world.sweep(headW, V().addVectors(headW, push.divideScalar(pushes)), R * .9);
      rig.add(V().subVectors(moved.pos, headW)); this.velocity.set(0, 0, 0); this.world.pushOut(rig, [low, head], R, this.velocity);
      const delta = V().subVectors(rig, before); this.hands.forEach((h, i) => { if (!touch[i]) h.pos.add(delta); });
    } else {
      this.velocity.y -= 9.81 * dt; const steps = Math.max(1, Math.ceil(this.velocity.length() * dt / .1)); let up = 0;
      for (let i = 0; i < steps; i++) { rig.addScaledVector(this.velocity, dt / steps); up = Math.max(up, this.world.pushOut(rig, [low, head], R, this.velocity)); }
      if (up > .6) { const f = Math.exp(-6 * dt); this.velocity.x *= f; this.velocity.z *= f; }
    }
    const v = V().subVectors(rig, this.last).divideScalar(dt); this.last.copy(rig);
    if (touching) { this.history.push(v); if (this.history.length > 6) this.history.shift(); }
    if (this.was && !touching && this.history.length) {
      const avg = this.history.reduce((a, b) => a.add(b), V()).divideScalar(this.history.length); if (avg.length() > .6) this.velocity.copy(avg).multiplyScalar(1.25).clampLength(0, 7.5 * Math.sqrt(size)); this.history.length = 0;
    }
    this.was = touching; return landed;
  }
}
