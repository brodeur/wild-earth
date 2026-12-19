// The csmShadow case of the function test page (fnTest.js): each renderer renders three cascade maps of the same
// caster scene (boxes on open ground) into shadows.js's kind of target (a WebGLRenderTarget with a compared
// DepthTexture), its cascade cameras in its own coordinates and the matrices made as Shadows.update makes them
// (BIAS * projection * view), then reads them through csmShadow over a grid of ground points: the GLSL's on
// WebGLRenderer, gpu/shadows.js's on WebGPURenderer and on its WebGL2 fallback. The cascades are smaller than the
// game's (40, 120 and 400 m) so one 1 km grid crosses all three and both blend bands.
import * as THREE from 'three';
import { vec3, vec4, float } from 'three/tsl';
import { uniforms as atmo } from '../atmosphere.js';
import { csmShadow, shadowCoordinates } from './shadows.js';

const CASC = [{ range: 40, size: 256 }, { range: 120, size: 256 }, { range: 400, size: 128 }];
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

function casterScene() {
  const scene = new THREE.Scene(), mat = new THREE.MeshBasicMaterial({ colorWrite: false });
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 900; i++) {
    const r = 4 + 560 * rnd() ** 1.5, a = rnd() * 6.2832, h = 2 + 38 * rnd(), w = 2 + 18 * rnd();
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (0.5 + rnd())), mat);
    b.position.set(Math.cos(a) * r, h / 2 - 0.5, Math.sin(a) * r); b.rotation.y = rnd() * 3; b.updateMatrixWorld();
    scene.add(b);
  }
  return scene;
}

const targets = new Map();
let scene = null;
// the maps and matrices for one renderer (WebGLRenderer or WebGPURenderer), into atmo's shared objects
export function setupShadows(renderer) {
  scene ||= casterScene();
  if (renderer.isWebGPURenderer) shadowCoordinates(renderer);
  let rts = targets.get(renderer);
  if (!rts) {
    rts = CASC.map(c => {
      const depth = new THREE.DepthTexture(c.size, c.size, THREE.UnsignedIntType);
      depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.compareFunction = THREE.LessEqualCompare;
      return new THREE.WebGLRenderTarget(c.size, c.size, { format: THREE.RedFormat, depthBuffer: true, depthTexture: depth, generateMipmaps: false });
    });
    targets.set(renderer, rts);
  }
  const z = atmo.sunDir.value.clone(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  const basis = new THREE.Matrix4().makeBasis(x, y, z);
  CASC.forEach((c, i) => {
    const cam = new THREE.OrthographicCamera(-c.range, c.range, c.range, -c.range, -1000, 1000);
    cam.position.set(3, 0, -2); cam.quaternion.setFromRotationMatrix(basis);
    cam.coordinateSystem = renderer.coordinateSystem; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    renderer.setRenderTarget(rts[i]); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
    atmo.csmMatrix.value[i].multiplyMatrices(BIAS, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    atmo[`csmMap${i}`].value = rts[i].depthTexture;
    atmo.csmTexel.value.setComponent(i, 2 * c.range / c.size); atmo.csmInvSize.value.setComponent(i, 1 / c.size);
  });
  atmo.csmStrength.value = 0.9;
}

// g over 1 km of ground at y = 0, a sloped normal: four taps with the terrain's offsets, one tap with cloudShadow's,
// four with a normal offset only, and the point's height lifted 0.3 m (a near-miss for the ref depth)
const P_GLSL = 'vec3 p = vec3((g.x - 0.5) * 1000.0, 0.0, (g.y - 0.5) * 1000.0); vec3 n = normalize(vec3(0.3, 1.0, -0.2));';
const p = g => vec3(g.x.sub(0.5).mul(1000.0), float(0.0), g.y.sub(0.5).mul(1000.0));
const n = () => vec3(0.3, 1.0, -0.2).normalize();
export const SHADOW_CASES = [
  { name: 'csm.shadow', setup: setupShadows,
    glsl: `${P_GLSL} o = vec4(csmShadow(p, n, 1.0, 1.0, 1.0), csmShadow(p, vec3(0.0), 0.0, 2.0, 0.0), csmShadow(p, n, 2.0, 0.0, 1.0), csmShadow(p + vec3(0.0, 0.3, 0.0), n, 1.0, 1.0, 1.0));`,
    tsl: g => vec4(csmShadow(null, p(g), n(), 1.0, 1.0, 1.0), csmShadow(null, p(g), vec3(0.0), 0.0, 2.0, 0.0), csmShadow(null, p(g), n(), 2.0, 0.0, 1.0), csmShadow(null, p(g).add(vec3(0.0, 0.3, 0.0)), n(), 1.0, 1.0, 1.0)) },
];
