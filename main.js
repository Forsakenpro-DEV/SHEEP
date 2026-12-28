// S.H.E.E.P in the browser: loading, the player in VR and with a mouse, The Pen.
import * as THREE from 'three';
import { World, V, Q, UP, turnY, clamp } from './world.js';
import { Gorilla } from './gorilla.js';
import { model } from './models.js';
import { Arms, frame as handTurn } from './arms.js';
import { Claws } from './claws.js';
import { Dummy, FLOAT, pen } from './dummy.js';
import { TRUNK, all, setup } from './limp.js';
import * as gore from './gore.js';
import * as sfx from './sfx.js';
import { clock, dome, sparks, glows } from './sky.js';
import { mirror } from './mirror.js';

// One real metre is this many in the game. Without it the floor is a whole straight arm away and everything looks bigger than it is
const REAL = 1.25;
const $ = id => document.getElementById(id), MAW = 1.5, MOST = 6, START = V(0, .1, 7.4), PEN = V(9, 4.25, -16.3);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.xr.enabled = true; renderer.xr.setFoveation(1); document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), rig = new THREE.Group(), camera = new THREE.PerspectiveCamera(78, 1, .05, 80); rig.add(camera); scene.add(rig, new THREE.HemisphereLight(0xffd9b8, 0x5a4438, 1.7)); const sun = new THREE.DirectionalLight(0xffc890, 1.5); sun.position.set(2, 5, 4); scene.add(sun);
const fit = () => { renderer.xr.isPresenting || renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if ($('load')) $('load').style.transform = `scale(${Math.min(innerWidth / 1920, innerHeight / 1080)}) translate(-50%,-50%)`; }; addEventListener('resize', fit); fit();

// ---- what is shared by VR and mouse
const player = {
  monster: false, vr: false, eye: V(), look: V(0, 0, -1), yaw: 0, floor: V(),
  get view() { return rig.position; }, get size() { return this.monster ? MAW : 1; }, get scale() { return this.size * REAL; }, get body() { return this.monster ? maw : sheep; },
  // Mostly level, so you can look up and down the sheep you hold to pick the next part
  reach(side) { const s = this.body.sides[side < 0 ? 0 : 1].upper.getWorldPosition(V()), to = V(side * .3, -.3, -1).applyEuler(new THREE.Euler(pitch * .3, this.yaw, 0, 'YXZ')).add(rig.position).sub(s); return to.clampLength(0, .68 * MAW).add(s); },
  front(far) { return V(0, 1.02, -far).applyQuaternion(turnY(this.yaw)).add(this.floor); },
  buzz(h, strength, ms) { if (this.vr) pads[h.side < 0 ? 0 : 1]?.hapticActuators?.[0]?.pulse?.(strength, ms); },
  kick() { if (!this.vr) kick = 1; }
};
let world, gorilla, claws, sheep, maw, data, holograms, dummies = [], pads = [], kick = 0, message = 0, ready = false;

