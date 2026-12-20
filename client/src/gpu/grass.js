import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, select, float, vec2, vec3, vec4, ivec2, uvec2, uint, attribute, varyingProperty, positionGeometry, positionLocal,
  normalGeometry, instanceIndex, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, max, clamp, mix, smoothstep, step, floor, fract,
  pow, sin, atan, abs, dot, length, normalize, distance, fwidth,
} from 'three/tsl';
import { su } from './shared.js';
import { clientOutput } from './output.js';
import { atmosphereApply, cloudOnly } from './atmosphere.js';
import { csmShadow } from './shadows.js';
import { gust, wNoise, windDir, windStrength } from './wind.js';
import { groundLib } from './terrain.js';
import { portBake } from './grassBake.js';

// grass.js on the WebGPU page (docs/webgpu-port.md, module 7): the client's own Grass (its placement, pools, culls, season
// and uniform objects, built by the page with ?grass=1) run each frame by its own update, and its meshes drawn by node
// materials that read its very uniform objects, part by part in the order of the stock ("Module 7, grass: the stock").
//
// Part 1, the update: Grass.update runs on the page as in the game (its per-frame fades, the pools' refill and cull, the
// body ring, the sheets, the shrub field's update, the cards' and shells' updates). Two things of the client's are the
// renderer's: tuftPx reads grass.renderer's canvas (the page hands it its own), and the card atlas's bake draws with it, its
// programs ported (part 3, gpu/grassBake.js), its loop the client's own.
//
// Part 2, the sward shells (grassShells.js VERT / FRAG): shellMaterial, the GLSL's per-vertex cloudShadow (cloudOnly x one
// csmShadow compare tap) per vertex as the GLSL takes it (gpu/shadows.js anyStage). ?shv=0 takes the compare in the
// fragment at the interpolated shell point instead, as the port first did (the vertex stage passing the sun's and the sky's
// parts of the light apart), for the measure.

const INV32 = 1.0 / 4294967296.0;
const SHV = new URLSearchParams(globalThis.location?.search || '').get('shv') !== '0';

// FRAG h32: three hashes of a lattice cell, in uint
const h32 = p => {
  const q = uvec2(ivec2(floor(p)).add(32768)).toVar();
  const h = q.x.mul(uint(1597334677)).bitXor(q.y.mul(uint(3812015801))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(2246822519))); h.assign(h.bitXor(h.shiftRight(uint(13))));
  const h2 = h.mul(uint(2654435769)).toVar(), h3 = h2.mul(uint(2246822519)).toVar();
  return vec3(float(h), float(h2.bitXor(h2.shiftRight(uint(16)))), float(h3.bitXor(h3.shiftRight(uint(16))))).mul(INV32);
};
// FRAG tufts: one lattice of tufts, the coverage at this layer height and the tuft's brightness (its early return a select)
const tufts = (p, lt, lean, aa) => {
  const i = floor(p).toVar(), f = fract(p).toVar();
  const h = h32(i).toVar();
  const top = float(0.55).add(h.x.mul(0.5)).toVar();
  const c = vec2(0.5).add(h.yz.sub(0.5).mul(0.36)).add(lean.mul(lt));
  const v = f.sub(c).toVar();
  const ang = atan(v.y, v.x);
  const r = float(0.36).add(h.y.mul(0.2)).mul(pow(max(float(1.0).sub(lt.div(top)), 0.0), 0.4)).mul(float(0.65).add(abs(sin(ang.mul(3.5).add(h.y.mul(6.28)))).mul(0.45)));
  const d = length(v);
  return select(lt.greaterThan(top), vec2(0.0), vec2(clamp(r.sub(d).div(aa).add(0.5), 0.0, 1.0), h.z)).toVar();
};

