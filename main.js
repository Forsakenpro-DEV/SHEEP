// S.H.E.E.P in the browser: loading, the player in VR and with a mouse, The Pen.
import * as THREE from 'three';
import { World, V, Q, UP, turnY, clamp } from './world.js';
import { Gorilla } from './gorilla.js';
import { model, picture } from './models.js';
import { Arms, frame as handTurn } from './arms.js';
import { Spears } from './spears.js';
import { Claws } from './claws.js';
import { Dummy, FLOAT, PENS, pen } from './dummy.js';
import { TRUNK, all, setup } from './limp.js';
import * as gore from './gore.js';
import * as sfx from './sfx.js';
import { clock, dome, farmDome, sparks, glows, MIST, mist } from './sky.js';
import { mirror } from './mirror.js';
import { Net } from './net.js';
import { Round, sign, MAPS } from './round.js';

// One real metre is this many in the game. Without it the floor is a whole straight arm away and everything looks bigger than it is
const REAL = 1.25;
const $ = id => document.getElementById(id), WHO = { sheep: { size: 1, step: .3, walk: .22, pitch: 1.2, stride: .95 }, maw: { size: 1.5, step: .5, walk: .45, pitch: .75, stride: 1.35 }, marrow: { size: 1.2, step: .07, walk: .05, pitch: 1.45, stride: 1.05 } }, START = V(0, .1, 7.4), start = START.clone(), PEN = V(9, 4.25, -16.3);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.xr.enabled = true; renderer.xr.setFoveation(1); document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), rig = new THREE.Group(), camera = new THREE.PerspectiveCamera(78, 1, .05, 80); rig.add(camera); const sky = new THREE.HemisphereLight(0xffd9b8, 0x5a4438, 1.7); scene.add(rig, sky); scene.fog = new THREE.Fog(MIST, 0, 0); const sun = new THREE.DirectionalLight(0xffc890, 1.5); sun.position.set(2, 5, 4); scene.add(sun);
const fit = () => { renderer.xr.isPresenting || renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if ($('load')) $('load').style.transform = `scale(${Math.min(innerWidth / 1920, innerHeight / 1080)}) translate(-50%,-50%)`; }; addEventListener('resize', fit); fit();

// ---- what is shared by VR and mouse
const player = {
  who: 'sheep', pick: 'maw', vr: false, ghost: false, steps: 0, eye: V(), look: V(0, 0, -1), yaw: 0, floor: V(),
  get view() { return rig.position; }, get monster() { return this.who !== 'sheep'; }, get is() { return WHO[this.who]; }, get size() { return this.is.size; }, get scale() { return this.size * REAL; }, get body() { return bodies[this.who]; },
  // Mostly level, so you can look up and down the sheep you hold to pick the next part
  reach(side) { const s = this.body.sides[side < 0 ? 0 : 1].upper.getWorldPosition(V()), to = V(side * .3, -.3, -1).applyEuler(new THREE.Euler(pitch * .3, this.yaw, 0, 'YXZ')).add(rig.position).sub(s); return to.clampLength(0, .68 * this.size).add(s); },
  front(far) { return V(0, 1.02, -far).applyQuaternion(turnY(this.yaw)).add(this.floor); },
  buzz(h, strength, ms) { if (this.vr) pads[h.side < 0 ? 0 : 1]?.hapticActuators?.[0]?.pulse?.(strength, ms); },
  kick() { if (!this.vr) kick = 1; }
};
const bodies = {}; let world, gorilla, claws, spears, net, round, models, vote, leave, data, holograms, dummies = [], pads = [], kick = 0, message = 0, ready = false;

