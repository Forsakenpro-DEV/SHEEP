// Sounds by name, from SealedMine: play('Tear', position). Tear_1, Tear_2 and so on are versions of Tear, never the same twice in a row.
const names = 'Click Flop_1 Flop_2 Flop_3 Grab Guts_1 Guts_2 Guts_3 Impact_1 Impact_2 Impact_3 Impact_4 Snarl_1 Snarl_2 Snarl_3 Snarl_4 Splat_1 Splat_2 Splat_3 Splat_4 Splat_5 Step Stretch_1 Stretch_2 Swing_1 Swing_2 Swing_3 Tear_1 Tear_2 Tear_3 Tear_4 Tear_5 Tear_6 Throw'.split(' ');
const byName = {}; let ctx, quiet, playing = 0; export const played = {};
export async function load() {
  ctx = new AudioContext(); quiet = ctx.createGain(); quiet.connect(ctx.destination);
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake);
  await Promise.all(names.map(async n => { const r = await fetch(`./sounds/${n}.mp3`); if (!r.ok) throw new Error('missing sound ' + n); (byName[n.split('_')[0]] ??= []).push(await ctx.decodeAudioData(await r.arrayBuffer())); }));
}
export function wake() { if (ctx?.state === 'suspended') ctx.resume(); }     // browsers keep a page silent until you touch it
export function ears(p, f, u) {
  const l = ctx.listener; if (!l.positionX) { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); return; }
  [l.positionX, l.positionY, l.positionZ, l.forwardX, l.forwardY, l.forwardZ, l.upX, l.upY, l.upZ].forEach((x, i) => { x.value = [p.x, p.y, p.z, f.x, f.y, f.z, u.x, u.y, u.z][i]; });
}
export function play(name, at, volume = 1, pitch = 1, big = false) {
  const all = byName[name]; if (!all) throw new Error('no sound called ' + name); played[name] = (played[name] || 0) + 1; if (ctx.state !== 'running' || playing > 23 && !big) return null;
  const buffer = all.splice(Math.floor(Math.random() * Math.max(1, all.length - 1)), 1)[0]; all.push(buffer);
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createPanner(); s.buffer = buffer; s.playbackRate.value = pitch * (.94 + Math.random() * .12); g.gain.value = volume;
  Object.assign(p, { panningModel: 'equalpower', distanceModel: 'linear', refDistance: big ? 2.5 : 1.2, maxDistance: 32 }); p.setPosition(at.x, at.y, at.z); s.connect(g).connect(p).connect(big ? ctx.destination : quiet); playing++; s.onended = () => { playing--; p.disconnect(); }; s.start(); return s;
}
export function big(name, at) { play(name, at, 1, .95, true); const t = ctx.currentTime; quiet.gain.cancelScheduledValues(t); quiet.gain.setValueAtTime(.3, t); quiet.gain.linearRampToValueAtTime(1, t + .45); }   // everything else ducks under it
