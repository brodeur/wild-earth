#!/usr/bin/env node
// What the gait engine gives a species at a stated relative speed (docs/gait-from-video.md): the same quantities
// scratch/gait-from-video/measure.py reads from a clip, so the two can be laid side by side.
//
//   ~/.nvm/versions/node/v24.13.0/bin/node scratch/gait-from-video/engine_at.mjs elk_cow --u 0.35,0.9,1.9 [--k 1] [--json]
//
// --u: the speed over sqrt(g h). h is the hip height (the Hips joint above the hind toes, the nearest joint to the hip
// points the clip's measure uses; --ref withers: the engine's own h, where its walk ends at 0.71 and its trot at 1.58). The engine is run as the pool runs it: the species' row where the tile has
// one, else the body alone, on the model's own skeleton at the model's own height.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from '../../client/src/gait.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2), opt = (k, d) => argv.includes(k) ? argv[argv.indexOf(k) + 1] : d;
const name = argv[0], US = opt('--u', '0.4,1.0,2.0').split(',').map(Number), K = +opt('--k', 1), JSON_OUT = argv.includes('--json');
const TILE = opt('--tile', 'utm12n_557_4964');
const glb = [join(ROOT, 'client/assets', `${name}.glb`), join(ROOT, 'client/assets/fauna', `${name}.glb`)].find(existsSync);
const buf = readFileSync(glb), ex = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12))).extras;
const MASS = +opt('--mass', 0);   // --mass: no row on the tile, but the species' real mass (the row the pipeline would write: 4.19 M^-0.15 Hz)
let row = null; try { row = JSON.parse(readFileSync(join(ROOT, 'tiles', TILE, 'locomotion.json'), 'utf8')).species[ex.species] || null; } catch { row = null; }
if (!row && MASS) row = { mass_kg: MASS };
const skel = G.skeletonOf(ex.skin), CROUP = skel.rest[skel.idx.Hips][1] - skel.legs[2].toe[1], NOSE_TAIL = Math.hypot(skel.nose[2] - skel.rest[skel.idx.Hips][2], skel.nose[1] - skel.rest[skel.idx.Hips][1]), P = G.gaitParams(row, skel), Q = G.individualParams(P, G.seedOf(`measure:${name}`), skel.h / P.h, { k: K, mass: MASS ? 1 : 0 });
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
// a circular mean and spread of cycle fractions
const cmean = a => { const s = mean(a.map(x => Math.sin(2 * Math.PI * x))), c = mean(a.map(x => Math.cos(2 * Math.PI * x))); return ((Math.atan2(s, c) / (2 * Math.PI)) % 1 + 1) % 1; };
const csd = a => { const m = cmean(a); return Math.sqrt(mean(a.map(x => { const d = x - m - Math.round(x - m); return d * d; }))); };