// ---- maps: The Fold, and the farm, which is loaded the first time someone goes there
const LIGHT = { fold: [0xffd9b8, 0x5a4438, 1.7, 0xffc890, 1.5, [2, 5, 4]], farm: [0x7f9fd0, 0x2a3040, .95, 0xa9c4f2, 1.1, [-4.2, 6.2, -9]] }, maps = {}; let here = 'fold', farmJob = null;
const farm = () => farmJob ??= (async () => {
  const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error('missing ' + f); return r; }, [col, d, m, s] = await Promise.all([get('./models/farm.col').then(r => r.arrayBuffer()), get('./models/farm.json').then(r => r.json()), model('farm'), picture('Sky_Farm').then(farmDome)]);
  const g = new THREE.Group(); g.add(m, s, glows(d.lamps, mist)); g.visible = false; scene.add(g); const solid = world.add(col); solid.setEnabled(false); const s0 = d.spawns[0]; leave = sign(V(s0[0] + 4.6, world.ray.call({ map: solid }, V(s0[0] + 4.6, 9, s0[2] - 1.5), V(0, -1, 0), 30).point.y - .03, s0[2] - 1.5), 'THE FARM', [['Leave', () => 'BACK TO THE FOLD']], () => 'The host can end the round here.'); g.add(leave.group); maps.farm = { group: g, solid, data: { ...d, boxes: { ...leave.boxes } } };
})().catch(e => { farmJob = null; throw e; });
function goMap(name, at, yaw = 0) {
  if (name !== here) { const m = maps[name]; claws.letGo(); dummies = dummies.filter(d => d.destroy()); net.junk([]); for (const t of net.trash.splice(0)) t.l.destroy(); spears.wipe(); gore.wipe(); here = name; for (const n in maps) maps[n].group.visible = n === name; world.use(m.solid); data = m.data; pen.copy(PENS[name]); scene.fog.near = name === 'farm' ? mist.value : 0; const l = LIGHT[name]; sky.color.set(l[0]); sky.groundColor.set(l[1]); sky.intensity = l[2]; sun.color.set(l[3]); sun.intensity = l[4]; sun.position.set(...l[5]); }
  start.copy(at || (name === 'fold' ? START : V(...data.spawns[0]))); safe.copy(start); goTo(start, yaw);
}

// ---- The Pen
const LABEL = { Still: 'a dummy that stands still', Wander: 'a dummy that wanders', Run: 'a dummy that runs away', Clear: 'clear this pad' };
const buttonAt = (p, r) => Object.keys(data.boxes).find(n => data.boxes[n].distanceToPoint(p) < r);
function press(name) {
  sfx.play('Click', player.eye.clone().add(player.look)); if (name.startsWith('Vote_')) return round.vote(name.slice(5)); if (name === 'Leave') return round.quit(); if (round.playing && !/^(Marrow_)?Select/.test(name)) return say('Not during a round.', 3);
  const [, kind, pad] = name.match(/^Button_([A-Z][a-z]+)_?(\d?)$/) || [];
  if (!kind) { const want = name.includes('Marrow') ? 'marrow' : 'maw'; if (!name.startsWith('Pen_')) { player.pick = want; say(`You picked ${want.toUpperCase()}. That is who you are when it is your turn to be the monster. Try it out in The Pen.`, 8); return; } become(player.who === want ? 'sheep' : want); if (player.who === 'maw') sfx.play('Snarl', player.eye.clone().addScaledVector(player.look, .3)); say(TOLD[player.who], 8); }
  else if (kind === 'Clear') dummies = dummies.filter(d => pad && d.pad !== pad - 1 || d.destroy()); else spawn(kind, pad - 1);
}
const TOLD = { sheep: 'You are a sheep again.', maw: 'You are MAW. Grab a sheep with both hands and pull it apart.', get marrow() { return player.vr ? 'You are MARROW. Keep an empty hand squeezed to grow a spear under its wrist. Squeeze and stab a wall with it to climb, or pull it out with the other hand and throw it.' : 'You are MARROW. Hold E to grow spears under your wrists. Hold click at a wall to climb with them, or E pulls one out and click throws it.'; } };
// One dummy to a pad: a new one takes the place of the old
function spawn(kind, k = 0) {
  dummies = dummies.filter(d => d.pad !== k || d.destroy()); const pad = V(...data.pads[k]), to = player.floor.clone().sub(pad), d = new Dummy(world, scene, sheepModel, kind, pad.addScaledVector(UP, .03), Math.atan2(to.x, to.z)); d.pad = k; dummies.push(d); return d;
}
let sheepModel;
const dressed = () => { for (const n in bodies) bodies[n].root.visible = n === player.who; };

