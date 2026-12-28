// The mirror in the lobby: shows the room, and you with your head on. Drawn once for each eye, and only while someone is near enough to look into it.
import * as THREE from 'three';
import { Reflector } from './lib/Reflector.js';

const NEAR = 11, shader = {
  name: 'Mirror', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vAt; void main() { vUv = textureMatrix * vec4(position, 1.); vAt = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec4 vUv; varying vec2 vAt; void main() { gl_FragColor = vec4(texture2DProj(tDiffuse, vUv).rgb * vec3(.86, .92, .95) * mix(1., .55, smoothstep(.8, 1., length(vAt))), 1.);\n#include <colorspace_fragment>\n}'
};
// spot: { at, wide, tall } from the map, facing +x. body(): the arms of whoever is playing. hide: things that are only for the player's own eyes
export function mirror(spot, body, hide) {
  const m = new Reflector(new THREE.CircleGeometry(1, 40), { shader, textureWidth: 640, textureHeight: 1024, multisample: 0 }), draw = m.onBeforeRender, from = new THREE.Vector3();
  m.scale.set(spot.wide / 2, spot.tall / 2, 1); m.position.set(...spot.at); m.rotation.y = Math.PI / 2; m.updateMatrixWorld(true); let inside = false;
  m.onBeforeRender = function (renderer, scene, camera) {
    if (inside || from.setFromMatrixPosition(camera.matrixWorld).distanceTo(m.position) > NEAR) return; inside = true;
    const b = body(), neck = b.bones.Neck, small = neck?.scale.x ?? 1, shown = hide.map(o => o.visible), skins = []; b.root.traverse(o => { if (o.isSkinnedMesh) skins.push(o); });
    hide.forEach(o => { o.visible = false; }); if (neck) { neck.scale.setScalar(1); neck.updateMatrixWorld(true); }
    draw.call(m, renderer, scene, camera);
    hide.forEach((o, i) => { o.visible = shown[i]; }); if (neck) { neck.scale.setScalar(small); neck.updateMatrixWorld(true); for (const s of skins) s.skeleton.update(); }      // the rest of the real picture still needs the head off
    inside = false;
  };
  return m;
}
