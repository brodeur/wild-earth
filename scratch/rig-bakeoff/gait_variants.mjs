#!/usr/bin/env node
// Rig bake-off: the leg engine's own measures (tools/gait_measure.mjs: stride, duty factor, a standing leg's swing from
// the vertical, foot slide) on skeleton variants of one animal, so an outside rigger's joints are judged by what the
// engine does with them. Reads scratch/rig-bakeoff/work/skeletons.json ({code: {variant: extras.skin block}}); the
// species' locomotion row comes from the main checkout's tiles (read only).
//
//   ~/.nvm/versions/node/v24.13.0/bin/node scratch/rig-bakeoff/gait_variants.mjs [--strides 200]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from '../../client/src/gait.js';
import { strideStats } from '../../client/src/gaitMeasure.js';

const HERE = dirname(fileURLToPath(import.meta.url)), MAIN = '/Users/aaronbrodeur/Sites/wild-earth';
const argv = process.argv.slice(2), N = +(argv.includes('--strides') ? argv[argv.indexOf('--strides') + 1] : 200);
const TILES = ['utm12n_557_4964', 'utm12n_514_4838', 'utm10n_680_4280', 'utm10n_429_5293'];
const all = JSON.parse(readFileSync(join(HERE, 'work/skeletons.json'), 'utf8'));
const rowOf = code => { for (const t of TILES) { const f = join(MAIN, 'tiles', t, 'locomotion.json'); if (!existsSync(f)) continue; const r = JSON.parse(readFileSync(f, 'utf8')).species[code]; if (r) return r; } return null; };

function legStats(skel, P, v) {   // as tools/gait_measure.mjs
  const st = G.makeGait(), inp = { x: 0, y: 0, z: 0, yaw: 0, size: 1, v, wr: 0, pose: 0, flick: 0, bend: 0, twitch: 0, terrain: () => 0, air: false, t: 0, act: 'none' }, dt = 1 / 240;
  const n = [0, 0], on = [0, 0], pro = [0, 0], ret = [0, 0]; let low = [Infinity, Infinity];
  for (let f = 0; f < 24 / dt; f++) {
    inp.z += v * dt; inp.t += dt; G.gaitStep(skel, P, st, inp, dt); if (f < 4 / dt) continue;
    for (let i = 0; i < 4; i++) {
      const k = i < 2 ? 0 : 1, F = st.feet[i], Lg = skel.legs[i]; n[k]++; low[k] = Math.min(low[k], st.P[Lg.u][1]); if (!F.stance) continue; on[k]++;
      const J = st.P[Lg.u], T = st.E[Lg.f], a = Math.atan2(T[2] - J[2], J[1] - T[1]) * 180 / Math.PI;
      pro[k] = Math.max(pro[k], a); ret[k] = Math.max(ret[k], -a);
    }
  }
  return { duty: [on[0] / n[0], on[1] / n[1]], pro, ret, low };
}
const out = {};
for (const [code, variants] of Object.entries(all)) {
  const row = rowOf(code); out[code] = {};
  for (const [name, skin] of Object.entries(variants)) {
    const skel = G.skeletonOf(skin), P = G.gaitParams(row, skel), Q = G.individualParams(P, G.seedOf(`measure:${code}`), skel.h / P.h);
    const R = { hip_m: P.h, row: !!row, legs: skel.legs.map(L => ({ name: L.name, reach_over_height: L.reach / L.sy, upper: L.a, lower: L.b, foot: Math.hypot(...L.foot), height: L.sy })) };
    console.log(`\n${code} / ${name}: hip ${P.h.toFixed(2)} m${row ? '' : ' (no row: the body alone)'}; a leg's reach over its joint's height: ${skel.legs.map(L => `${L.name} ${(L.reach / L.sy).toFixed(2)}`).join(', ')}`);
    for (const [g, v] of [['walk', 0.6 * Q.vw], ['trot', 0.75 * Q.vt], ['gallop', 1.6 * Q.vt]]) {
      const S = strideStats(G, skel, Q, { v, strides: N }), LS = legStats(skel, Q, v);
      R[g] = { v, stride_s: S.interval.mean, stride_m: S.length.mean, duty: LS.duty, pro: LS.pro, ret: LS.ret, slide_mean_mm: 1000 * S.slide.mean, slide_max_mm: 1000 * S.slide.max };
      console.log(`  ${g.padEnd(6)} ${v.toFixed(2)} m/s: stride ${S.length.mean.toFixed(2)} m in ${S.interval.mean.toFixed(2)} s; duty fore ${LS.duty[0].toFixed(2)} hind ${LS.duty[1].toFixed(2)}${g === 'walk' ? (Math.min(...LS.duty) > 0.5 ? ' ok' : ' OUT (a walk: over 0.5)') : ''}; leg line fore ${LS.pro[0].toFixed(0)} ahead ${LS.ret[0].toFixed(0)} behind, hind ${LS.pro[1].toFixed(0)}/${LS.ret[1].toFixed(0)}; slide mean ${(1000 * S.slide.mean).toFixed(1)} worst ${(1000 * S.slide.max).toFixed(1)} mm`);
    }
    out[code][name] = R;
  }
}
writeFileSync(join(HERE, 'work/gait_variants.json'), JSON.stringify(out, null, 1));
