// The map as something solid, and gorilla-style arm movement. Gorilla follows SealedMine's GorillaLocomotion.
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
  crossed(a, b) { const d = V().subVectors(b, a), n = d.length(); return n > 1e-6 && !!this.ray(a, d.divideScalar(n), n); }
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
  // Moves a body made of spheres (offsets from pos) by delta. Slides along whatever it meets, and no sphere ever ends up on the far side of a surface.
  // Changes pos, stops velocity going in, returns how much of a floor it stands on.
  move(pos, offsets, r, delta, velocity) {
    const n = Math.max(1, Math.ceil(delta.length() / (r * .4))), step = delta.clone().divideScalar(n), was = V(), a = V(), b = V(); let up = 0;
    for (let i = 0; i < n; i++) {
      was.copy(pos); pos.add(step);
      for (let k = 0; k < 3; k++) {
        let pushed = false;
        for (const o of offsets) {
          const h = this.closest(b.addVectors(pos, o), r); if (h.distance >= r - 1e-4 || h.distance < 1e-6) continue; const out = b.sub(h.point).multiplyScalar(1 / h.distance);
          if (out.dot(a.addVectors(was, o).sub(h.point)) < 0) out.negate(), pos.addScaledVector(out, r + h.distance); else pos.addScaledVector(out, r - h.distance);      // came through: back to the side it was on
          up = Math.max(up, out.y); const into = velocity.dot(out); if (into < 0) velocity.addScaledVector(out, -into); pushed = true;
        }
        if (!pushed) break;
      }
      if (offsets.some(o => this.crossed(a.addVectors(was, o), b.addVectors(pos, o)))) { pos.copy(was); break; }
    }
    return up;
  }
}

