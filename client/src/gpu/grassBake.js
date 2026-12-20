import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, Discard, select, float, vec2, vec3, vec4, uniform, attribute, varyingProperty, positionGeometry, positionLocal, uv, texture,
  abs, cos, sin, fract, normalize, cross, dot,
} from 'three/tsl';
import { IMP } from '../grass.js';

// grass.js's card atlas on the WebGPU page (docs/webgpu-port.md, module 7, part 3): the client's own bake (Grass.bakeSetup
// and Grass.bake: its targets, its bake meshes and their uniform objects, its sheets' plot, its row-by-row loop, the copies
// and the mipmaps built by the renderer at the end) run by the page's renderer, its four small programs (BAKE_VERT /
// BAKE_FRAG, COPY_VERT / COPY_FRAG, SHEET_BAKE_VERT / SHEET_BAKE_FRAG) as node materials swapped onto the client's meshes.
// Two changes of form, not of value:
// - WebGPU clips depth to 0..1, where the GLSL writes -1..1 (a blade's depth across the clump); the depth is mapped as GL's
//   viewport transform maps it (z / 2 + 1/2), so the depth tests are the same and nothing is clipped.
// - The uniforms the loop changes between draws (bSeed, bType, bTuft, and heads, thatch, leafScale, which the season may have
//   changed just before) are read from their objects at each draw (objectGroup), not once a frame (shared.js syncShared).
// - On WebGPU the strip is drawn upside down (clip y negated) and the copy reads it so (v flipped): the GL client's strip is
//   rasterized by ANGLE into a Metal texture the other way up, so its 4x MSAA sample pattern lies mirrored on the blades
//   against WebGPU's; drawn upside down, WebGPU's samples fall where the GL client's do (unflipped, 3.8-5.9 % of the atlas's
//   texels differed, all at blades' edges and thin tips: no shift, a sub-pixel one).
// Three's viewport y and render-target v both count from the top on either backend, so the client's loop, unchanged, puts
// every row where the cards sample it (the atlas reads at the GLSL's uv).

const live = obj => uniform(obj.value).onObjectUpdate(() => obj.value);   // a number, read at each draw
const h11 = n => fract(sin(n).mul(43758.5453123));
const OFF = vec4(0.0, 0.0, 2.0, 1.0);

function bakeMaterial(mu, z01) {
  const m = new NodeMaterial(); m.side = THREE.DoubleSide; m.name = 'gpu grass bake';
  m.setupPosition = () => positionLocal;
  const vXY = varyingProperty('vec2', 'vBkXY'), vTP = varyingProperty('vec3', 'vBkTP');   // (vT, vPart, vTh)
  const bSeed = live(mu.bSeed), bType = live(mu.bType), bTuft = live(mu.bTuft), heads = live(mu.heads), thatch = live(mu.thatch), leafScale = live(mu.leafScale);
  const bView = uniform(mu.bView.value), bBox = uniform(mu.bBox.value);   // (vectors held by reference: the loop sets them in place)
  m.vertexNode = Fn(() => {
    const aB = attribute('aBlade', 'vec4'), t = aB.x, br = aB.y, part = aB.z, seed = bSeed;
    const hb = h11(seed.mul(71.9).add(br.mul(131.7)));
    const on = part.lessThan(0.5).or(hb.lessThanEqual(heads.mul(select(bType.lessThan(0.5), float(0.9), float(0.85))))).toVar();
    const p = positionGeometry.toVar();
    p.y.mulAssign(float(0.75).add(h11(seed.mul(13.7).add(br.mul(57.1))).mul(0.5)).mul(select(part.lessThan(0.5), leafScale, float(1.0))));
    const la = h11(seed.mul(3.1).add(br.mul(7.9))).mul(6.2832).toVar();
    p.xz.addAssign(vec2(cos(la), sin(la)).mul(t).mul(t).mul(0.07));
    const th = select(bTuft.greaterThan(0.5), select(part.lessThan(0.5), br, float(1.0)),
      select(part.lessThan(0.5).and(h11(br.mul(17.3).add(seed.mul(3.7))).lessThan(thatch)), float(1.0), float(0.0)));
    vTP.assign(vec3(t, part, th));
    const e = bView.x, a = bView.y;
    const V = vec3(cos(e).mul(cos(a)), sin(e), cos(e).mul(sin(a))).toVar();
    const right = normalize(vec3(V.z, 0.0, V.x.negate())).toVar(), up = cross(V, right).toVar();
    const q = p.sub(vec3(0.0, bBox.y.mul(0.5), 0.0)).toVar();
    const hh = bBox.y.mul(0.5).mul(cos(e)).add(bBox.x.mul(sin(e)));
    const xy = vec2(dot(q, right).div(bBox.x), dot(q, up).div(hh)).toVar();
    vXY.assign(xy);
    const u2 = vec2(0.5).add(xy.mul(0.5).mul(+IMP.MARGIN.toFixed(5))).toVar();
    const z = dot(q, V).negate().div(bBox.x.add(bBox.y));
    const y = u2.y.mul(2.0).sub(1.0);
    return select(on, vec4(bBox.z.add(u2.x).div(IMP.TX).mul(2.0).sub(1.0), z01 ? y.negate() : y, z01 ? z.mul(0.5).add(0.5) : z, 1.0), OFF);
  })();
  m.fragmentNode = Fn(() => {
    Discard(abs(vXY.x).greaterThan(1.0).or(abs(vXY.y).greaterThan(1.0)));
    return vec4(vTP.z, 1.0, vTP.x, vTP.y.div(3.0));
  })();
  return m;
}