// ---- together
// Where your head has to be when you are not the one who moves it: in a monster's hands, caught, or the monster waiting for its turn
const pinAt = V(); let pinOn = false;
function pinned() {
  const y = net.you, to = y.limp ? y.limp.point(TRUNK).addScaledVector(UP, .34) : y.caught ? pinAt : round.phase === 'play' && round.mine && round.frozen > 0 && here === round.map ? (pinOn ? pinAt : player.eye) : null;
  if (!to) { pinOn = false; return null; } if (!pinOn) { pinOn = true; pinAt.copy(player.eye); } return pinAt.lerp(to, .22);
}
const slowed = () => player.monster ? 1 : [1, .6, .4][net.you.lost.length] * (net.you.slow > 0 ? .4 : 1);
let again = 0;      // seconds until a caught sheep is back
function fresh() { net.renew(); dressed(); again = 0; pinOn = false; }
function meet() {
  models.maw.scale.setScalar(1); net = new Net({ world, scene, models, sizes: WHO, body: () => bodies.sheep, here: () => here, me: () => player.floor, spears: () => spears, claws: () => claws,
    mine: () => ({ arms: player.body, who: player.who, ghost: player.ghost, vr: player.vr, steps: player.steps, at: player.body.root.position.clone().addScaledVector(UP, -FLOAT * player.size), yaw: (player.vr ? bodyYaw : player.yaw) + Math.PI, v: player.body.velocity, look: [player.yaw + Math.PI, Math.asin(clamp(player.look.y, -1, 1))] }),
    events: { say, round: (m, from) => round.hear(m, from), changed: (id, here) => { round.joined(id, here); say(here ? 'Someone joined.' : 'Someone left.', 3); room(); }, left: why => { round.reset(); room(); if (why) { say(why, 8); $('status').textContent = why; } },
      free: at => { if (!net.you.caught) goTo(at, player.yaw); dressed(); }, safe: () => player.monster || player.ghost, hurt: () => say('A spear hit you. You are slow until it comes out.', 3), torn: () => { player.kick(); if (!net.you.caught) say(net.you.lost.length > 1 ? 'Both arms are gone. You are very slow.' : 'You lost an arm. You are slower now.', 4); },
      caught: p => { round.hit(p.id); if (p.me) { again = 4; say('You got caught.', 4); } } } });
  round = new Round({ net, say, dummies: () => dummies, places: async m => { if (m !== 'farm') return null; if (!maps.farm) say('Loading the farm…', 20); await farm(); return maps.farm.data; },
    begin: ({ map, at, yaw, monster, ghost, dummies: spots }) => { fresh(); player.ghost = ghost; become(monster ? player.pick : 'sheep'); goMap(map, at, yaw); spears.wipe(); dummies = dummies.filter(d => d.destroy()); pen.copy(map === 'fold' ? new THREE.Box3(V(-13, -.5, -41), V(26, 9, 9)) : PENS.farm); spots.forEach((p, i) => { const d = new Dummy(world, scene, sheepModel, i % 3 ? 'Run' : 'Wander', p.clone(), i); d.pad = -1; dummies.push(d); }); },
    home: () => { fresh(); player.ghost = false; dummies = dummies.filter(d => d.destroy()); become('sheep'); goMap('fold'); pen.copy(PENS.fold); } });
  spears.impale = (i, d, part, at) => claws.impale(i, d, part, at);
  spears.on = { throw: s => net.tell({ t: 'throw', id: s.id, p: [...s.mesh.position.toArray(), ...s.mesh.quaternion.toArray(), ...s.v.toArray(), s.mesh.scale.x] }), hit: (s, d, i) => d.id && net.tell({ t: 'spear', to: d.id, id: s.id, i, at: s.stuck.toArray(), slow: d.slow }), stab: d => d.id && net.tell({ t: 'stab', to: d.id }), pull: s => s.sheep?.id && net.tell({ t: 'pull', to: s.sheep.me ? net.id : s.sheep.id, id: s.id }) };
}
const prey = () => dummies.concat(net.prey);
// The page's own buttons for it
function room() {
  const on = net.on, n = net.everyone.length; $('host').hidden = $('code').hidden = $('join').hidden = on; $('quit').hidden = !on; if (on) { $('status').textContent = `Room ${net.code}: ${n} ${n === 1 ? 'player' : 'players'}${net.host === net.id ? '. You are the host, so keep this page open.' : '.'} Friends join with the code, or this link: `; const a = document.createElement('a'); a.href = a.textContent = location.origin + location.pathname + '#' + net.code; $('status').append(a); }
}
async function open(code) {
  if (code !== undefined && !/^[A-Z]{4}$/.test(code = code.trim().toUpperCase())) { $('status').textContent = 'A room code is four letters.'; return; }
  $('host').disabled = $('join').disabled = true; $('status').textContent = code ? 'Looking for the room…' : 'Making a room…'; try { await net.open(code); round.reset(); room(); if (net.hosting) round.send(); } catch (e) { $('status').textContent = e.message; } $('host').disabled = $('join').disabled = false;
}
function become(who) {
  if (net.you.limp) return; claws.letGo(); spears.clear(); climb = null; const from = player.scale, floor = player.vr ? player.eye.y - .78 * player.size : 0; player.who = who; dressed();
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
  climb = null; for (const h of spears?.hands || []) h.pin = null;
  pinOn = false; player.eye.copy(floor).addScaledVector(UP, player.vr ? .78 * player.size + .03 : (player.who === 'maw' ? 1.02 : .86) * player.size); if (claws) claws.letGo(); if (!player.vr) { player.floor.copy(floor); player.yaw = yaw; pitch = 0; velocity.set(0, 0, 0); return; }
  rig.rotation.y = yaw - headYaw; rig.position.copy(floor).addScaledVector(UP, .78 * player.size + .03).sub(off(headLocal)); bodyYaw = yaw; gorilla.reset(); gorilla.head = rig.position.clone().add(off(headLocal));
}
function hold(at, head, hands) { rig.position.copy(at).sub(head); gorilla.reset(); hands.forEach((h, i) => h && gorilla.hands[i].pos.copy(rig.position).add(off(h.local))); return []; }
let rested = 0;       // turning into MAW moves the hand, which must not press SELECT a second time
function vrStep(dt, head, yaw, look, hands) {
  rested -= dt;
  headLocal.copy(head); headYaw = yaw; const stick = hands[1]?.turn || 0;
  if (Math.abs(stick) > .7 && !turned) { const at = rig.position.clone().add(off(head)); rig.rotation.y -= Math.sign(stick) * Math.PI / 4; bodyYaw -= Math.sign(stick) * Math.PI / 4; rig.position.copy(at).sub(off(head)); gorilla.turn(-Math.sign(stick) * Math.PI / 4); } turned = Math.abs(stick) > (turned ? .4 : .7);
  const h0 = off(head), k = player.size, pin = pinned(), landed = pin ? hold(pin, h0, hands) : gorilla.tick(dt, rig.position, h0, hands.map(h => h && off(h.local)), claws.hands.map((h, i) => !!h.limp || !!spears.hands[i].held), k, player.who === 'maw', spears.hands.map(h => h.pin), slowed());
  const world_ = turnY(rig.rotation.y); player.eye.copy(rig.position).add(off(head)); player.look.copy(look).applyQuaternion(world_); player.yaw = rig.rotation.y + yaw; player.floor.copy(player.eye).addScaledVector(UP, -.78 * k);
  landed.forEach((l, i) => { if (l) { player.steps++; sfx.play('Step', gorilla.hands[i].pos, player.is.step, player.is.pitch); player.buzz({ side: i ? 1 : -1 }, .25, 25); } });
  hands.forEach((h, i) => {
    const c = claws.hands[i], a = player.body.sides[i]; if (!h) { c.palm = null; claws.grip(c, false, prey()); spears.grip(i); a.hold = a.turn = null; a.now = false; a.fist = undefined; touching[i] = null; return; }
    const p = palm[i].copy(gorilla.hands[i].pos), fingers = h.fingers.clone().applyQuaternion(world_), back = h.back.clone().applyQuaternion(world_), t = p.clone().add(off(h.tip)); c.palm = p; c.turn = handTurn(fingers, back); a.hold = p.clone().addScaledVector(fingers, -a.palm * k); a.now = true; a.turn = handTurn(fingers, back); a.fist = (h.close || [h.grip, h.grip, h.grip]).map(x => Math.max(c.limp || spears.hands[i].held ? .8 : .12, x));
    const b = buttonAt(t, .035 * k) || buttonAt(p, .05 * k) || null; if (b && b !== touching[i] && !c.limp && rested <= 0) { rested = .5; press(b); player.buzz(c, .6, 50); } touching[i] = b;
    const spear = spears.grip(i, p, fingers, back, h.grip, !!c.limp); if (player.monster) spear ? c.down = true : claws.grip(c, h.grip > (c.down ? .25 : .4), prey());
  });
  if (player.monster) claws.carry(dt);
  const by = player.yaw - bodyYaw, m = player.who === 'maw'; bodyYaw += clamp(Math.atan2(Math.sin(by), Math.cos(by)), -5 * dt, 5 * dt);
  const arms = player.body, size = player.size; arms.root.quaternion.copy(turnY(bodyYaw + Math.PI)); arms.root.position.copy(player.eye).sub(V(0, m ? .74 : .69, m ? .2 : .1).multiplyScalar(size).applyQuaternion(arms.root.quaternion)); arms.velocity.set(0, 0, 0); arms.hideHead = true; arms.update(dt);
  board.visible = message > 0; board.scale.setScalar(size); const flat = turnY(player.yaw); board.position.lerp(player.eye.clone().add(V(0, .32, -1.5).multiplyScalar(size).applyQuaternion(flat)), Math.min(1, 8 * dt)); board.lookAt(player.eye);
}

