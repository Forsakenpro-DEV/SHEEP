// Blood and bits from SealedMine: spray, chunks, stains on floors and walls, puddles that spread, and a stump that keeps spurting.
import * as THREE from 'three';
import { RAPIER, V, Q, UP, PIECE, rand, inBall, clamp } from './world.js';
import { model, picture } from './models.js';
import * as sfx from './sfx.js';

const STAINS = 60, DROPS = 400, drops = [], chunks = [], growing = new Set(), stumps = new Set(); let world, scene, stains, spray, bits, next = 0;
export const lens = k => { spray.material.size = .045 * k; };     // three sizes points by the page, a headset has its own screen
export const count = () => next, bleeding = () => stumps.size;

export async function load(w, s) {
  world = w; scene = s; bits = {}; (await model('bits')).traverse(o => { if (o.isMesh) bits[o.name] = o; });
  const g = new THREE.BufferGeometry(), index = []; for (let i = 0; i < STAINS; i++) index.push(...[0, 1, 2, 0, 2, 3].map(k => i * 4 + k));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STAINS * 12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(STAINS * 8), 2)); g.setIndex(index);
  stains = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: await picture('Gore_Splat'), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const p = new THREE.BufferGeometry(); p.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3)); p.setDrawRange(0, 0);
  spray = new THREE.Points(p, new THREE.PointsMaterial({ map: await picture('Dot'), color: 0x8a0a0a, size: .045, transparent: true, depthWrite: false }));
  for (const o of [stains, spray]) { o.frustumCulled = false; scene.add(o); }
}

function drop(at, way, spread, fast) { if (drops.length < DROPS) drops.push({ p: at.clone().add(inBall(.05)), v: way.clone().normalize().add(inBall(spread)).normalize().multiplyScalar(fast), life: rand(.35, .9) }); }

// Everything that happens at the moment something comes off
export function tear(at, way, big) {
  sfx.big('Impact', at); sfx.play('Tear', at, .9, 1, true); if (big) sfx.play('Guts', at, .7, 1, true);
  for (let i = 0; i < (big ? 110 : 50); i++) drop(at, way, .9, rand(1, 5.5));
  for (let i = 1; i <= (big ? 5 : 2); i++) chunk(i, at, way);
  for (let i = 0; i < 9; i++) stain(at, i < 3 ? V(0, -1, 0).add(inBall(.5)) : way.clone().normalize().add(inBall(i < 6 ? .6 : 1.2)), 5, rand(.4, .95) * (big ? 1.25 : 1));
}

// A stump keeps spurting until it is given back to heal()
export function stump(bone, way, length) { const s = { bone, way, length, due: 0 }; stumps.add(s); return s; }
export function heal(s) { stumps.delete(s); }

export function stain(from, dir, reach, size) {
  dir = dir.clone().normalize(); const hit = world.ray(from, dir, reach); if (!hit) return;
  const slant = dir.clone().projectOnPlane(hit.normal).length(), kind = slant > .75 ? 1 : Math.abs(hit.normal.y) > .7 || Math.random() < .5 ? 0 : 2;   // flat on: a burst. At an angle: a streak that points onwards
  for (let i = 0; i < 3; i++, size *= .6) if (fits(hit, size * .4)) return splat(kind, hit, size, dir, 0);      // near an edge it gets smaller, not lost
}
export function puddle(from, size) { const hit = world.ray(from.clone().addScaledVector(UP, .1), V(0, -1, 0), 1); if (hit && hit.normal.y > .7) splat(0, hit, size, V(), 8); }

const side = n => (Math.abs(n.y) > .9 ? V(1, 0, 0) : V(0, 1, 0)).projectOnPlane(n).normalize();
function fits(hit, r) {
  const a = side(hit.normal), b = V().crossVectors(hit.normal, a), back = hit.normal.clone().negate(), from = hit.point.clone().addScaledVector(hit.normal, .1);
  return [[a, 1], [a, -1], [b, 1], [b, -1]].every(([d, s]) => world.ray(from.clone().addScaledVector(d, r * s), back, .2));
}

