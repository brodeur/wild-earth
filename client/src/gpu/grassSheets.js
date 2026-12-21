import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, Discard, select, float, vec2, vec3, vec4, attribute, varyingProperty, positionGeometry, positionLocal, cameraPosition,
  cameraProjectionMatrix, cameraViewMatrix, texture, max, clamp, mix, smoothstep, fract, pow, dot, length, normalize, log2, dFdx, If,
} from 'three/tsl';
import { dFdy } from './flipy.js';
import { IMP, SHEET } from '../grass.js';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, windDir, windStrength } from './wind.js';
import { groundLib } from './terrain.js';
import { ditherN } from './vegetation.js';
import { h11, vnoise, offscreen, groundMatch, skyOcc } from './grassCards.js';

// grass.js's sward sheets on the WebGPU page (docs/webgpu-port.md, module 7, part 6): SHEET_VERT / SHEET_FRAG on the
// client's own sheet set (grass.sets.sheets: its blocks, fill and cull the client's), reading the card atlas's last row
// (part 3's bake on the page). In the GLSL's order of operations; its early return for a faded or offscreen sheet an If
// about the rest; the cast shadow SHADE_VERT's cloudShadow per vertex, as the GLSL's (as the cards'). The GLSL's eleven
// varyings (27 floats) are packed by hand into seven vec4s (every value but vUv is constant over a sheet).

const G_LUMA = vec3(0.299, 0.587, 0.114);
const OUTSIDE = vec4(0.0, 0.0, 2.0, 1.0);
const f6 = x => +x.toFixed(6);
const TEXW_I = f6(1 / SHEET.TEXW), TXT = IMP.T * IMP.TX, TYI = f6(1 / IMP.TY), ROW = SHEET.ROW;

