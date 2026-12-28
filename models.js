// Loads the models and gives them cheap materials: the map carries its own baked light, everything that moves gets two simple lamps.
import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { night, burn, lit, setSky } from './sky.js';

const files = { Beam: 'png', Palette: 'png', Sheep_Palette: 'png', Dot: 'png', Gore_Splat: 'png' };
const flat = { Fold_ember: 0xff4a12, Fold_flame: 0xff7a10, Fold_flame_in: 0xffc040, Fold_lamp: 0xffb85a, Fold_holo_edge: 0x38c8ff };
const other = { 'Maw | Palette': 'Maw_Texture', 'Maw | Eyes': 'Maw_Texture', 'Sheep | Palette': 'Sheep_Palette', 'Sheep | Skin Texture': 'Sheep_Skin', 'Wool | Player Tint': 'Sheep_Wool', Gore_Palette: 'Sheep_Palette', Gore_Skin: 'Sheep_Skin', Gore_Wool: 'Sheep_Wool' };
const textures = {}, made = {}, images = new THREE.TextureLoader();

export function picture(name, color = true) {
  return textures[name] ??= new Promise((ok, bad) => images.load(`./img/${name}.${files[name] || 'jpg'}`, t => {
    t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace;
    if (/Palette/.test(name)) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; } ok(t);
  }, undefined, () => bad(new Error('missing picture ' + name))));
}

const light = async () => { const t = await picture('Light'); t.channel = 1; return t; };
const material = name => made[name] ??= (async () => {
  const B = THREE.MeshBasicMaterial;
  if (name.startsWith('Fold_flame')) return burn(new B({ color: flat[name] }));
  if (flat[name]) return new B({ color: flat[name] });
  if (name === 'Fold_Hologram') return new B({ map: await picture('Hologram'), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false });
  if (name === 'Fold_Beam') return new B({ map: await picture('Beam'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  if (name === 'Fold_Night') { setSky(await picture('Sky')); return night(); }
  if (name === 'Fold_Projector') return new B({ map: await picture(name.slice(5)) });
  if (name.startsWith('Fold_')) return lit(new B({ map: await picture(name.slice(5)), lightMap: await light(), lightMapIntensity: Math.PI }));
  if (name === 'Gore_Red' || name === 'Gore') return new THREE.MeshPhongMaterial({ map: await picture('Gore_Base'), normalMap: await picture('Gore_Normal', false), color: new THREE.Color(1.5, 1.3, 1.3), specular: 0x664444, shininess: 40 });
  const map = await picture(other[name] || (() => { throw new Error('no picture for material ' + name); })());
  return name === 'Maw | Eyes' ? new B({ map }) : new THREE.MeshLambertMaterial({ map });
})();

export async function model(name) {
  const root = (await new GLTFLoader().loadAsync(`./models/${name}.glb`)).scene, jobs = [];
  root.traverse(o => { if (o.isMesh) { o.frustumCulled = !o.isSkinnedMesh; jobs.push(material(o.material.name).then(m => { o.material = m; })); } });
  await Promise.all(jobs); root.updateMatrixWorld(true); return root;
}