// ---- The Pen
const LABEL = { Button_Still: 'Spawn a dummy that stands still', Button_Wander: 'Spawn a dummy that wanders', Button_Run: 'Spawn a dummy that runs away', Button_Clear: 'Clear the dummies' };
const buttonAt = (p, r) => Object.keys(data.boxes).find(n => data.boxes[n].distanceToPoint(p) < r);
function press(name) {
  sfx.play('Click', player.eye.clone().add(player.look));
  if (name.endsWith('Select_Button')) { setMonster(!player.monster); if (player.monster) sfx.play('Snarl', player.eye.clone().addScaledVector(player.look, .3)); say(player.monster ? 'You are MAW. Grab a sheep with both hands and pull it apart.' : 'You are a sheep again.'); }
  else if (name === 'Button_Clear') { dummies.forEach(d => d.destroy()); dummies = []; } else spawn(name.slice(7));
}
function spawn(kind) {
  if (dummies.length >= MOST) { const old = dummies.find(d => d.caught) || dummies[0]; dummies.splice(dummies.indexOf(old), 1); old.destroy(); }
  const order = data.pads.map(p => V(...p)); if (kind === 'Run') order.reverse(); const pad = order.find(p => !dummies.some(d => !d.caught && d.pos.distanceTo(p) < 1)) || order[0], to = player.floor.clone().sub(pad);
  const d = new Dummy(world, scene, sheepModel, kind, pad.addScaledVector(UP, .03), Math.atan2(to.x, to.z)); dummies.push(d); return d;
}
let sheepModel;
function setMonster(on) {
  claws.letGo(); const from = player.scale, floor = player.vr ? player.eye.y - .78 * player.size : 0; player.monster = on; sheep.root.visible = !on; maw.root.visible = on;
  if (player.vr) { const k = player.size, local = player.eye.clone().sub(rig.position).divideScalar(from); rig.position.set(player.eye.x, floor + .78 * k + .03, player.eye.z).sub(local.multiplyScalar(player.scale)); rig.scale.setScalar(player.scale); gorilla.reset(); gorilla.head = V(player.eye.x, floor + .78 * k + .03, player.eye.z); }
}

// ---- text: under the crosshair on a screen, on a board in front of you in VR
const board = (() => { const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(1, .25), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false })); m.renderOrder = 9; m.visible = false; scene.add(m); m.canvas = c; return m; })();
function say(text, seconds = 5) {
  $('say').textContent = text; message = seconds; const g = board.canvas.getContext('2d'); g.clearRect(0, 0, 1024, 256); g.fillStyle = '#000b'; g.fillRect(0, 0, 1024, 256); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 54px system-ui'; const lines = ['']; for (const w of text.split(' ')) { const l = lines.at(-1), more = l ? l + ' ' + w : w; if (g.measureText(more).width > 980) lines.push(w); else lines[lines.length - 1] = more; } lines.forEach((l, i) => g.fillText(l, 512, 128 + (i - (lines.length - 1) / 2) * 66)); board.material.map.needsUpdate = true;
}