// Arm movement after SealedMine's GorillaLocomotion: a hand stops at surfaces, and what is left of its movement pushes the body the other way.
// The body is one thing that moves (its head), for every reason it can move: the player's own steps, pushing hands, and falling.
export class Gorilla {
  constructor(world) { this.world = world; this.velocity = V(); this.hands = [0, 1].map(() => ({ pos: V(), touching: false, lost: true, deep: 0, was: null })); this.history = []; this.head = null; }
  reset() { this.velocity.set(0, 0, 0); this.history.length = 0; this.head = null; this.was = false; for (const h of this.hands) { h.lost = true; h.touching = false; h.was = null; } }
  body(size) { return [V(), V(0, -.29 * size, 0), V(0, -.58 * size, 0)]; }
  // rig: where the tracking space is (moved). head: the head from there. targets: where the controllers are, from there too, or null. free: hands that go through things. size: 1 for a sheep.
  tick(dt, rig, head, targets, free, size) {
    const R = .2 * size, HAND = .045 * size, balls = this.body(size), want = V().addVectors(rig, head), W = this.world; if (!this.head || want.distanceTo(this.head) > 1.2 * size) { if (this.head) rig.add(V().subVectors(this.head, want)); else this.head = want.clone(); }   // the headset was put on or recentred: the view jumped, the body did not
    const start = this.head.clone(), P = this.head, settle = () => rig.copy(P).sub(head);
    W.move(P, balls, R, V().addVectors(rig, head).sub(P), V()); settle();
    const floor = W.ray(P, V(0, -1, 0), .58 * size); if (floor) W.move(P, [V()], R, V(0, .58 * size + R - floor.distance, 0), V()); settle();      // a floor cuts through the body: stand up on it
    const push = V(), touch = [false, false]; let pushes = 0;
    // A planted hand moves the body by what it could not move itself. Leaning into a wall only holds on (or you could never climb it): a quick shove still pushes off, and someone standing is eased away from it, or a hand left inside would drag them back and forth
    const standing = !!W.ray(P, V(0, -1, 0), .84 * size), plant = (h, i, t) => {
      const p = V().subVectors(h.pos, t), c = W.closest(h.pos, HAND * 3), n = c.point && V().subVectors(h.pos, c.point).normalize();
      if (n && n.y < .5) { const out = Math.max(0, p.dot(n)), more = out - h.deep, shove = more > 2.6 * size * dt ? more : standing ? Math.min(out, .35 * size * dt) : 0; p.addScaledVector(n, shove - out); h.deep = out - shove; } else h.deep = 0;
      push.add(p); pushes++; touch[i] = true;
    };
    const carry = (h, moved) => h.pos.copy(W.sweep(h.pos, V().addVectors(h.pos, moved), HAND).pos);      // a hand that goes along with the body still stops at walls
    const real = this.hands.map((h, i) => { const t = targets[i], v = t && h.was && !h.lost ? V().subVectors(h.was, t).divideScalar(dt) : V(); h.was = t ? t.clone() : null; return v; });       // how fast the player pushes, which is the hands' own movement turned around
    targets.forEach((target, i) => {
      const h = this.hands[i]; if (!target) { h.lost = true; return; } const t = target.clone().add(rig), arm = V().subVectors(t, P); if (arm.length() > 1.5 * size) t.copy(P).addScaledVector(arm.normalize(), 1.5 * size);
      if (!h.touching) h.deep = 0;
      if (h.lost || free[i]) { h.pos.copy(W.sweep(P, t, HAND).pos); h.lost = false; return; }      // just came back or holds something: no shove, and never behind a wall
      if ((h.pos.distanceTo(t) > .35 * size || !h.touching && W.blocked(P, h.pos)) && !W.overlaps(t, HAND) && !W.blocked(P, t)) { h.pos.copy(t); return; }   // caught behind something while the real hand is in the clear: let it go
      if (h.touching && W.overlaps(t, HAND)) { plant(h, i, t); return; }   // a planted hand sticks
      const s = W.sweep(h.pos, t, HAND);
      if (s.hit && !h.touching) {                          // only just brushing something slides along it, anything more grips
        const c = W.closest(s.pos, HAND * 2), n = c.point && V().subVectors(s.pos, c.point).normalize(), deep = n ? V().subVectors(s.pos, t).dot(n) : 1;
        if (deep < .012 * size) { const along = t.addScaledVector(n, deep), slid = W.sweep(s.pos, along, HAND); h.pos.copy(slid.pos); return; }
      }
      h.pos.copy(s.pos); if (s.hit) plant(h, i, t);
    });
    const landed = touch.map((t, i) => t && !this.hands[i].touching); this.hands.forEach((h, i) => { h.touching = touch[i]; }); const touching = touch[0] || touch[1];
    if (pushes) { const before = P.clone(); W.move(P, balls, R, push.divideScalar(pushes).clampLength(0, 14 * dt * size), V()); this.velocity.set(0, 0, 0); const moved = V().subVectors(P, before); this.hands.forEach((h, i) => { if (!touch[i]) carry(h, moved); }); }
    else {
      this.velocity.y = Math.max(-14, this.velocity.y - 9.81 * dt); const before = P.clone(), up = W.move(P, balls, R, this.velocity.clone().multiplyScalar(dt), this.velocity); if (up > .6) { const f = Math.exp(-2.5 * dt); this.velocity.x *= f; this.velocity.z *= f; }
      const moved = V().subVectors(P, before); for (const h of this.hands) carry(h, moved);
    }
    settle(); if (touching) { const v = V(); touch.forEach((t, i) => { if (t) v.add(real[i]); }); this.history.push({ hand: v.divideScalar(pushes), body: V().subVectors(P, start).divideScalar(dt) }); if (this.history.length > 6) this.history.shift(); }
    if (this.was && !touching && this.history.length) { const mean = k => this.history.reduce((a, b) => a.add(b[k]), V()).divideScalar(this.history.length), avg = mean('body').clampLength(0, mean('hand').length());      // a jump is as fast as the body really went, but never faster than the hands pushed: being lifted out of the floor is no jump, a graze is no full push
      if (avg.length() > 1.1 * size) this.velocity.copy(avg).multiplyScalar(1.25).clampLength(0, 8.5 * Math.sqrt(size)); this.history.length = 0; }
    this.was = touching; return landed;
  }
}