// ---- mouse and keyboard
const keys = { held: new Set(), left: false, right: false, click: false, toss: false }; let climb = null, off_ = 0, pitch = 0, velocity = V(), grounded = false, walked = 0, nextHit = 0;
const playing = () => document.pointerLockElement === renderer.domElement;
function lock() { sfx.wake(); renderer.domElement.requestPointerLock()?.catch?.(() => say('Click once more to play.')); }
addEventListener('keydown', e => { if (!playing() || e.repeat) return; keys.held.add(e.code); if (e.code === 'Space') e.preventDefault(); if (e.code === 'KeyF') keys.toss = true; if (e.code === 'KeyE') spears.key(); if (e.code === 'KeyP' && here === 'fold') goTo(PEN, 0); if (e.code === 'KeyR') goTo(start, 0); });
addEventListener('keyup', e => keys.held.delete(e.code)); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousedown', e => { if (!playing()) return; if (e.button === 0) keys.left = keys.click = true; if (e.button === 2) keys.right = true; }); addEventListener('mouseup', e => { if (e.button === 0) keys.left = false; if (e.button === 2) keys.right = false; });
addEventListener('mousemove', e => { if (playing()) { player.yaw -= e.movementX * .0025; pitch = clamp(pitch - e.movementY * .0025, -1.45, 1.45); } });
document.addEventListener('wheel', e => { if (playing() && e.deltaY) claws.scroll(e.deltaY > 0 ? 1 : -1); }, { passive: true });
document.addEventListener('pointerlockchange', () => { const on = playing(); $('menu').classList.toggle('on', !on && ready && !player.vr); $('dot').hidden = !on; keys.held.clear(); keys.left = keys.right = keys.click = keys.toss = false; if (!on) claws?.letGo(); });