function run(v, T = 90, dt = 1 / 480) {
  const st = G.makeGait(), inp = { x: 0, y: 0, z: 0, yaw: 0, size: 1, v, wr: 0, pose: 0, flick: 0, bend: 0, twitch: 0, terrain: () => 0, air: false, t: 0, act: 'none' };
  let t = 0; const was = [true, true, true, true], td = [[], [], [], []], lo = [[], [], [], []], pz = [[], [], [], []], head = [];
  const iH = skel.idx.Head, iC = skel.idx.Chest;
  while (t < T + 4) {
    inp.z += v * dt; t += dt; inp.t = t; G.gaitStep(skel, Q, st, inp, dt);
    if (t < 4) { for (let i = 0; i < 4; i++) was[i] = st.feet[i].stance; continue; }
    for (let i = 0; i < 4; i++) { const F = st.feet[i]; if (F.stance && !was[i]) { td[i].push(t); pz[i].push(F.z); } if (!F.stance && was[i]) lo[i].push(t); was[i] = F.stance; }
    head.push([t, st.P[iH][1], st.P[iH][1] - st.P[iC][1]]);
  }
  const ref = 2, per = [], len = [];   // the left hind
  for (let k = 1; k < td[ref].length; k++) { per.push(td[ref][k] - td[ref][k - 1]); len.push(pz[ref][k] - pz[ref][k - 1]); }
  const Tm = mean(per), duty = [], lag = [];
  for (let i = 0; i < 4; i++) {
    const d = []; for (const a of td[i]) { const b = lo[i].find(x => x > a); const n = td[i].find(x => x > a); if (b && n && b < n + 1e-9) d.push((b - a) / (n - a)); }
    duty.push([mean(d), sd(d)]);
    const l = []; for (const a of td[i]) { let r = -1; for (const x of td[ref]) if (x <= a + 1e-9) r = x; const n = td[ref].find(x => x > r); if (r > 0 && n) l.push(((a - r) / (n - r)) % 1); }
    lag.push([cmean(l), csd(l)]);
  }
  // the head over each stride of the left fore: its range (world, and against the chest joint) and when it is lowest
  const hr = [], hrel = [], hph = [];
  for (let k = 1; k < td[0].length; k++) {
    const a = td[0][k - 1], b = td[0][k], seg = head.filter(h => h[0] >= a && h[0] < b); if (seg.length < 8) continue;
    const ys = seg.map(h => h[1]), yr = seg.map(h => h[2]); hr.push(Math.max(...ys) - Math.min(...ys)); hrel.push(Math.max(...yr) - Math.min(...yr));
    hph.push((seg[yr.indexOf(Math.min(...yr))][0] - a) / (b - a));
  }
  return { u: v / Math.sqrt(9.81 * REF), v, gait: v > Q.vt ? 'gallop' : v > Q.vw ? 'trot' : 'walk', strides: per.length, period: [Tm, sd(per)], hz: 1 / Tm,
    length_m: [mean(len), sd(len)], length_h: [mean(len) / REF, sd(len) / REF], bodies_s: v / NOSE_TAIL, duty: { FL: duty[0], FR: duty[1], HL: duty[2], HR: duty[3] }, lag: { FL: lag[0], FR: lag[1], HL: lag[2], HR: lag[3] },
    head: { range_h: [mean(hr) / REF, sd(hr) / REF], range_vs_chest_h: [mean(hrel) / REF, sd(hrel) / REF], lowest_after_FL: [cmean(hph), csd(hph)] } };
}
const REF = opt('--ref', 'croup') === 'croup' ? CROUP : Q.h;
const out = { model: name, species: ex.species, row: !!row, h: Q.h, croup: CROUP, nose_to_tail_root: NOSE_TAIL, ref: REF, hip_joint: skel.legs[2].sy, body: P.body, mass: Q.mass, walk_to: Q.vw, trot_to: Q.vt, ft: Q.ft, gallop: P.gallop, runs: US.map(u => run(u * Math.sqrt(9.81 * REF))) };
if (JSON_OUT) console.log(JSON.stringify(out));
else {
  const f = (x, n = 2) => x.toFixed(n), pm = a => `${f(a[0], 3)} +- ${f(a[1], 3)}`;
  console.log(`${name} (${ex.species}${row ? '' : ', no row: the body alone'}): withers ${f(Q.h)} m, hips ${f(CROUP)} m, nose to hips ${f(NOSE_TAIL)} m, hip joint ${f(out.hip_joint)} m, nose to tail tip ${f(P.body)} m, ${f(Q.mass, 0)} kg; walk to ${f(Q.vw)}, trot to ${f(Q.vt)} m/s; ${f(Q.ft)} Hz at the change; gallop ${P.gallop}`);
  for (const r of out.runs) {
    console.log(`  u ${f(r.u)} (${f(r.v)} m/s, ${r.gait}): stride ${pm(r.period)} s (${f(r.hz)} Hz), ${f(r.length_m[0])} m = ${f(r.length_h[0])} h, ${f(r.bodies_s)} bodies/s`);
    console.log(`    duty FL ${pm(r.duty.FL)} FR ${pm(r.duty.FR)} HL ${pm(r.duty.HL)} HR ${pm(r.duty.HR)}`);
    console.log(`    lag behind HL: FL ${pm(r.lag.FL)} FR ${pm(r.lag.FR)} HR ${pm(r.lag.HR)}`);
    console.log(`    head: range ${pm(r.head.range_h)} h in the world, ${pm(r.head.range_vs_chest_h)} h against the chest; lowest ${pm(r.head.lowest_after_FL)} of a stride after FL lands`);
  }
}