function sheetBakeMaterial(mu, z01) {
  const m = new NodeMaterial(); m.side = THREE.DoubleSide; m.name = 'gpu grass sheet bake';
  m.setupPosition = () => positionLocal;
  const vTP = varyingProperty('vec3', 'vSbTP');
  const bType = live(mu.bType), heads = live(mu.heads), thatch = live(mu.thatch), leafScale = live(mu.leafScale), bSpan = uniform(mu.bSpan.value);
  m.vertexNode = Fn(() => {
    const aB = attribute('aBlade', 'vec4'), sI = attribute('sInst', 'vec4'), t = aB.x, br = aB.y, part = aB.z, seed = sI.w;
    const hb = h11(seed.mul(71.9).add(br.mul(131.7)));
    const on = part.lessThan(0.5).or(hb.lessThanEqual(heads.mul(select(bType.lessThan(0.5), float(0.9), float(0.85))))).toVar();
    const p = positionGeometry.toVar();
    p.y.mulAssign(float(0.75).add(h11(seed.mul(13.7).add(br.mul(57.1))).mul(0.5)).mul(select(part.lessThan(0.5), leafScale, float(1.0))));
    const la = h11(seed.mul(3.1).add(br.mul(7.9))).mul(6.2832).toVar();
    p.xz.addAssign(vec2(cos(la), sin(la)).mul(t).mul(t).mul(0.07));
    const yaw = h11(seed.mul(5.3)).mul(6.2832).toVar(), c = cos(yaw).toVar(), s = sin(yaw).toVar();
    p.assign(vec3(c.mul(p.x).add(s.mul(p.z)), p.y, s.negate().mul(p.x).add(c.mul(p.z))).mul(sI.z));
    vTP.assign(vec3(t, part, select(part.lessThan(0.5).and(h11(br.mul(17.3).add(seed.mul(3.7))).lessThan(thatch)), float(1.0), float(0.0))));
    const z = sI.y.add(p.z).div(4.0);
    const y = p.y.div(bSpan.y).mul(2.0).sub(1.0);
    return select(on, vec4(sI.x.add(p.x).div(bSpan.x).mul(2.0).sub(1.0), z01 ? y.negate() : y, z01 ? z.mul(0.5).add(0.5) : z, 1.0), OFF);
  })();
  m.fragmentNode = vec4(vTP.z, 1.0, vTP.x, vTP.y.div(3.0));
  return m;
}

function copyMaterial(src, flip) {
  const m = new NodeMaterial(); m.name = 'gpu grass bake copy';
  m.depthTest = false; m.depthWrite = false; m.blending = THREE.NoBlending;
  m.setupPosition = () => positionLocal;
  m.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
  m.fragmentNode = texture(src, flip ? vec2(uv().x, uv().y.oneMinus()) : uv());
  return m;
}

// The client's bake set up (Grass.bakeSetup: its targets and meshes, made once) and its programs swapped for these; then
// Grass.bake runs as the client's with the page's renderer (Grass.update calls it when the season's key changes)
export function portBake(grass, renderer) {
  grass.bakeSetup();
  const z01 = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
  // (each node material keeps its uniform objects as .uniforms: Grass.bake sets them through m.material.uniforms)
  for (const m of grass.bakeMeshes) { const mu = m.material.uniforms; m.material = bakeMaterial(mu, z01); m.material.uniforms = mu; }
  for (const m of grass.sheetScene.children) m.material = sheetBakeMaterial(m.material.uniforms, z01);
  const copy = grass.copyScene.children[0]; copy.material = copyMaterial(grass.strip.texture, z01);
  // the atlas's texture made now, with its mip levels: three's WebGPU backend sizes a texture's levels when it creates it,
  // from generateMipmaps then, and Grass.bake turns that off for its rows (the GL client's levels are made by
  // glGenerateMipmap at the end, whenever the storage was made)
  const prev = renderer.getRenderTarget(); grass.atlas.texture.generateMipmaps = true;
  renderer.setRenderTarget(grass.atlas); renderer.render(grass.emptyScene, grass.bakeCam); renderer.setRenderTarget(prev);
  return { atlas: grass.atlas };
}

// Every mip level of the atlas read back (WebGPU: copyTextureToBuffer; the WebGL2 fallback: a framebuffer per level), as
// Uint8Arrays of RGBA rows in memory order
export async function readAtlas(renderer, tex) {
  const B = renderer.backend, W = tex.image.width, H = tex.image.height, levels = Math.floor(Math.log2(Math.max(W, H))) + 1, out = [];
  if (B.isWebGPUBackend) {
    const dev = B.device, gt = B.get(tex).texture;
    for (let L = 0; L < Math.min(levels, gt.mipLevelCount); L++) {
      const w = Math.max(1, W >> L), h = Math.max(1, H >> L), bpr = Math.ceil(w * 4 / 256) * 256;
      const buf = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc = dev.createCommandEncoder(); enc.copyTextureToBuffer({ texture: gt, mipLevel: L }, { buffer: buf, bytesPerRow: bpr }, [w, h]); dev.queue.submit([enc.finish()]);
      await buf.mapAsync(GPUMapMode.READ); const src = new Uint8Array(buf.getMappedRange()), a = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) a.set(src.subarray(y * bpr, y * bpr + w * 4), y * w * 4);
      buf.unmap(); buf.destroy(); out.push(a);
    }
  } else {
    const gl = B.gl, t = B.get(tex).textureGPU, fb = gl.createFramebuffer(), prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    for (let L = 0; L < levels; L++) {
      const w = Math.max(1, W >> L), h = Math.max(1, H >> L), a = new Uint8Array(w * h * 4);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, L);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); out.push(a);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev); gl.deleteFramebuffer(fb);
  }
  return out;
}
