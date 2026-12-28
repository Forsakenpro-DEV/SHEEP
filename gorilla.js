// Gorilla Tag's own movement: a port of Player.cs from https://github.com/Another-Axiom/GorillaLocomotion, step for step and with its names.
// MIT License, Copyright (c) 2021 Another-Axiom (full text in lib/LICENSE-GorillaLocomotion).
// What Unity's Rigidbody did for it is in tick(): gravity, and keeping the body out of walls. The numbers the source leaves to the Inspector are the ones of the original rig.
import { V, UP, turnY } from './world.js';

const velocityHistorySize = 8, maxArmLength = 1.5, unStickDistance = 1, velocityLimit = .4, minimumRaycastDistance = .05, defaultSlideFactor = .03, defaultPrecision = .995, HEAD = .2;
const JUMP = { slow: { maxJumpSpeed: 6.5, jumpMultiplier: 1.1 }, fast: { maxJumpSpeed: 8.5, jumpMultiplier: 1.3 } };      // Gorilla Tag's speeds for a normal gorilla and for the one who is it
const plus = (a, b) => V().addVectors(a, b), minus = (a, b) => V().subVectors(a, b), times = (a, s) => a.clone().multiplyScalar(s);

export class Gorilla {
  constructor(world) { this.world = world; this.velocity = V(); this.hands = [0, 1].map(() => ({ pos: V(), touching: false, lost: true })); this.reset(); }
  reset() { this.velocity.set(0, 0, 0); this.history = Array.from({ length: velocityHistorySize }, () => V()); this.index = 0; this.average = V(); this.head = null; for (const h of this.hands) { h.lost = true; h.touching = false; } }
  // Turn()
  turn(angle) { const q = turnY(angle); this.average.applyQuaternion(q); for (const v of this.history) v.applyQuaternion(q); for (const h of this.hands) h.lost = true; }

  // rig: where the tracking space is (moved). head: the head from there. targets: where the controllers are, from there too, or null. free: hands that go through things. pins: where a hand hangs on a spike, or null (not in the original). slow: under 1 for a sheep with a spear in it or without its arms (not in the original). size: 1 for a sheep. fast: is it
  tick(dt, rig, head, targets, free, size, fast, pins = [], slow = 1) {
    const W = this.world, R = HEAD * size, reach = minimumRaycastDistance * size, balls = [V(), V(0, -.29 * size, 0), V(0, -.58 * size, 0)], P = this.head ??= plus(rig, head), settle = () => rig.copy(P).sub(head);
    if (plus(rig, head).distanceTo(P) > 1.2 * size) settle();                               // the headset was put on or recentred: the view jumped, the body did not
    // the Rigidbody. First the player's own steps: being lifted out of the floor by those is no jump, so it is not in the velocity
    W.move(P, balls, R, plus(rig, head).sub(P), V());
    const floor = W.ray(P, V(0, -1, 0), .58 * size); if (floor) W.move(P, [V()], R, V(0, .58 * size + R - floor.distance, 0), V()); settle();
    const lastPosition = rig.clone(); this.velocity.y = Math.max(-14, this.velocity.y - 9.81 * dt); const up = W.move(P, balls, R, times(this.velocity, dt), this.velocity); if (up > .6) { const f = Math.exp(-2.5 * dt); this.velocity.x *= f; this.velocity.z *= f; } settle();

    // Update()
    const current = i => { const p = plus(targets[i], rig), arm = minus(p, P); return arm.length() < maxArmLength * size ? p : arm.setLength(maxArmLength * size).add(P); };
    const was = this.hands.map(h => h.touching), colliding = [false, false], first = [V(), V()], pinned = i => targets[i] && pins[i], solid = i => targets[i] && !free[i] && !pins[i];
    this.hands.forEach((h, i) => {
      if (pinned(i)) { h.pos.copy(pins[i]); h.lost = false; first[i].subVectors(pins[i], current(i)); this.velocity.set(0, 0, 0); colliding[i] = true; return; }
      if (!solid(i)) { h.lost = !targets[i]; was[i] = false; if (targets[i]) h.pos.copy(W.sweep(P, current(i), reach).pos); return; }
      if (h.lost) { h.pos.copy(W.sweep(P, current(i), reach).pos); h.lost = was[i] = false; }                            // tracking just came back: no shove, and never behind a wall
      const now = current(i), hit = this.iterative(h.pos, reach, minus(now, h.pos).addScaledVector(UP, -2 * 9.8 * dt * dt), defaultPrecision, true); if (!hit) return;
      first[i].subVectors(was[i] ? h.pos : hit, now); this.velocity.set(0, 0, 0); colliding[i] = true;                  // you stick to the position you touch for as long as you keep touching
    });
    const both = () => (colliding[0] || was[0]) && (colliding[1] || was[1]), movement = first[0].add(first[1]); if (both()) movement.divideScalar(2);
    const end = this.iterative(P, R, movement, defaultPrecision, false); if (end) movement.subVectors(end, P);
    movement.multiplyScalar(slow).clampLength(0, 14 * dt * size);                                                // not in the original: a hand that comes free after being stuck pulls you along over a few frames instead of teleporting you
    if (movement.lengthSq()) { W.move(P, balls, R, movement, V()); settle(); }
    this.hands.forEach((h, i) => {
      if (!solid(i)) return; const now = current(i), hit = this.iterative(h.pos, reach, minus(now, h.pos), defaultPrecision, !both()); h.pos.copy(hit || now); if (hit) colliding[i] = true;
    });
    // StoreVelocities()
    this.index = (this.index + 1) % velocityHistorySize; const speed = minus(rig, lastPosition).divideScalar(dt); this.average.addScaledVector(minus(speed, this.history[this.index]), 1 / velocityHistorySize); this.history[this.index] = speed;
    const { maxJumpSpeed, jumpMultiplier } = JUMP[fast ? 'fast' : 'slow'];
    if ((colliding[0] || colliding[1]) && this.average.length() > velocityLimit) this.velocity.copy(this.average).multiplyScalar(jumpMultiplier).clampLength(0, maxJumpSpeed * slow);
    // a hand that is stuck far away comes loose
    this.hands.forEach((h, i) => {
      if (!colliding[i] || pinned(i)) return; const now = current(i), arm = minus(now, P), n = arm.length();
      if (now.distanceTo(h.pos) > unStickDistance * size && !W.cast(P, reach * defaultPrecision, arm, n - reach)) { h.pos.copy(now); colliding[i] = false; }
    });
    this.hands.forEach((h, i) => { h.touching = colliding[i]; }); return colliding.map((c, i) => c && !was[i]);
  }