// MARROW with a mouse: hold a click at a wall to hang on the grown spears. W and S go up and down, A and D sideways, Space jumps off
function wallAhead() {
  if (!spears.hands.some(h => h.grown >= 1) || spears.holding || claws.full) return null; const dir = V(0, 0, -1).applyQuaternion(turnY(player.yaw)), k = player.size;
  for (const y of [.86, .35]) { const h = world.ray(player.floor.clone().addScaledVector(UP, y * k), dir, 1.15 * k); if (h && Math.abs(h.normal.y) < .5) return { dir, far: h.distance, point: h.point }; } return null;
}
function climbStep(dt, down) {
  const wall = (off_ -= dt) <= 0 && (keys.left || keys.right) ? wallAhead() : null;
  if (!wall) { if (climb && down('KeyW') && (keys.left || keys.right) && off_ <= 0) velocity.copy(climb.dir).multiplyScalar(2).addScaledVector(UP, 3.4); climb = null; return false; }      // past the top edge: up and over
  if (down('Space')) { velocity.copy(wall.dir).multiplyScalar(-3).addScaledVector(UP, 4.5); off_ = .5; climb = null; return true; }
  climb = { ...wall, at: climb?.at || [null, null] }; velocity.set(down('KeyD') - down('KeyA'), 0, 0).multiplyScalar(1.6).applyQuaternion(turnY(player.yaw)).addScaledVector(UP, 2.4 * (down('KeyW') - down('KeyS'))).addScaledVector(wall.dir, clamp((wall.far - .75 * player.size) * 6, -2, 2)); return true;
}
const ray = new THREE.Ray(), onSign = () => { ray.set(player.eye, player.look); return Object.keys(data.boxes).find(n => /^(Vote_|Leave$)/.test(n) && ray.intersectBox(data.boxes[n], V())?.distanceTo(player.eye) < 2.6); };
function mouseStep(dt) {
  const down = c => keys.held.has(c) ? 1 : 0, m = player.monster, big = player.who === 'maw', k = player.size, r = big ? .36 : .28 * Math.min(1.1, k), armed = spears.holding; for (const h of spears.hands) h.grow = !armed && !climb && !!down('KeyE');
  if (m && !armed) { claws.grip(claws.hands[0], keys.left, prey()); claws.grip(claws.hands[1], keys.right, prey()); }
  const pin = pinned(); if (pin) { velocity.set(0, 0, 0); player.floor.copy(pin).addScaledVector(UP, -(big ? 1.02 : .86) * k); }
  const hang = pin || climbStep(dt, down);
  if (!hang) { const want = V(down('KeyD') - down('KeyA'), 0, down('KeyS') - down('KeyW')).normalize().multiplyScalar((big ? 5.5 : 4.6) * (armed ? .45 : 1) * slowed()).applyQuaternion(turnY(player.yaw)), change = want.sub(V(velocity.x, 0, velocity.z)); velocity.add(change.clampLength(0, (grounded ? 40 : 9) * dt));
  velocity.y -= 11 * dt; }
  if (!hang && grounded && down('Space')) velocity.y = 4.8; grounded = false; const balls = [V(0, r + .02, 0), V(0, .95 * k - r, 0)], was = player.floor.clone();
  if (!pin && world.move(player.floor, balls, r, velocity.clone().multiplyScalar(dt), velocity) > .6) grounded = true;
  const moved = player.floor.clone().sub(was).setY(0).length(); if (grounded && (walked += moved) > player.is.stride) { walked = 0; player.steps++; sfx.play('Step', player.floor, player.is.walk, player.is.pitch); }
  if (claws.double) pitch += ((claws.cut === 1 ? -.31 : -.56) - pitch) * (1 - Math.exp(-6 * dt)); kick = Math.max(0, kick - dt * 3.5);
  const flat = turnY(player.yaw); player.eye.copy(player.floor).addScaledVector(UP, big ? 1.02 * k : .86 * k); rig.position.copy(player.eye).add(V(0, 0, big ? -.32 : -.1 * k).applyQuaternion(flat)); rig.rotation.y = 0; rig.scale.setScalar(1);
  camera.position.set(0, 0, 0); camera.rotation.set(pitch + .087 * kick * Math.cos(kick * 14), player.yaw, .07 * kick * Math.sin(kick * 18), 'YXZ'); rig.updateMatrixWorld(true); player.look.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const arms = player.body; arms.root.position.copy(player.floor).addScaledVector(UP, FLOAT * k); arms.root.quaternion.copy(turnY(player.yaw + Math.PI)); arms.root.updateMatrixWorld(true);
  const hit = world.ray(player.eye, player.look, 2.6), button = hit && !claws.full && buttonAt(hit.point, .02) || onSign(), part = !button && m && !armed && !claws.hands.every(h => h.limp) && claws.find(claws.hands[claws.hands[1].limp ? 0 : 1], prey());
  $('aim').textContent = button ? 'Click: ' + (LABEL[button.split('_')[1]] || (button.startsWith('Vote_') ? 'vote for ' + MAPS[button.slice(5)] : button === 'Leave' ? 'back to The Fold' : '') || (w => !button.startsWith('Pen_') ? (player.pick === w.toLowerCase() ? w + ' is your monster' : 'pick ' + w + ' as your monster') : player.who === w.toLowerCase() ? 'go back to a sheep' : 'be ' + w)(button.includes('Marrow') ? 'MARROW' : 'MAW')) : part ? `${claws.hands[0].limp ? 'Right click too: grab the ' : claws.hands[1].limp ? 'Left click too: grab the ' : 'Left or right click: grab the '}${['body', 'head', '', 'arm', '', 'arm'][part.part]}${claws.parts.length > 1 ? '. Scroll: another part' : ''}` : armed ? armed.held.used ? 'Click: drop it' : 'Click: throw it' : m && !climb && wallAhead() ? 'Hold click: climb' : '';
  if (keys.click && (nextHit -= dt) <= 0 && !claws.hands[0].limp) { nextHit = .4; arms.swing(0); if (button) press(button); else if (armed) spears.letGo(armed, player.look.clone().multiplyScalar(9).addScaledVector(UP, .6)); else sfx.play('Swing', player.eye, player.who === 'marrow' ? .08 : .6, big ? .9 : 1.15); } else nextHit -= dt;
  if (keys.toss && m) claws.toss(player.look.clone().multiplyScalar(9).addScaledVector(UP, 2)); keys.click = keys.toss = false;
  if (player.monster) claws.carry(dt);
  arms.sides.forEach((a, i) => { const h = claws.hands[i]; h.palm = null; a.now = false; a.turn = null; a.fist = undefined; a.hold = player.monster && h.limp ? h.at : null; const s = spears.hands[i];
    if (s.held) { const right = V(s.side, 0, 0).applyQuaternion(flat), aim = player.look.clone().setY(player.look.y * .5).normalize(), fingers = V().crossVectors(aim, right).multiplyScalar(s.side).normalize(), at = player.eye.clone().addScaledVector(right, .34 * k).addScaledVector(UP, -.38 * k).addScaledVector(aim, .4 * k); spears.carry(s, at, fingers, right); a.hold = at.clone().addScaledVector(fingers, -a.palm * k); a.turn = handTurn(fingers, right); }
    else if (climb && s.grown >= 1) {                                    // the hands go up the wall one after the other, half a step apart
      const y = .55 * (Math.round((player.eye.y + .12 * k) / .55 + i / 2) - i / 2), to = V(climb.point.x, y, climb.point.z).addScaledVector(V(s.side, 0, 0).applyQuaternion(flat), .27 * k).addScaledVector(climb.dir, -.42 * k), was = climb.at[i];
      if (!was || Math.abs(was.y - y) > .3 && !s.moving) { s.moving = true; spears.stick(s, to); } if (was && Math.abs(was.y - y) < .02) s.moving = false; climb.at[i] = was ? was.lerp(to, 1 - Math.exp(-16 * dt)) : to; a.hold = climb.at[i].clone(); a.turn = handTurn(climb.dir, UP); }
    else if (m && s.grown > .02 && !h.limp) { const right = V(s.side, 0, 0).applyQuaternion(flat), aim = player.look.clone().setY(player.look.y * .5).normalize(); a.hold = player.eye.clone().addScaledVector(right, .36 * k).addScaledVector(UP, -.36 * k).addScaledVector(aim, .3 * k); a.turn = handTurn(aim, UP); } });      // hands up, or the points would be in the floor      // low at the side, arm down, thumb and point forward
  arms.velocity.set(velocity.x, 0, velocity.z).multiplyScalar(grounded ? 1 : 0); arms.hideHead = true; arms.update(dt, camera); board.visible = false;
}