// grassShells.js's material: shells is the client's GrassShells (its grid, its uniform objects)
export function shellMaterial(shells) {
  const U = shells.uniforms, u = k => su(U[k]), G = groundLib(U);
  const m = new MeshBasicNodeMaterial(); m.alphaToCoverage = true; m.name = 'gpu grass shells';
  m.setupPosition = () => positionLocal;
  const vPosW = varyingProperty('vec3', 'vShPos'), vSun = varyingProperty('vec3', 'vShSun'), vAmb = varyingProperty('vec3', 'vShAmb');
  const vT = varyingProperty('vec3', 'vShT'), vIn = varyingProperty('vec3', 'vShIn'), vLA = varyingProperty('vec2', 'vShLA');
  const vWD = varyingProperty('vec4', 'vShWD');   // (vWind, vDir)
  m.vertexNode = Fn(() => {
    const shellH = u('shellH'), band = u('band'), sunDir = u('sunDir');
    const lt = float(instanceIndex).add(1.0).div(u('layers')).toVar();
    const p = positionGeometry.toVar(), normal = normalGeometry;
    const d = distance(cameraPosition, p).toVar();
    const el = cameraPosition.y.sub(p.y).div(max(d, 1e-3)).toVar();
    const ga = G.groundAlbedo(p, float(1.0)), g = ga.c.toVar(), gw = ga.w;
    const grassW = smoothstep(0.05, 0.4, gw.r.add(gw.g.mul(0.5))).mul(attribute('aDens', 'float'));
    const vA = grassW.mul(u('aglFade')).mul(smoothstep(band.x, band.y, d)).mul(smoothstep(band.z, band.w, d).oneMinus()).mul(smoothstep(0.12, 0.3, el)).toVar();
    p.y.addAssign(shellH.mul(lt).mul(step(0.01, vA)));
    const gp = gust(p.xz).toVar();
    const vWind = windDir().mul(windStrength()).mul(gp).mul(lt).mul(lt).mul(shellH).mul(0.8);
    const vDir = normalize(windDir().add(vec2(wNoise(p.xz.mul(0.09)), wNoise(p.xz.mul(0.09).add(9.0))).sub(0.5).mul(1.2)));
    const gs = clamp(gp.sub(0.7).div(0.55), -1.0, 1.0);
    const col = g.mul(select(lt.lessThan(0.3), float(0.9), mix(1.02, 1.25, lt.sub(0.5).mul(2.0)))).mul(gs.mul(0.07).add(1.0)).toVar();
    const diff = max(dot(normal, sunDir), 0.0);
    const occ = G.groundSkyOcclusion(G.groundUv(p)).mul(G.groundContactAO(p));
    const amb = mix(u('ambientGround'), u('ambientSky'), normal.y.mul(0.5).add(0.5)).mul(mix(0.85, 1.0, lt)).mul(occ);
    if (SHV) {
      // vCol *= light * 0.3183099, light = sunLight * diff * cloudShadow(p) * mix(0.92, 1, lt) + ambient (vSun holds vCol)
      const light = u('sunLight').mul(diff).mul(cloudOnly(p).mul(csmShadow(null, p, vec3(0.0), 0.0, 2.0, 0.0))).mul(mix(0.92, 1.0, lt)).add(amb);
      vSun.assign(col.mul(light.mul(0.3183099)));
    } else {
      // (?shv=0) the sun's part without the compare tap (the fragment's), the sky's part whole
      vSun.assign(col.mul(u('sunLight').mul(diff).mul(cloudOnly(p)).mul(mix(0.92, 1.0, lt)).mul(0.3183099)));
      vAmb.assign(col.mul(amb.mul(0.3183099)));
    }
    const In = atmosphereApply(vec3(0.0), p, cameraPosition).toVar();
    vIn.assign(In); vT.assign(atmosphereApply(vec3(1.0), p, cameraPosition).sub(In));
    vPosW.assign(p); vLA.assign(vec2(lt, vA)); vWD.assign(vec4(vWind, vDir));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1.0));
  })();
  m.outputNode = clientOutput(Fn(() => {
    const vLt = vLA.x, vA = vLA.y;
    Discard(vA.lessThan(0.02));
    const col = (SHV ? vSun : vSun.mul(csmShadow(null, vPosW, vec3(0.0), 0.0, 2.0, 0.0)).add(vAmb)).toVar();
    const out = vec4(0.0).toVar();
    const p = vPosW.xz.sub(vWD.xy).toVar(), lean = vWD.zw.mul(0.35).toVar();
    const pa = p.div(0.3).toVar(), pb = vec2(p.x.mul(0.866).sub(p.y.mul(0.5)), p.x.mul(0.5).add(p.y.mul(0.866))).div(0.21).add(17.0).toVar();
    const aa = fwidth(pa.x).mul(1.2).add(1e-3).toVar();
    If(vLt.lessThan(0.3), () => {
      // the lowest shell: a full floor, the shade down in the sward
      out.assign(vec4(col.mul(vT).add(vIn), smoothstep(0.02, 0.25, vA)));
    }).Else(() => {
      const ta = tufts(pa, vLt, lean, aa), tb = tufts(pb, vLt.mul(1.15), lean, aa.mul(1.43));
      const keep = smoothstep(0.0, 0.6, vA).toVar();
      ta.x.mulAssign(step(fract(ta.y.mul(7.3)), keep)); tb.x.mulAssign(step(fract(tb.y.mul(5.1)), keep));
      const a = max(ta.x, tb.x).mul(smoothstep(0.02, 0.3, vA)).toVar();
      Discard(a.lessThan(0.05));
      const br = select(ta.x.greaterThanEqual(tb.x), ta.y, tb.y).toVar();
      const c = col.mul(br.mul(0.4).add(0.8)).mul(mix(vec3(1.04, 1.0, 0.92), vec3(0.95, 1.01, 1.06), fract(br.mul(13.7))));
      out.assign(vec4(c.mul(vT).add(vIn), a));
    });
    return out;
  })());
  return m;
}

// The client's Grass on the page: its update run each frame by the page (part 1), its shells on shellMaterial (part 2).
// grass.renderer is the page's renderer (Grass.update reads its canvas for tuftPx and bakes the card atlas with it, part
// 3). The shells' attributes static (GrassShells.build sets needsUpdate when it refills them; r186.1's WebGPU path re-uploads
// a DynamicDrawUsage attribute on every render). shells: false leaves them on their GLSL material, never drawn.
export function portGrass(grass, { renderer, shells = true } = {}) {
  grass.renderer = renderer;
  const bake = portBake(grass, renderer);   // part 3: the client's own bake on node materials (gpu/grassBake.js)
  const S = grass.shells, shellMat = shells ? shellMaterial(S) : null;
  const sync = () => {
    if (!shellMat) { S.mesh.visible = false; return; }
    if (S.mesh.material !== shellMat) S.mesh.material = shellMat;
    for (const a of Object.values(S.mesh.geometry.attributes)) if (a.usage !== THREE.StaticDrawUsage) a.setUsage(THREE.StaticDrawUsage);
  };
  sync();
  return { sync, shellMat, atlas: bake.atlas };
}

// a checksum of a float array's first n values (as the shrub field's)
const sum = (a, n) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * (1 + (i % 97)); return t; };
// the shells' grid as the harness checks it: its centre and the sums of its three attributes
export function shellSums(S) {
  const A = S.mesh.geometry.attributes;
  return { centre: S.centre, pos: sum(A.position.array, A.position.array.length), nrm: sum(A.normal.array, A.normal.array.length), dens: sum(A.aDens.array, A.aDens.array.length), visible: S.mesh.visible };
}