  // IterativeCollisionSphereCast: where the sphere ends up, or null if nothing was in the way
  iterative(start, radius, movement, precision, singleHand) {
    const a = this.collisions(start, radius * precision, movement, precision);
    if (a) {
      // slide a bit along the surface, so that two hands do not stick completely
      const target = plus(start, movement), slide = minus(target, a.end).projectOnPlane(a.normal).multiplyScalar(singleHand ? .001 : defaultSlideFactor), b = this.collisions(a.end, radius, slide, precision ** 2); if (b) return b.end;
      const from = plus(slide, a.end), c = this.collisions(from, radius, minus(target, from), precision ** 3); return c ? c.end : a.end;
    }
    // the first cast does not see what it already touches, a smaller one does
    const n = movement.length(); return n && this.collisions(start, radius * precision * .66, times(movement, (n + radius * precision * .34) / n), precision * .66) ? start.clone() : null;
  }
  // CollisionsSphereCast: a sphere cast that also makes sure the sphere ends its own radius away from what it hit
  collisions(start, radius, movement, precision) {
    const W = this.world, n = movement.length(), hit = W.cast(start, radius * precision, movement, n + radius * (1 - precision));
    if (hit) {
      const end = hit.point.clone().addScaledVector(hit.normal, radius), way = minus(end, start), far = way.length(), inner = W.cast(start, radius * precision ** 2, way, far + radius * (1 - precision ** 2));
      if (inner) return { end: start.clone().addScaledVector(way.normalize(), Math.max(0, hit.distance - radius * (1 - precision ** 2))), normal: inner.normal };
      const ray = far > 0 && W.ray(start, way.normalize(), far + radius * precision ** 2 * .999); return ray ? { end: start.clone(), normal: ray.normal } : { end, normal: hit.normal };
    }
    const ray = n > 0 && W.ray(start, times(movement, 1 / n), n + radius * precision * .999); return ray ? { end: start.clone(), normal: ray.normal } : null;
  }
}