// ---- one frame of everything that is not the player
const safe = V();
function worldStep(dt) {
  if (pinOn) ; else if (world.ray(player.eye, V(0, -1, 0), 40)) safe.copy(player.floor); else goTo(safe.lengthSq() ? safe : start, player.yaw);        // nothing underneath: back to the last good spot
  dummies = dummies.filter(d => d.update(dt, player.floor) || d.destroy()); const n = dt > 1 / 50 ? 2 : 1; world.physics.timestep = dt / n;
  for (let i = 0; i < n; i++) { for (const l of all) l.before_step(); world.physics.step(); for (const l of all) l.after_step(dt / n); }
  net.update(dt); round.update(dt); vote.draw(); if (again > 0 && (again -= dt) <= 0) { const at = net.you.caught && round.playing ? pinAt.clone().addScaledVector(UP, -.8) : null; fresh(); if (round.playing) { player.ghost = true; goTo(world.ray(pinAt, V(0, -1, 0), 4)?.point || at, player.yaw); say('Nobody can see you until the next round.', 6); } else goMap(here); }
  if ($('top').textContent !== round.status) $('top').textContent = round.status; spears.update(dt, prey()); gore.update(dt); for (const h of holograms) h.rotation.y -= .314 * dt; if (message > 0 && (message -= dt) <= 0) $('say').textContent = ''; sfx.ears(player.eye, player.look, UP);
}
let last = 0;
renderer.setAnimationLoop((time, frame) => {
  const dt = clamp((time - last) / 1000, 0, 1 / 25); last = time; clock.value = scene.fog.far = time / 1000 % 3600; if (!ready) return;
  const session = renderer.xr.getSession();
  if (session && frame && dt > 0) {
    const space = renderer.xr.getReferenceSpace(), viewer = frame.getViewerPose(space);
    if (viewer) { const look = V(0, 0, -1).applyQuaternion(Q().copy(viewer.transform.orientation)), head = V().copy(viewer.transform.position); if (Math.hypot(look.x, look.z) > .1) headYaw = Math.atan2(-look.x, -look.z); if (!player.vr) enter(head, headYaw); vrStep(dt, head, headYaw, look, readHands(frame, space, session)); worldStep(dt); }
  } else if ((playing() || net.on) && dt > 0) { mouseStep(dt); worldStep(dt); }
  renderer.render(scene, camera);
});