// kind: 0 burst, 1 fling, 2 running down a wall, 3 smear
function splat(kind, { point, normal }, size, way, grow) {
  const slot = next++ % STAINS, along = way.clone().projectOnPlane(normal); for (const g of growing) if (g.slot === slot) growing.delete(g);
  let up = Math.abs(normal.y) > .9 ? V().randomDirection().projectOnPlane(normal).normalize() : side(normal); if (kind === 1 && along.lengthSq() > .01) up = along.normalize().applyAxisAngle(normal, Math.PI / 3);
  const s = { slot, up, right: V().crossVectors(up, normal), at: point.clone().addScaledVector(normal, .004 + slot * .0002), size, t: 0, seconds: grow }, uv = stains.geometry.attributes.uv, u = kind % 2 / 2, v = kind > 1 ? .5 : 0;
  [[0, 0], [.5, 0], [.5, .5], [0, .5]].forEach(([x, y], i) => uv.setXY(slot * 4 + i, u + x, v + y)); uv.needsUpdate = true; quad(s, grow ? size * .12 : size); if (grow) growing.add(s);
}
function quad(s, size) {
  const p = stains.geometry.attributes.position; [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([x, y], i) => { const c = s.at.clone().addScaledVector(s.right, x * size / 2).addScaledVector(s.up, y * size / 2); p.setXYZ(s.slot * 4 + i, c.x, c.y, c.z); }); p.needsUpdate = true;
}

function chunk(number, at, way) {
  const p = at.clone().add(inBall(.05)), v = way.clone().multiplyScalar(1.5).add(inBall(2.5)), mesh = bits['Chunk-' + number].clone(), body = world.physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setLinvel(v.x, v.y, v.z).setAngvel(inBall(9)).setAngularDamping(1));
  world.physics.createCollider(RAPIER.ColliderDesc.ball(.03).setCollisionGroups(PIECE).setRestitution(.1), body); mesh.position.copy(p); scene.add(mesh); chunks.push({ mesh, body, life: 12, speed: v.length() });
}

export function wipe() { drops.length = 0; growing.clear(); stains.geometry.attributes.position.array.fill(0); stains.geometry.attributes.position.needsUpdate = true; for (const c of chunks.splice(0)) { c.mesh.removeFromParent(); world.physics.removeRigidBody(c.body); } }      // another map

export function update(dt) {
  for (const s of stumps) for (s.due += dt * 26; s.due > 1; s.due--) { const way = s.way.clone().applyQuaternion(s.bone.getWorldQuaternion(Q())); drop(s.bone.getWorldPosition(V()).addScaledVector(way, s.length), way, .25, rand(.4, 1.6)); }
  for (let i = drops.length; i--;) { const d = drops[i]; d.v.y -= 10.8 * dt; d.p.addScaledVector(d.v, dt); if ((d.life -= dt) < 0) { drops[i] = drops[drops.length - 1]; drops.pop(); } }
  const p = spray.geometry.attributes.position; drops.forEach((d, i) => p.setXYZ(i, d.p.x, d.p.y, d.p.z)); p.needsUpdate = true; spray.geometry.setDrawRange(0, drops.length);
  for (const s of growing) { s.t += dt / s.seconds; const left = 1 - clamp(s.t, 0, 1); quad(s, s.size * (.12 + .88 * (1 - left * left))); if (s.t >= 1) growing.delete(s); }
  for (let i = chunks.length; i--;) {
    const c = chunks[i], v = c.body.linvel(), speed = Math.hypot(v.x, v.y, v.z); world.stop(c.body, c.mesh.position); c.mesh.position.copy(c.body.translation()); c.mesh.quaternion.copy(c.body.rotation());
    if (c.speed - speed > 1) { sfx.play('Splat', c.mesh.position, clamp((c.speed - speed) / 7, .2, 1) * .6); stain(c.mesh.position, V(0, -1, 0), .5, .25); } c.speed = speed;
    if ((c.life -= dt) < 0) { c.mesh.removeFromParent(); world.physics.removeRigidBody(c.body); chunks.splice(i, 1); }
  }
}
