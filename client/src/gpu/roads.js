import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec3, vec4, attribute, varying, positionGeometry, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, modelWorldMatrix,
  abs, max, min, mix, pow, fract, length, smoothstep, fwidth } from 'three/tsl';
import { su } from './shared.js';
import { copyState } from './scent.js';
import { spriteNodeMaterial } from './acorns.js';

// The ghost roads on the WebGPU page (docs/webgpu-port.md, "The games' overlays"): the client's own RoadsOverlay
// (roadsOverlay.js: the ribbons built from the tile's roads, the names' sprites) with a node material that writes out its
// VERT and FRAG (each vertex pulled toward the eye along its view ray; the edge hairline by fwidth, the pulse, the
// colours), and its label sprites on SpriteNodeMaterials over the same canvases, encoded (toneMapped false). The mesh's
// onBeforeRender (uTime from the clock at each draw) is the client's and runs on the page; held, both sides set it
// aside and draw the dumped uTime (gpu/gamesState.js holdGame).
// Nothing here names a place or a species.

export function roadMaterial(src) {
  const u = src.uniforms, m = copyState(new NodeMaterial(), src); m.name = 'gpu ghost roads';
  m.side = src.side; m.forceSinglePass = src.forceSinglePass;
  const uTime = su(u.uTime);
  const wp0 = modelWorldMatrix.mul(vec4(positionGeometry, 1.0)), toCam = cameraPosition.sub(wp0.xyz), d = length(toCam);
  const wp = wp0.xyz.add(toCam.div(max(d, 1e-3)).mul(min(d.mul(0.015), 60.0)));
  const vRib = varying(attribute('aRib', 'vec3'), 'vRib'), vFar = varying(smoothstep(40.0, 2500.0, d), 'vFar');
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1.0));
  m.fragmentNode = Fn(() => {
    const e = abs(vRib.x).toVar();
    const rim = float(1.0).sub(smoothstep(0.0, fwidth(vRib.x).mul(1.5), float(1.0).sub(e))).toVar();
    const glow = e.mul(e).mul(e), pulse = pow(fract(vRib.y.sub(uTime.mul(30.0)).div(300.0)), 12.0), major = vRib.z;
    const col = mix(vec3(0.12, 0.85, 0.95), vec3(0.40, 1.0, 0.62), major);
    const a = float(0.08).add(glow.mul(0.16)).add(rim.mul(0.55)).add(pulse.mul(0.30)).mul(mix(0.35, 1.0, vFar)).mul(mix(1.0, 1.35, major));
    return vec4(min(col.mul(float(1.0).add(rim.mul(0.4))), 1.0), min(a, 0.95));
  })();
  return m;
}

// The page's ghost roads: node materials onto the client's RoadsOverlay R
export function portRoads(R) {
  const swap = (o, m) => { o.userData.gpuSrcMaterial = o.material; o.material = m; };
  if (R.mesh) swap(R.mesh, roadMaterial(R.mesh.material));
  for (const o of R.group.children) if (o.isSprite) swap(o, spriteNodeMaterial(o.material));
}