// ---- VR
let turned = false, bodyYaw = 0, headLocal = V(), headYaw = 0; const touching = [null, null];
const palm = [V(), V()];
// Each hand: null or { local, tip (from local), fingers, back, grip 0 to 1, pad } in tracking space
function readHands(frame, space, session) {
  const out = [null, null]; pads = [];
  for (const src of session.inputSources) {
    const i = ['left', 'right'].indexOf(src.handedness); if (i < 0) continue; const pos = p => V().copy(p.transform.position), quat = p => Q().copy(p.transform.orientation);
    if (src.hand) {
      const joint = n => { const j = src.hand.get(n); return j && frame.getJointPose(j, space); }, base = joint('middle-finger-metacarpal'), knuckle = joint('middle-finger-phalanx-proximal'), tip = joint('index-finger-tip'), thumb = joint('thumb-tip'), middle = joint('middle-finger-tip'); if (!base || !knuckle || !tip || !thumb || !middle) continue;
      const at = pos(base).add(pos(knuckle)).multiplyScalar(.5), q = quat(base); out[i] = { local: at, tip: pos(tip).sub(at), fingers: V(0, 0, -1).applyQuaternion(q), back: V(0, 1, 0).applyQuaternion(q), grip: pos(middle).distanceTo(at) < .075 || pos(tip).distanceTo(pos(thumb)) < .03 ? 1 : 0, close: [tip, middle, thumb].map((f, k) => clamp(((k === 2 ? .1 : .12) - pos(f).distanceTo(at)) / .06, 0, 1)) };
    } else if (src.gripSpace) {
      const grip = frame.getPose(src.gripSpace, space); if (!grip) continue; const ray = frame.getPose(src.targetRaySpace, space), q = quat(grip), b = src.gamepad?.buttons || []; pads[i] = src.gamepad;
      out[i] = { local: pos(grip), tip: V(0, 0, -.1).applyQuaternion(ray ? quat(ray) : q), fingers: V(0, -1, 0).applyQuaternion(q), back: V(i ? 1 : -1, 0, 0).applyQuaternion(q), grip: Math.max(b[0]?.value || 0, b[1]?.value || 0), close: [b[0]?.value || 0, b[1]?.value || 0, b.slice(3, 7).some(x => x?.touched || x?.pressed) ? 1 : 0],      // trigger: index finger, grip: middle finger, thumb: resting on the stick or a button
        turn: i ? src.gamepad?.axes[2] || 0 : 0 };
    }
  }
  return out;
}
const off = v => v.clone().multiplyScalar(player.scale).applyQuaternion(turnY(rig.rotation.y));
// Puts the player's head above this spot, looking that way
function goTo(floor, yaw) {
  if (claws) claws.letGo(); if (!player.vr) { player.floor.copy(floor); player.yaw = yaw; pitch = 0; velocity.set(0, 0, 0); return; }
  rig.rotation.y = yaw - headYaw; rig.position.copy(floor).addScaledVector(UP, .78 * player.size + .03).sub(off(headLocal)); bodyYaw = yaw; gorilla.reset(); gorilla.head = rig.position.clone().add(off(headLocal));
}
let rested = 0;       // turning into MAW moves the hand, which must not press SELECT a second time
function vrStep(dt, head, yaw, look, hands) {
  rested -= dt;
  headLocal.copy(head); headYaw = yaw; const stick = hands[1]?.turn || 0;
  if (Math.abs(stick) > .7 && !turned) { const at = rig.position.clone().add(off(head)); rig.rotation.y -= Math.sign(stick) * Math.PI / 4; bodyYaw -= Math.sign(stick) * Math.PI / 4; rig.position.copy(at).sub(off(head)); gorilla.turn(-Math.sign(stick) * Math.PI / 4); } turned = Math.abs(stick) > (turned ? .4 : .7);
  const h0 = off(head), k = player.size, landed = gorilla.tick(dt, rig.position, h0, hands.map(h => h && off(h.local)), claws.hands.map(h => !!h.limp), k, player.monster);
  const world_ = turnY(rig.rotation.y); player.eye.copy(rig.position).add(off(head)); player.look.copy(look).applyQuaternion(world_); player.yaw = rig.rotation.y + yaw; player.floor.copy(player.eye).addScaledVector(UP, -.78 * k);
  landed.forEach((l, i) => { if (l) { sfx.play('Step', gorilla.hands[i].pos, player.monster ? .5 : .3, player.monster ? .75 : 1.2); player.buzz({ side: i ? 1 : -1 }, .25, 25); } });
  hands.forEach((h, i) => {
    const c = claws.hands[i], a = player.body.sides[i]; if (!h) { c.palm = null; claws.grip(c, false, dummies); a.hold = a.turn = null; a.now = false; a.fist = undefined; touching[i] = null; return; }
    const p = palm[i].copy(gorilla.hands[i].pos), fingers = h.fingers.clone().applyQuaternion(world_), t = p.clone().add(off(h.tip)); c.palm = p; a.hold = p.clone().addScaledVector(fingers, -a.palm * k); a.now = true; a.turn = handTurn(fingers, h.back.clone().applyQuaternion(world_)); a.fist = (h.close || [h.grip, h.grip, h.grip]).map(x => Math.max(c.limp ? .8 : .12, x));
    const b = buttonAt(t, .035 * k) || buttonAt(p, .05 * k) || null; if (b && b !== touching[i] && !c.limp && rested <= 0) { rested = .5; press(b); player.buzz(c, .6, 50); } touching[i] = b;
    if (player.monster) claws.grip(c, h.grip > (c.down ? .25 : .4), dummies);
  });
  if (player.monster) claws.carry(dt);
  const by = player.yaw - bodyYaw, m = player.monster; bodyYaw += clamp(Math.atan2(Math.sin(by), Math.cos(by)), -5 * dt, 5 * dt);
  const arms = player.body, size = player.size; arms.root.quaternion.copy(turnY(bodyYaw + Math.PI)); arms.root.position.copy(player.eye).sub(V(0, m ? .74 : .69, m ? .2 : .1).multiplyScalar(size).applyQuaternion(arms.root.quaternion)); arms.velocity.set(0, 0, 0); arms.hideHead = true; arms.update(dt);
  board.visible = message > 0; board.scale.setScalar(size); const flat = turnY(player.yaw); board.position.lerp(player.eye.clone().add(V(0, .32, -1.5).multiplyScalar(size).applyQuaternion(flat)), Math.min(1, 8 * dt)); board.lookAt(player.eye);
}

