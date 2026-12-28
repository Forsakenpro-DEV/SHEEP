// The night outside and the fire inside. Both run on one clock.
import * as THREE from 'three';

export const clock = { value: 0 };

// Dark fog, only on the farm: thicker near the ground, drifting in banks. It takes the place of three's own fog, so every material has it. Of THREE.Fog's numbers near is how thick it is (0: none) and far is the time
const fogged = `float bank(vec2 p, float t) { return .5 + .25 * sin(p.x * .11 + t * .13 + 1.7 * sin(p.y * .07)) + .25 * sin(p.y * .13 - t * .1 + 1.3 * sin(p.x * .05 + t * .05)); }
float fogAt(vec3 at, float thick, float t) { vec3 r = at - cameraPosition; float n = length(r), low = exp(-.38 * max(0., (at.y + cameraPosition.y) * .5 + .5)); return 1. - exp(-pow(n * thick * (.62 + 1.5 * low * bank(at.xz, t)), 1.35)); }
`;
export const MIST = new THREE.Color(.0085, .0130, .0215), mist = { value: .078 };
Object.assign(THREE.ShaderChunk, { fog_pars_vertex: '#ifdef USE_FOG\n varying vec3 vFogAt;\n#endif', fog_vertex: '#ifdef USE_FOG\n vFogAt = (inverse(viewMatrix) * mvPosition).xyz;\n#endif',
  fog_pars_fragment: `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 vFogAt;\n${fogged}#endif`, fog_fragment: '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogAt(vFogAt, fogNear, fogFar));\n#endif' });

