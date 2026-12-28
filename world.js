// The map as something solid
import * as THREE from 'three';
import RAPIER from './lib/rapier.js';

export { RAPIER };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = Object.freeze(V(0, 1, 0));
export const turnY = a => Q().setFromAxisAngle(UP, a), clamp = THREE.MathUtils.clamp, rand = (a, b) => a + Math.random() * (b - a), inBall = r => V().randomDirection().multiplyScalar(r * Math.cbrt(Math.random()));
export const MAP = (1 << 16) | 2, PIECE = (2 << 16) | 1;             // collision groups: pieces only touch the map

const STILL = Object.freeze(V()), NO_TURN = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

export class World {
  static async make(buffer) {
    await RAPIER.init(); const w = new World();
    w.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); w.physics.numSolverIterations = 8;
    w.map = w.add(buffer); w.physics.step(); return w;
  }
  // Another map in the same world. Only one is solid at a time
  add(buffer) {
    const [points, indices] = new Uint32Array(buffer, 0, 2); return this.physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(buffer, 8, points * 3), new Uint32Array(buffer, 8 + points * 12, indices)).setCollisionGroups(MAP).setFriction(.8));
  }
  use(map) { this.map.setEnabled(false); map.setEnabled(true); this.map = map; this.physics.step(); }
  ray(from, dir, far) {
    const h = this.map.castRayAndGetNormal(new RAPIER.Ray(from, dir), far, false); if (!h) return null;
    const normal = V(h.normal.x, h.normal.y, h.normal.z); if (normal.dot(dir) > 0) normal.negate();
    return { distance: h.toi, normal, point: V().copy(from).addScaledVector(dir, h.toi) };
  }
  // Unity's Physics.SphereCast: the first surface a sphere meets on its way. Like there, what it already overlaps at the start does not count
  cast(from, radius, way, far) {
    const n = way.length(); if (!n || far <= 0) return null; const dir = way.clone().divideScalar(n), h = this.map.castShape(STILL, new RAPIER.Ball(radius), from, NO_TURN, dir, far, true); if (!h || h.toi <= 0) return null;
    const point = V(h.witness1.x, h.witness1.y, h.witness1.z), normal = V().copy(from).addScaledVector(dir, h.toi).sub(point); return normal.lengthSq() ? { distance: h.toi, point, normal: normal.normalize() } : null;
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