// ---- mouse and keyboard
const keys = { held: new Set(), left: false, right: false, click: false, toss: false }; let pitch = 0, velocity = V(), grounded = false, walked = 0, nextHit = 0;
const playing = () => document.pointerLockElement === renderer.domElement;
function lock() { sfx.wake(); renderer.domElement.requestPointerLock()?.catch?.(() => say('Click once more to play.')); }
addEventListener('keydown', e => { if (!playing() || e.repeat) return; keys.held.add(e.code); if (e.code === 'Space') e.preventDefault(); if (e.code === 'KeyF') keys.toss = true; if (e.code === 'KeyP') goTo(PEN, 0); if (e.code === 'KeyR') goTo(START, 0); });
addEventListener('keyup', e => keys.held.delete(e.code)); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousedown', e => { if (!playing()) return; if (e.button === 0) keys.left = keys.click = true; if (e.button === 2) keys.right = true; }); addEventListener('mouseup', e => { if (e.button === 0) keys.left = false; if (e.button === 2) keys.right = false; });
addEventListener('mousemove', e => { if (playing()) { player.yaw -= e.movementX * .0025; pitch = clamp(pitch - e.movementY * .0025, -1.45, 1.45); } });
document.addEventListener('pointerlockchange', () => { const on = playing(); $('menu').classList.toggle('on', !on && ready && !player.vr); $('dot').hidden = !on; keys.held.clear(); keys.left = keys.right = keys.click = keys.toss = false; if (!on) claws?.letGo(); });