// A real sky (Poly Haven's Kloppenheim 07, CC0) seen by looking direction, so windows and the open doors look out on a real place. Three rows of pines stand in front of it at their own distance, and rain.
const paint = `
varying vec3 vAt; uniform float time; uniform sampler2D sky;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255., vec3(2.2)); }
// Where the look meets a round wall this far from the middle of the building: x along it from 0 to 1, y metres above the ground
vec2 wall(vec3 d, float far) {
  vec2 o = cameraPosition.xz - vec2(6., -16.); float a = max(dot(d.xz, d.xz), 1e-4), b = dot(o, d.xz), t = (-b + sqrt(max(0., b * b - a * (dot(o, o) - far * far)))) / a; vec2 q = o + d.xz * t;
  return vec2(atan(q.y, q.x) / 6.28318 + .5, cameraPosition.y + d.y * t + .4);
}
float pines(vec3 d, float far, float wide, float tall, float seed) {
  vec2 q = wall(d, far); float n = floor(6.28318 * far / wide), u = q.x * n, m = 0., soft = .0025 * far / wide;
  for (int i = -1; i < 2; i++) {
    float c = floor(u) + float(i), k = mod(c, n) + seed, y = q.y / (tall * (.6 + .7 * hash(k))); if (y > 1.) continue;
    float tier = fract(y * 5.), w = (1. - y) * (.62 + .2 * hash(k + 7.)) * (1.12 - .42 * tier), x = abs(u - c - .5 - .5 * (hash(k + 3.) - .5)); m = max(m, smoothstep(soft, -soft, x - w));
  }
  return max(m, smoothstep(.05, -.05, q.y - tall * .12));
}
float rain(vec3 d, float far, float n, float seed) {
  vec2 q = wall(d, far); float u = q.x * n + q.y * .05, c = floor(u), y = q.y / 3.2 + time * (3.4 + hash(c + seed)) + hash(c * 1.7 + seed) * 9.;
  return step(.55, hash(floor(y) * 3.1 + c + seed)) * smoothstep(.16, .0, fract(y)) * smoothstep(.09, .03, abs(fract(u) - .5));
}
void main() {
  vec3 d = normalize(vAt - cameraPosition), c = texture2D(sky, vec2(fract(atan(d.x, -d.z) / 6.28318 + .6045 + .058), acos(clamp(d.y, -1., 1.)) / 3.14159 / .53)).rgb * 1.15;      // turned so the moon stands in the left window over the hearth
  c = mix(c, rgb(38., 56., 92.), pines(d, 66., 6.5, 17., 11.)); c = mix(c, rgb(23., 37., 66.), pines(d, 48., 5.5, 12.5, 47.)); c = mix(c, rgb(9., 16., 32.), pines(d, 34., 4.6, 8.5, 83.));
  c += rgb(150., 185., 225.) * (.34 * rain(d, 30., 620., 5.) + .22 * rain(d, 44., 1300., 31.));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;
const picture = { value: null };
export const setSky = t => { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; picture.value = t; };
const shader = (at, side) => new THREE.ShaderMaterial({ uniforms: { time: clock, sky: picture }, vertexShader: `varying vec3 vAt; void main() { ${at} }`, fragmentShader: paint, side });
export const night = () => shader('vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.);', THREE.FrontSide);
export function dome() {                                                 // everything beyond the windows' own panes: behind all else, wherever you stand
  const m = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), shader('vAt = cameraPosition + position; gl_Position = (projectionMatrix * viewMatrix * vec4(vAt, 1.)).xyww;', THREE.BackSide)); m.frustumCulled = false; m.renderOrder = 1; m.material.depthWrite = false; return m;
}

// The farm's sky: Poly Haven's Kloppenheim 02 (CC0), a real night with stars and a low moon, sinking into the fog
const stars = 'uniform sampler2D sky; vec3 night(vec3 d) { vec3 c = texture2D(sky, vec2(fract(atan(d.x, -d.z) / 6.28318 + .5977 + .0695), 2. * acos(clamp(d.y, 0., 1.)) / 3.14159)).rgb; return c * .5; }\n';
export async function farmDome(sky) {
  sky.wrapS = THREE.RepeatWrapping; sky.wrapT = THREE.ClampToEdgeWrapping; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  const m = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.ShaderMaterial({ uniforms: { sky: { value: sky }, mist: { value: MIST } }, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = (projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.)).xyww; }',
    fragmentShader: `varying vec3 vAt; uniform vec3 mist; ${stars} void main() { vec3 d = normalize(vAt); gl_FragColor = vec4(mix(night(d), mist, exp(-pow(max(d.y, 0.) * 2.1, 2.2))), 1.);\n #include <colorspace_fragment>\n }` })); m.frustumCulled = false; m.renderOrder = 1; return m;
}
// The pond: the sky upside down, broken by ripples
export const pond = sky => new THREE.ShaderMaterial({ uniforms: { sky: { value: sky }, mist: { value: MIST }, thick: mist, time: clock }, vertexShader: 'varying vec3 vAt; void main() { vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }',
  fragmentShader: `varying vec3 vAt; uniform vec3 mist; uniform float thick, time; ${fogged}${stars} void main() { vec3 d = normalize(vAt - cameraPosition), n = normalize(vec3(.035 * sin(vAt.x * 3.1 + time * .9 + sin(vAt.z * 2.3)) + .02 * sin(vAt.z * 7.3 - time * 1.4), 1., .035 * sin(vAt.z * 3.7 - time * .8 + sin(vAt.x * 1.9)))), r = reflect(d, n); r.y = abs(r.y);
    float edge = pow(1. - max(0., -d.y), 3.); gl_FragColor = vec4(mix(mix(vec3(.002, .004, .006), night(r), .25 + .75 * edge), mist, fogAt(vAt, thick, time)), 1.);\n #include <colorspace_fragment>\n }` });
// The farm's ground: grass, worn down to earth where the picture of the paths says so, blade by blade
export function ground(material, dirt, paths) {
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, { dirt: { value: dirt }, paths: { value: paths } }); s.vertexShader = 'varying vec2 vOn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOn = position.xz;');
    s.fragmentShader = 'varying vec2 vOn; uniform sampler2D dirt, paths;\n' + s.fragmentShader.replace('#include <map_fragment>', `vec3 green = texture2D(map, vMapUv).rgb * (.55 + .9 * texture2D(map, vMapUv * .137).g / .3 * .5), brown = texture2D(dirt, vMapUv * 1.25).rgb * (.6 + .8 * texture2D(dirt, vMapUv * .19).r);
      float bare = texture2D(paths, vec2(vOn.x / 140. + .5, .5 + vOn.y / 140.)).r; bare = smoothstep(-.12, .12, bare - .5 + (brown.r - green.g) * 1.6); diffuseColor.rgb *= mix(green, brown, bare);`);
  }; return material;
}