// A page in the background draws nothing, but a room must go on: the host's clock runs there too
let beat = 0; setInterval(() => { const now = performance.now(), dt = (now - beat) / 1000; beat = now; if (document.hidden && ready && net.on) { round.update(dt); net.update(Math.min(dt, .1)); } }, 1000);
function enter(head, yaw = 0) { headYaw = yaw; const l = renderer.xr.getBaseLayer(); gore.lens((l?.framebufferHeight || l?.textureHeight || innerHeight) / renderer.domElement.height); claws.letGo(); player.vr = true; headLocal.copy(head); rig.scale.setScalar(player.scale); goTo(here === 'fold' && player.monster ? PEN : start, 0); $('menu').classList.remove('on'); say('Swing your arms and push off the floor to move. The Pen is upstairs.', 10); }
renderer.xr.addEventListener('sessionend', () => { claws.letGo(); player.vr = false; gore.lens(1); for (const b of Object.values(bodies)) for (const a of b.sides) { a.hold = a.turn = null; a.now = false; } for (const h of claws.hands) h.palm = null; player.floor.copy(start); player.yaw = 0; velocity.set(0, 0, 0); board.visible = false; fit(); mouseStep(1 / 60); $('menu').classList.add('on'); });
async function startVR() {
  sfx.wake(); $('vr').disabled = true;
  try { const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor'] }); await renderer.xr.setSession(s); } catch (e) { say('VR did not start: ' + e.message, 12); $('how').textContent = 'VR did not start: ' + e.message; } $('vr').disabled = false;
}

// ---- loading, with the ten red blocks
let done = 0; const step = async p => { const r = await p; done++; $('blocks').style.clipPath = `inset(0 ${100 - Math.floor(done / 10 * 10) * 10}% 0 0)`; return r; };
async function load() {
  const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error('missing ' + f); return r; };
  const [w, d, map, holo, sheepRoot, mawRoot, marrowRoot] = await Promise.all([step(get('./models/fold.col').then(r => r.arrayBuffer()).then(World.make)), step(get('./models/fold.json').then(r => r.json())), step(model('fold')), step(model('holo')), step(model('sheep')), step(model('maw')), model('marrow'), step(sfx.load())]);
  world = w; data = d; data.boxes = {}; for (const n in d.buttons) data.boxes[n] = new THREE.Box3(V(...d.buttons[n][0]), V(...d.buttons[n][1])); sheepModel = sheepRoot; setup(world, scene, sheepModel); await step(gore.load(world, scene));
  const g = new THREE.Group(); g.add(map, holo, dome(), sparks(), glows(data.lamps), mirror(data.mirror, () => player.body, [board])); scene.add(g); maps.fold = { group: g, solid: world.map, data }; holograms = holo.children.filter(o => ['Maw_Hologram', 'Marrow_Hologram'].includes(o.name)); const { clone } = await import('./lib/SkeletonUtils.js'), { dress } = await import('./limp.js');
  models = { sheep: sheepModel, maw: clone(mawRoot), marrow: clone(marrowRoot) }; const mine = clone(sheepModel); dress(mine, () => true); bodies.sheep = new Arms(mine); bodies.maw = new Arms(mawRoot, .5, .28); bodies.marrow = new Arms(marrowRoot, .36, .16); mawRoot.scale.setScalar(WHO.maw.size); marrowRoot.scale.setScalar(WHO.marrow.size); scene.add(mine, mawRoot, marrowRoot); gorilla = new Gorilla(world); claws = new Claws(world, player); spears = new Spears(world, scene, player); meet(); vote = sign(V(3.1, 0, 4.1), 'VOTE FOR A MAP', Object.keys(MAPS).map(m => ['Vote_' + m, () => `${MAPS[m]}   ${round.tally[m] || ''}`]), () => round.count >= 0 ? `Starting in ${Math.ceil(round.count)}` : 'Touch a map. Everyone votes, then it starts.'); g.add(vote.group); Object.assign(data.boxes, vote.boxes); become('sheep'); player.floor.copy(START); await step();
  mouseStep(1 / 60); renderer.compile(scene, camera); await step(); ready = true; $('black').remove(); $('menu').classList.add('on');
  const vr = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false); $('vr').disabled = !vr; $('vr').textContent = vr ? 'Enter VR' : isSecureContext ? 'No VR headset found' : 'VR needs an https link'; $('vr').onclick = startVR; $('pc').onclick = lock; $('host').onclick = () => open(); $('join').onclick = () => open($('code').value); $('quit').onclick = () => { net.leave(); $('status').textContent = ''; }; $('code').value = location.hash.slice(1, 5).toUpperCase(); $('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); }; setTimeout(() => farm().catch(() => {}), 2000);
}
load().catch(e => { $('error').textContent = 'Could not load the game: ' + e.message; console.error(e); });
window.game = { fresh, open, get net() { return net; }, get round() { return round; }, farm, goMap, maps, get here() { return here; }, THREE, V, Q, renderer, scene, camera, rig, player, keys, pen, all, gore, sfx, PEN, START, TRUNK, press, spawn, goTo, vrStep, mouseStep, worldStep, enter, bodies, become, get claws() { return claws; }, get spears() { return spears; }, get dummies() { return dummies; }, get gorilla() { return gorilla; }, get world() { return world; }, get pitch() { return pitch; }, set pitch(p) { pitch = p; }, get data() { return data; }, get ready() { return ready; }, get maw() { return bodies.maw; }, get sheep() { return bodies.sheep; } };