function mouseStep(dt) {
  const down = c => keys.held.has(c) ? 1 : 0, m = player.monster, k = player.size, r = m ? .36 : .28;
  if (m) { claws.grip(claws.hands[0], keys.left, dummies); claws.grip(claws.hands[1], keys.right, dummies); }
  const want = V(down('KeyD') - down('KeyA'), 0, down('KeyS') - down('KeyW')).normalize().multiplyScalar(m ? 5.5 : 4.6).applyQuaternion(turnY(player.yaw)), change = want.sub(V(velocity.x, 0, velocity.z)); velocity.add(change.clampLength(0, (grounded ? 40 : 9) * dt));
  velocity.y -= 11 * dt; if (grounded && down('Space')) velocity.y = 4.8; grounded = false; const balls = [V(0, r + .02, 0), V(0, .95 * k - r, 0)], was = player.floor.clone();
  if (world.move(player.floor, balls, r, velocity.clone().multiplyScalar(dt), velocity) > .6) grounded = true;
  const moved = player.floor.clone().sub(was).setY(0).length(); if (grounded && (walked += moved) > (m ? 1.35 : .95)) { walked = 0; sfx.play('Step', player.floor, m ? .45 : .22, m ? .75 : 1.2); }
  if (claws.double) pitch += ((claws.cut === 1 ? -.31 : -.56) - pitch) * (1 - Math.exp(-6 * dt)); kick = Math.max(0, kick - dt * 3.5);
  const flat = turnY(player.yaw); player.eye.copy(player.floor).addScaledVector(UP, m ? 1.02 * k : .86); rig.position.copy(player.eye).add(V(0, 0, m ? -.32 : -.1).applyQuaternion(flat)); rig.rotation.y = 0; rig.scale.setScalar(1);
  camera.position.set(0, 0, 0); camera.rotation.set(pitch + .087 * kick * Math.cos(kick * 14), player.yaw, .07 * kick * Math.sin(kick * 18), 'YXZ'); rig.updateMatrixWorld(true); player.look.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const arms = player.body; arms.root.position.copy(player.floor).addScaledVector(UP, FLOAT * k); arms.root.quaternion.copy(turnY(player.yaw + Math.PI)); arms.root.updateMatrixWorld(true);
  const hit = world.ray(player.eye, player.look, 2.6), button = hit && !claws.full && buttonAt(hit.point, .02), part = !button && m && !claws.hands.every(h => h.limp) && claws.find(claws.hands[claws.hands[1].limp ? 0 : 1], dummies);
  $('aim').textContent = button ? 'Click: ' + (LABEL[button] || (m ? 'go back to a sheep' : 'be MAW')) : part ? `${claws.hands[0].limp ? 'Right click too: grab the ' : claws.hands[1].limp ? 'Left click too: grab the ' : 'Left or right click: grab the '}${['body', 'head', '', 'arm', '', 'arm'][part.part]}` : '';
  if (keys.click && (nextHit -= dt) <= 0 && !claws.hands[0].limp) { nextHit = .4; arms.swing(0); if (button) press(button); else sfx.play('Swing', player.eye, .6, m ? .9 : 1.15); } else nextHit -= dt;
  if (keys.toss && m) claws.toss(player.look.clone().multiplyScalar(9).addScaledVector(UP, 2)); keys.click = keys.toss = false;
  if (player.monster) claws.carry(dt);
  arms.sides.forEach((a, i) => { const h = claws.hands[i]; h.palm = null; a.now = false; a.turn = null; a.fist = undefined; a.hold = player.monster && h.limp ? h.at : null; }); arms.velocity.set(velocity.x, 0, velocity.z).multiplyScalar(grounded ? 1 : 0); arms.hideHead = true; arms.update(dt, camera); board.visible = false;
}

// ---- one frame of everything that is not the player
const safe = V();
function worldStep(dt) {
  if (world.ray(player.eye, V(0, -1, 0), 40)) safe.copy(player.floor); else goTo(safe.lengthSq() ? safe : START, player.yaw);        // nothing underneath: back to the last good spot
  dummies = dummies.filter(d => d.update(dt, player.floor) || d.destroy()); const n = dt > 1 / 50 ? 2 : 1; world.physics.timestep = dt / n;
  for (let i = 0; i < n; i++) { for (const l of all) l.before_step(); world.physics.step(); for (const l of all) l.after_step(dt / n); }
  gore.update(dt); for (const h of holograms) h.rotation.y -= .314 * dt; if (message > 0 && (message -= dt) <= 0) $('say').textContent = ''; sfx.ears(player.eye, player.look, UP);
}
let last = 0;
renderer.setAnimationLoop((time, frame) => {
  const dt = clamp((time - last) / 1000, 0, 1 / 25); last = time; clock.value = time / 1000 % 3600; if (!ready) return;
  const session = renderer.xr.getSession();
  if (session && frame && dt > 0) {
    const space = renderer.xr.getReferenceSpace(), viewer = frame.getViewerPose(space);
    if (viewer) { const look = V(0, 0, -1).applyQuaternion(Q().copy(viewer.transform.orientation)), head = V().copy(viewer.transform.position); if (Math.hypot(look.x, look.z) > .1) headYaw = Math.atan2(-look.x, -look.z); if (!player.vr) enter(head, headYaw); vrStep(dt, head, headYaw, look, readHands(frame, space, session)); worldStep(dt); }
  } else if (playing() && dt > 0) { mouseStep(dt); worldStep(dt); }
  renderer.render(scene, camera);
});

