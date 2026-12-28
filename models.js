// Loads the models and gives them cheap materials: the map carries its own baked light, everything that moves gets two simple lamps.
import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { night, burn, lit, setSky, clock, pond, ground } from './sky.js';

const files = { Beam: 'png', Palette: 'png', Sheep_Palette: 'png', Dot: 'png', Gore_Splat: 'png', Palette_Farm: 'png', Farm_Dirt: 'png' };
const flat = { Fold_ember: 0xff4a12, Fold_flame: 0xff7a10, Fold_flame_in: 0xffc040, Fold_lamp: 0xffb85a };
const other = { 'Maw | Palette': 'Maw_Texture', 'Maw | Eyes': 'Maw_Texture', 'Marrow | Body': 'Marrow_Texture', 'Marrow | Eyes': 'Marrow_Texture', 'Sheep | Palette': 'Sheep_Palette', 'Sheep | Skin Texture': 'Sheep_Skin', 'Wool | Player Tint': 'Sheep_Wool', Gore_Palette: 'Sheep_Palette', Gore_Skin: 'Sheep_Skin', Gore_Wool: 'Sheep_Wool' };
const textures = {}, made = {}, images = new THREE.TextureLoader();

export function picture(name, color = true) {
  return textures[name] ??= new Promise((ok, bad) => images.load(`./img/${name}.${files[name] || 'jpg'}`, t => {
    t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace;
    if (/Palette/.test(name)) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; } ok(t);
  }, undefined, () => bad(new Error('missing picture ' + name))));
}

// Solid from outside, so nothing inside the head shines through. Thin dark lines creep upward, edges glow, and it flickers a little
const hologram = map => new THREE.ShaderMaterial({ uniforms: { map: { value: map }, time: clock },
  vertexShader: 'varying vec2 vUv; varying vec3 vAt, vN; void main() { vUv = uv; vAt = (modelMatrix * vec4(position, 1.)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }',
  fragmentShader: `uniform sampler2D map; uniform float time; varying vec2 vUv; varying vec3 vAt, vN;
void main() {
  vec3 c = texture2D(map, vUv).rgb, n = normalize(vN); float bright = sqrt(dot(c, vec3(.35, .5, .15))), blood = smoothstep(.05, .2, c.r - max(c.g, c.b) * 1.6);
  vec3 blue = mix(vec3(.004, .03, .075), vec3(.10, .52, .85), smoothstep(.12, .95, bright)) * (.5 + .5 * clamp(dot(n, normalize(vec3(.3, .8, .5))) * .6 + .5, 0., 1.)); blue = mix(blue, vec3(.02, .10, .30), blood * .6);
  float edge = pow(1. - abs(dot(n, normalize(cameraPosition - vAt))), 2.6); blue += vec3(.06, .50, .80) * edge;
  float y = vAt.y * 46. - time * .9, wide = fwidth(y), line = smoothstep(.30, .42, abs(fract(y) - .5)); blue *= 1. - .62 * mix(line, .32, smoothstep(.25, .7, wide));      // too far away to tell the lines apart: an even shade, no crawling patterns
  blue *= 1. + .35 * smoothstep(.93, 1., sin(vAt.y * 2.2 - time * 1.4)); blue *= .95 + .05 * sin(time * 23.) * sin(time * 7.3);
  gl_FragColor = vec4(blue, 1.);
  #include <colorspace_fragment>
}` });
const light = async (name = 'Light') => { const t = await picture(name); t.channel = 1; return t; };
const material = name => made[name] ??= (async () => {
  const B = THREE.MeshBasicMaterial;
  if (name.startsWith('Fold_flame')) return burn(new B({ color: flat[name] }));
  if (flat[name]) return new B({ color: flat[name] });
  if (name.startsWith('Fold_Hologram')) return hologram(await picture(name.endsWith('Marrow') ? 'Marrow_Texture' : 'Maw_Texture'));
  if (name === 'Fold_Beam') return new B({ map: await picture('Beam'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  if (name === 'Fold_Night') { setSky(await picture('Sky')); return night(); }
  if (name === 'Farm_flame_in') return burn(new B({ color: flat.Fold_flame_in }));
  if (name === 'Farm_Water') return pond(await picture('Sky_Farm'));
  if (name.startsWith('Farm_')) {
    const kind = name.slice(5), m = new B({ map: await picture({ Plant: 'Palette_Farm', Palette: 'Palette_Farm', Lantern: 'Iron' }[kind] || kind), lightMap: await light('Light_Farm'), lightMapIntensity: Math.PI, side: kind === 'Plant' ? THREE.DoubleSide : THREE.FrontSide });
    return kind === 'Grass' ? ground(m, await picture('Dirt'), await picture('Farm_Dirt', false)) : m;
  }
  if (name === 'Fold_Projector') return new B({ map: await picture(name.slice(5)) });
  if (name.startsWith('Fold_')) return lit(new B({ map: await picture(name.slice(5)), lightMap: await light(), lightMapIntensity: Math.PI }));
  if (name === 'Gore_Red' || name === 'Gore') return new THREE.MeshPhongMaterial({ map: await picture('Gore_Base'), normalMap: await picture('Gore_Normal', false), color: new THREE.Color(1.5, 1.3, 1.3), specular: 0x664444, shininess: 40 });
  const map = await picture(other[name] || (() => { throw new Error('no picture for material ' + name); })());
  return name.endsWith('| Eyes') ? new B({ map }) : new THREE.MeshLambertMaterial({ map });
})();

export async function model(name) {
  const root = (await new GLTFLoader().loadAsync(`./models/${name}.glb`)).scene, jobs = [];
  root.traverse(o => { if (o.isMesh) { o.frustumCulled = !o.isSkinnedMesh; jobs.push(material(o.material.name).then(m => { o.material = m; })); } });
  await Promise.all(jobs); root.updateMatrixWorld(true); return root;
}