const HEARTH = 'vec3(0., .3, -7.75)', flicker = 'uniform float time; float flick() { return .55 * sin(time * 9.1) * sin(time * 5.3 + 1.) + .3 * sin(time * 17.3 + 2.) * sin(time * 3.1) + .15 * sin(time * 29.); }';
// The flames are part of the map: tongues in the hearth stretch, lean and lick, candle flames only tremble
export function burn(material) {
  material.onBeforeCompile = s => {
    s.uniforms.time = clock; s.vertexShader = 'uniform float time; varying float vHigh;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      bool hearth = abs(transformed.x) < .8 && transformed.z < -7.3; float h = max(0., transformed.y - .3), own = floor(transformed.x * 2.4 + 20.) + floor(-transformed.z * 6.); vHigh = hearth ? h : .5;
      if (hearth) { h *= 1. + .26 * sin(time * 8.3 + own * 2.1) + .16 * sin(time * 13.7 + own * 4.7); transformed.y = min(transformed.y, .3) + h; transformed.x += h * (.13 * sin(time * 6.1 - h * 5. + own) + .07 * sin(time * 11.3 - h * 9. + own * 3.)); transformed.z += h * .09 * sin(time * 7.7 - h * 6. + own * 1.7); }
      else { transformed.x += .007 * sin(time * 7. + position.x * 40.); transformed.y += .008 * sin(time * 11. + position.x * 23.); }`);
    s.fragmentShader = 'varying float vHigh;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(1.25, 1.35, 1.5), vec3(1., .5, .35), smoothstep(0., 1.15, vHigh));');
  }; return material;
}
// The room near the hearth breathes with the fire
export function lit(material) {
  material.onBeforeCompile = s => {
    s.uniforms.time = clock; s.vertexShader = 'varying vec3 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = position;');
    s.fragmentShader = `varying vec3 vAt; ${flicker}\n` + s.fragmentShader.replace('lightMapTexel.rgb * lightMapIntensity', `lightMapTexel.rgb * lightMapIntensity * (1. + flick() * .5 / (1. + .09 * dot(vAt - ${HEARTH}, vAt - ${HEARTH})))`);
  }; return material;
}
// The glow around every lantern and candle: one soft disc each, always facing you, breathing a little
export function glows(lamps, thick = { value: 0 }) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('lamp', new THREE.InstancedBufferAttribute(new Float32Array(lamps.flat()), 4)); g.instanceCount = lamps.length;
  const m = new THREE.ShaderMaterial({ uniforms: { time: clock, thick }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `uniform float time, thick; attribute vec4 lamp; varying vec2 vAt; varying float vLit; void main() { vAt = position.xy * 2.; float k = lamp.x * 3.1 + lamp.z * 1.7; vLit = 1. + .07 * sin(time * 7.3 + k) + .05 * sin(time * 12.1 + k * 2.);
      vec4 v = viewMatrix * vec4(lamp.xyz, 1.); float far = length(v.xyz); v.xyz *= 1. - min(.22, far * .3) / far; v.xy += position.xy * lamp.w * (1. + thick * 45.); vLit *= exp(-far * thick * .9) * (1. - thick * 9.); gl_Position = projectionMatrix * v; vLit *= smoothstep(.15, .8, far); }`,
    fragmentShader: 'varying vec2 vAt; varying float vLit; void main() { float r = length(vAt); if (r > 1.) discard; float a = 1. - r; gl_FragColor = vec4(vec3(1., .5, .16) * (a * a * .34 + pow(a, 7.) * .75) * vLit, 1.); }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; return o;
}
export function sparks() {
  const n = 26, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i + Math.random()), 1));
  const m = new THREE.ShaderMaterial({ uniforms: { time: clock }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `uniform float time; attribute float seed; varying float vLife; float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() { float t = time * (.35 + .3 * hash(seed)) + hash(seed + 9.); vLife = fract(t); float k = floor(t) + seed; vec3 p = ${HEARTH} + vec3((hash(k) - .5) * 1. + .12 * sin(vLife * 9. + k), .1 + vLife * 1.35, (hash(k + 5.) - .5) * .35 + .12 * vLife); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(projectionMatrix[1][1] * 9. / -v.z, 1., 14.) * (1. - .6 * vLife); }`,
    fragmentShader: 'varying float vLife; void main() { if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(1., .55 - .35 * vLife, .12, 1.) * (1. - vLife); }' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