function enter(head, yaw = 0) { headYaw = yaw; const l = renderer.xr.getBaseLayer(); gore.lens((l?.framebufferHeight || l?.textureHeight || innerHeight) / renderer.domElement.height); claws.letGo(); player.vr = true; headLocal.copy(head); rig.scale.setScalar(player.scale); goTo(player.monster ? PEN : START, 0); $('menu').classList.remove('on'); say('Swing your arms and push off the floor to move. The Pen is upstairs.', 10); }
renderer.xr.addEventListener('sessionend', () => { claws.letGo(); player.vr = false; gore.lens(1); for (const b of [sheep, maw]) for (const a of b.sides) { a.hold = a.turn = null; a.now = false; } for (const h of claws.hands) h.palm = null; player.floor.copy(START); player.yaw = 0; velocity.set(0, 0, 0); board.visible = false; fit(); mouseStep(1 / 60); $('menu').classList.add('on'); });
async function startVR() {
  sfx.wake(); $('vr').disabled = true;
  try { const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor'] }); await renderer.xr.setSession(s); } catch (e) { say('VR did not start: ' + e.message, 12); $('how').textContent = 'VR did not start: ' + e.message; } $('vr').disabled = false;
}

// ---- loading, with the ten red blocks
let done = 0; const step = async p => { const r = await p; done++; $('blocks').style.clipPath = `inset(0 ${100 - Math.floor(done / 10 * 10) * 10}% 0 0)`; return r; };
async function load() {
  const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error('missing ' + f); return r; };
  const [w, d, map, holo, sheepRoot, mawRoot] = await Promise.all([step(get('./models/fold.col').then(r => r.arrayBuffer()).then(World.make)), step(get('./models/fold.json').then(r => r.json())), step(model('fold')), step(model('holo')), step(model('sheep')), step(model('maw')), step(sfx.load())]);
  world = w; data = d; data.boxes = {}; for (const n in d.buttons) data.boxes[n] = new THREE.Box3(V(...d.buttons[n][0]), V(...d.buttons[n][1])); sheepModel = sheepRoot; setup(world, scene, sheepModel); await step(gore.load(world, scene));
  scene.add(map, holo, dome(), sparks(), glows(data.lamps), mirror(data.mirror, () => player.body, [board])); holograms = holo.children.filter(o => o.name.endsWith('Maw_Hologram')); const { clone } = await import('./lib/SkeletonUtils.js'), { dress } = await import('./limp.js');
  const mine = clone(sheepModel); dress(mine, () => true); sheep = new Arms(mine); maw = new Arms(mawRoot, .5, .28); mawRoot.scale.setScalar(MAW); scene.add(mine, mawRoot); gorilla = new Gorilla(world); claws = new Claws(world, player); setMonster(false); player.floor.copy(START); await step();
  mouseStep(1 / 60); renderer.compile(scene, camera); await step(); ready = true; $('black').remove(); $('menu').classList.add('on');
  const vr = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false); $('vr').disabled = !vr; $('vr').textContent = vr ? 'Enter VR' : isSecureContext ? 'No VR headset found' : 'VR needs an https link'; $('vr').onclick = startVR; $('pc').onclick = lock;
}
load().catch(e => { $('error').textContent = 'Could not load the game: ' + e.message; console.error(e); });
window.game = { THREE, V, Q, renderer, scene, camera, rig, player, keys, pen, all, gore, sfx, PEN, START, TRUNK, press, spawn, goTo, vrStep, mouseStep, worldStep, enter, get claws() { return claws; }, get dummies() { return dummies; }, get gorilla() { return gorilla; }, get world() { return world; }, get pitch() { return pitch; }, set pitch(p) { pitch = p; }, get ready() { return ready; }, get maw() { return maw; }, get sheep() { return sheep; } };
