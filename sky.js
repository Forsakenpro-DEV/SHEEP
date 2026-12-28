// The night outside and the fire inside. Both run on one clock.
import * as THREE from 'three';

export const clock = { value: 0 };

// Painted by looking direction, so windows and the open doors look out on a real place: moon and clouds far off, three rows of pines at their own distance, rain in front.
const paint = `
varying vec3 vAt; uniform float time;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float grid(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(grid(i), grid(i + vec2(1, 0)), f.x), mix(grid(i + vec2(0, 1)), grid(i + vec2(1, 1)), f.x), f.y); }
vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255., vec3(2.2)); }
// Where the look meets a round wall this far from the middle of the building: x along it from 0 to 1, y metres above the ground
vec2 wall(vec3 d, float far) {
  vec2 o = cameraPosition.xz - vec2(0., -10.); float a = max(dot(d.xz, d.xz), 1e-4), b = dot(o, d.xz), t = (-b + sqrt(max(0., b * b - a * (dot(o, o) - far * far)))) / a; vec2 q = o + d.xz * t;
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
  vec3 d = normalize(vAt - cameraPosition), c = mix(rgb(58., 104., 160.), rgb(17., 32., 68.), smoothstep(-.02, .75, d.y));
  vec3 moon = normalize(vec3(-.36, .47, -1.)); float near = acos(clamp(dot(d, moon), -1., 1.));
  c += rgb(120., 150., 200.) * .9 * exp(-near * 7.); vec2 s = d.xz / max(d.y, .08) * 1.3 + time * .012; float cloud = noise(s) * .55 + noise(s * 2.3 + 4.) * .3 + noise(s * 5.1) * .15;
  c = mix(c, rgb(225., 232., 240.) * (.9 - .22 * noise(d.xy * 60.)), smoothstep(.062, .058, near)); c = mix(c, mix(rgb(24., 42., 80.), rgb(104., 134., 178.), .75 * exp(-near * 3.5)), smoothstep(.42, .75, cloud) * smoothstep(.05, .3, d.y) * .8);
  c = mix(c, rgb(47., 85., 134.), pines(d, 66., 6.5, 17., 11.)); c = mix(c, rgb(31., 58., 102.), pines(d, 48., 5.5, 12.5, 47.)); c = mix(c, rgb(16., 32., 62.), pines(d, 34., 4.6, 8.5, 83.));
  c += rgb(150., 185., 225.) * (.34 * rain(d, 30., 620., 5.) + .22 * rain(d, 44., 1300., 31.));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;
const shader = (at, side) => new THREE.ShaderMaterial({ uniforms: { time: clock }, vertexShader: `varying vec3 vAt; void main() { ${at} }`, fragmentShader: paint, side });
export const night = () => shader('vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.);', THREE.FrontSide);
export function dome() {                                                 // everything beyond the windows' own panes: behind all else, wherever you stand
  const m = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), shader('vAt = cameraPosition + position; gl_Position = (projectionMatrix * viewMatrix * vec4(vAt, 1.)).xyww;', THREE.BackSide)); m.frustumCulled = false; m.renderOrder = 1; m.material.depthWrite = false; return m;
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
export function sparks() {
  const n = 26, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i + Math.random()), 1));
  const m = new THREE.ShaderMaterial({ uniforms: { time: clock }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `uniform float time; attribute float seed; varying float vLife; float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() { float t = time * (.35 + .3 * hash(seed)) + hash(seed + 9.); vLife = fract(t); float k = floor(t) + seed; vec3 p = ${HEARTH} + vec3((hash(k) - .5) * 1. + .12 * sin(vLife * 9. + k), .1 + vLife * 1.35, (hash(k + 5.) - .5) * .35 + .12 * vLife); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(projectionMatrix[1][1] * 9. / -v.z, 1., 14.) * (1. - .6 * vLife); }`,
    fragmentShader: 'varying float vLife; void main() { if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(1., .55 - .35 * vLife, .12, 1.) * (1. - vLife); }' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