export function sheetMaterial(set, U, atlas) {
  const SU = set.mesh.material.uniforms, u = k => su(U[k]), us = k => su(SU[k]), G = groundLib(U);
  const m = new MeshBasicNodeMaterial(); m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.name = 'gpu grass sheets';
  m.setupPosition = () => positionLocal;   // (no three instancing: the records are read as attributes)
  const vp = (t, n) => varyingProperty(t, n);
  // vUv vBack | vF vDiff | vFth vFade | vSun | vAmbG | vAmbS | vT | vIn  (vSun, vAmbG, vAmbS, vT, vIn: .xyz)
  const V0 = vp('vec4', 'vSh0'), V1 = vp('vec4', 'vSh1'), V2 = vp('vec4', 'vSh2'), V3 = vp('vec3', 'vSh3'), V4 = vp('vec3', 'vSh4'), V5 = vp('vec3', 'vSh5');
  const V6 = vp('vec3', 'vSh6'), V7 = vp('vec3', 'vSh7');
  m.vertexNode = Fn(() => {
    const iPos = attribute('iPos', 'vec4'), iVar = attribute('iVar', 'vec4'), position = positionGeometry;
    const sheetBand = us('sheetBand'), sheetEl = us('sheetEl'), sheetSize = us('sheetSize'), sunDir = u('sunDir');
    const root = iPos.xyz.toVar(), seed = iPos.w.toVar(), dens = iVar.x.toVar();
    const r = root.sub(cameraPosition).toVar(), d = length(r).toVar(), hd = length(r.xz).toVar();
    const el = r.y.negate().div(max(d, 1e-3)).toVar();   // the sine of the view's depression angle at this sheet
    const din = mix(sheetBand.x, sheetBand.y, h11(seed.mul(517.3).add(0.37))).toVar(), dout = mix(sheetBand.z, sheetBand.w, h11(seed.mul(91.3).add(0.71))).toVar();
    const s = smoothstep(0.1, 0.5, dens).mul(u('sheetFade')).mul(smoothstep(din.sub(1.0), din.add(1.0), d)).mul(smoothstep(dout.sub(4.0), dout.add(4.0), d).oneMinus())
      .mul(smoothstep(sheetEl.x, sheetEl.y, el).oneMinus()).toVar();
    const W = sheetSize.x.mul(float(0.7).add(h11(seed.mul(3.1)).mul(0.6))).toVar(), H = sheetSize.y.mul(u('heightScale')).mul(float(0.75).add(h11(seed.mul(7.7)).mul(0.5))).toVar();
    const pos = vec4(OUTSIDE).toVar();
    If(s.lessThan(0.02).or(offscreen(root, W.mul(0.6))).not(), () => {
      // across the view (yaw only), bowed so the ends swing away from the camera, its base on the ground's local plane
      const to = r.xz.div(max(hd, 1e-3)).toVar(), right = vec2(to.y.negate(), to.x);
      const x = position.x.mul(0.5).mul(W).toVar();
      const off = right.mul(x).add(to.mul(W.mul(0.1).mul(position.x).mul(position.x))).toVar();
      const p = root.add(vec3(off.x, iVar.y.mul(off.x).add(iVar.z.mul(off.y)), off.y)).toVar();
      p.y.addAssign(position.y.mul(H));
      p.xz.addAssign(windDir().mul(windStrength()).mul(gust(root.xz)).mul(position.y).mul(position.y).mul(H));   // the top shears with the gust
      const vUv = vec2(iVar.w.add(position.x.mul(0.5).mul(W).mul(TEXW_I)), position.y);
      // colour and light as the cards: the per-sheet and field variation, the ground under the sheet at this distance
      const v1 = h11(seed.mul(7.7).add(0.1)), v2 = h11(seed.mul(3.3).add(1.0));
      const F = mix(vec3(0.94, 1.02, 1.05), vec3(1.06, 0.99, 0.88), v1).mul(float(0.9).add(v2.mul(0.2))).toVar();
      F.mulAssign(mix(vec3(0.95, 1.03, 1.0), vec3(1.06, 0.98, 0.9), vnoise(root.xz.mul(0.05))).mul(float(0.92).add(vnoise(root.xz.mul(0.13).add(7.0)).mul(0.16))));
      const mm = smoothstep(12.0, 45.0, d).toVar();
      const Gm = groundMatch(G, u, vec3(1.0), float(0.0), root, mm).toVar();
      const sunUp = smoothstep(-0.03, 0.08, sunDir.y);
      const V = r.negate().div(max(d, 1e-3)).toVar(), Nb = normalize(vec3(V.x, 0.0, V.z).add(vec3(1e-4, 0.0, 0.0))).toVar();
      const back = vec2(max(dot(Nb, sunDir).negate(), 0.0).mul(0.3), pow(max(dot(V.negate(), sunDir), 0.0), 5.0).mul(0.55)).mul(sunUp);
      V0.assign(vec4(vUv, back));
      V1.assign(vec4(F.mul(Gm), max(dot(normalize(Nb.add(vec3(0.0, 1.0, 0.0))), sunDir), 0.0)));
      V2.assign(vec4(F.mul(mix(Gm, vec3(dot(Gm, G_LUMA)), mm)), s));
      V3.assign(u('sunLight').mul(cloudOnly(root).mul(csmShadow(null, root, vec3(0.0), 0.0, 2.0, 0.0))));   // cloudShadow, per vertex as the GLSL's
      const occ = skyOcc(G, root).toVar();
      V4.assign(u('ambientGround').mul(occ)); V5.assign(u('ambientSky').mul(occ));
      const In = atmosphereApply(vec3(0.0), root, cameraPosition).toVar();
      V6.assign(atmosphereApply(vec3(1.0), root, cameraPosition).sub(In)); V7.assign(In);
      pos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0)));
    });
    return pos;
  })();

  m.outputNode = clientOutput(Fn(() => {
    const vUv = V0.xy, vBack = V0.zw, vF = V1.xyz, vDiff = V1.w, vFth = V2.xyz, vFade = V2.w, vSun = V3, vAmbG = V4, vAmbS = V5, vT = V6, vIn = V7;
    Discard(vFade.lessThan(0.995).and(ditherN().greaterThanEqual(vFade)));
    // the strip wraps along u (the mip from the unwrapped coordinate, so the seam has no pixel of its own); far off the
    // coverage builds up with the minification as the cards' does
    const tx = vec2(vUv.x.mul(TXT), vUv.y.mul(IMP.T)).toVar();
    const mip = log2(max(max(length(dFdx(tx)), length(dFdy(tx))), 1.0)).toVar();
    const uv = vec2(fract(vUv.x), float(ROW + 0.01).add(clamp(vUv.y, 0.0, 1.0).mul(0.98)).mul(TYI));
    const g = texture(atlas, uv).level(mip).toVar();
    const cov = float(1.0).sub(pow(float(1.0).sub(clamp(g.g, 0.0, 1.0)), float(1.0).add(clamp(mip.sub(0.7), 0.0, 3.0).mul(1.5)))).toVar();
    Discard(cov.lessThan(0.04));
    const gc = max(g.g, 1e-4).toVar(), t = clamp(g.b.div(gc), 0.0, 1.0).toVar(), part = clamp(g.a.div(gc).mul(3.0), 0.0, 3.0).toVar(), th = clamp(g.r.div(gc), 0.0, 1.0).toVar();
    const aRoot = u('aRoot'), aTip = u('aTip'), aHead = u('aHead'), aAwn = u('aAwn'), thatchCol = u('thatchCol');
    const leafC = mix(mix(aRoot, aTip, smoothstep(0.0, 0.9, t)).mul(vF), thatchCol.mul(mix(0.75, 1.05, t)).mul(vFth), th).mul(0.92).toVar();   // the sheets stand in the sward's own shade
    const culmC = mix(aRoot, mix(aTip, aHead, 0.6), smoothstep(0.1, 1.0, t)).mul(vF).toVar();
    const c = select(part.lessThan(1.0), mix(leafC, culmC, part), select(part.lessThan(2.0), mix(culmC, aHead.mul(vF), part.sub(1.0)), mix(aHead, aAwn, part.sub(2.0)).mul(vF))).toVar();
    c.assign(mix(c, vec3(0.7, 0.73, 0.78), u('wxGround').z.mul(mix(1.0, 0.55, t))));
    const glow = mix(1.0, 1.6, clamp(part.sub(1.0), 0.0, 1.0));
    const trans = c.mul(normalize(c.add(1e-4))).mul(1.7);
    const amb = mix(vAmbG, vAmbS, float(0.3).add(t.mul(0.6))).mul(mix(0.35, 1.0, smoothstep(0.0, 0.7, t)));
    const col = c.mul(vSun.mul(vDiff).mul(mix(0.45, 1.0, t)).add(amb)).add(trans.mul(vSun).mul(vBack.x.add(vBack.y.mul(t))).mul(glow)).mul(0.3183099);
    return vec4(col.mul(vT).add(vIn), cov);   // coverage drives alpha to coverage
  })());
  return m;
}

// the sheet set on the page: its node material, its instance buffer static (the set sets needsUpdate when its cull
// changes what it holds)
export function portSheets(grass) {
  const set = grass.sets.sheets, mat = sheetMaterial(set, grass.uniforms, grass.atlas.texture);
  const sync = () => { if (set.buf.usage !== THREE.StaticDrawUsage) set.buf.setUsage(THREE.StaticDrawUsage); if (!set.mesh.material.isNodeMaterial) set.mesh.material = mat; };
  sync();
  return { sync, set, mat };
}
