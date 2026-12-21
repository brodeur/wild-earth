// node play.mjs <scenario> <page> <outdir> [secs]: the kinds of play not run before on the entry page
// (docs/webgpu-port.md, "The entry page: the play not yet run"), the same steps on the game with page client/.
// <page> is a path under the server (client/webgpu-game.html or client/), PORT the server's port, CDP_PORT Chrome's.
// Scenarios:
//   ring   TILE= KIND=air|ground: the title, a place chosen, a body of that kind picked on the ring and kept, Start,
//          the flight in and the arrival embodied, then W held; frames from Start for <secs>
//   herd   TILE= (Lamar) BIRD=<code> or none (the spirit): from ready, the camera (or the bird) over the densest group
//          of the listed animals, re-aimed every 4 s at the densest group, for <secs>; HERD=1 alarms the nearest herd
//          every 20 s (animals.herdAlarm, the elk-gait harness's way)
//   walk   TILE= as the coyote (?as=coyote): W held (Shift too with RUN=1) on one heading for <secs>, then turned about
//          and the same back (BACK=1)
//   drop   home for secs, Exit, the title left alone a minute: which of the world's objects are finalized
//   exit   (PROF=1: a CPU profile of the second place's load) home a minute, Exit, Lamar chosen on the title and Started, a minute, Exit, home again (secs per place),
//          Exit to the title; FinalizationRegistry on each world's scene, terrain, veg, animals and port (suffixed 0, 1, 2),
//          renderer-side objects counted at each step; POST=<file.js> evaluated after each Exit
// Extra query: QS= appended to the page's query (e.g. '&nodefer=1', '&date=2026-07-15'). A screenshot every 0.5 s with
// the page's counters (no position kept: the terrain chunk index and the metres walked only); result.json with the rows,
// the long tasks over 250 ms, the device's errors, the notes, the deferral's lateness (late.js) on the entry, and each
// arrival's black measured in the page (arrive.js: res.arr).
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.CDP_PORT || 9387), SP = +(process.env.PORT || 8796);
const [scen, page, out, secsA = '180'] = process.argv.slice(2);
const secs = +secsA, E = process.env, QS = E.QS || '';
const TILE = E.TILE || (scen === 'herd' ? 'utm12n_557_4964' : 'utm10n_680_4280');
const ENTRY = page.includes('webgpu');
mkdirSync(out, { recursive: true });
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(), logs = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') logs.push(['exception', (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 300)]);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push(['error', m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300)]);
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
  if (r.result?.exceptionDetails) return 'EXC ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 300); return r.result?.result?.value; };
const wait = ms => ev(`new Promise(r => setTimeout(() => r(1), ${ms}))`);
await send('Page.enable'); await send('Runtime.enable');
const pre = `window.__lt = { long: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}`;
// arrive.js (the black at each arrival, measured in the page) on both pages, before the page's own scripts
const scr = await send('Page.addScriptToEvaluateOnNewDocument', { source: pre + '\n' + readFileSync(`${HERE}/arrive.js`, 'utf8') });
const nav = async url => { await send('Page.navigate', { url }); await wait(1500); };
const base = `http://127.0.0.1:${SP}/${page}`;
const until = async (expr, s = 300, step = 1000) => { for (let i = 0; i < s * 1000 / step; i++) { const v = await ev(expr); if (v && !String(v).startsWith('EXC')) return v; await wait(step); } return null; };
const key = (type, code) => ev(`(window.dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', key: '${code}', shiftKey: ${code === 'ShiftLeft' && type === 'keydown'}, bubbles: true })), 1)`);
const readyExpr = `performance.getEntriesByName('we:ready').length ? 1 : 0`;
const late = readFileSync(`${HERE}/late.js`, 'utf8');
const lateOn = async () => (ENTRY ? ev(late) : 'game');

// the page's counters at a sample; inView: listed animals within 1.5 km inside the camera's frustum
const STATE = `(() => { const W = window.__we, G = window.__weGpuState, out = { t: Math.round(performance.now()) };
  if (window.__weTitle && !__weTitle.closed) out.title = __weTitle.phase;
  if (!W) return JSON.stringify(out);
  out.hour = W.clock?.hour != null ? +W.clock.hour.toFixed(2) : null; if (W.weather?.fx) out.wx = Object.entries(W.weather.fx).filter(([k, v]) => typeof v === 'number' && v).map(([k, v]) => k + ':' + +v.toFixed(2)).join(' ');
  out.form = W.ground?.on ? W.ground.code : (W.playerSpecies || 'spirit');
  const A = W.animals; out.n = A?.list?.length ?? null; out.mirror = A?.mirror ?? null;
  const C = W.camera; if (C && A?.list) { C.updateMatrixWorld(); const M = C.projectionMatrix.clone().multiply(C.matrixWorldInverse), v = C.position.clone(); let k = 0;
    for (const a of A.list) { const dx = a.x - C.position.x, dz = a.z - C.position.z; if (dx * dx + dz * dz > 2.25e6) continue; v.set(a.x, (a.y ?? 0) + 0.5, a.z).applyMatrix4(M); if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z <= 1 && v.z >= -1) k++; }
    out.inView = k; }
  const R = W.renderer; out.calls = R?.info?.render?.calls ?? R?.info?.render?.drawCalls ?? null; out.geo = R?.info?.memory?.geometries ?? null; out.tex = R?.info?.memory?.textures ?? null;
  const T = W.terrain?.chunkInfo, F = W.flight?.pos; if (T && F) out.chunk = Math.floor(F.x / T.cs) + ',' + Math.floor(-F.z / T.cs);
  if (F) { const L = window.__walk ||= { x: F.x, z: F.z, d: 0 }; L.d += Math.hypot(F.x - L.x, F.z - L.z); L.x = F.x; L.z = F.z; out.walked = Math.round(L.d); }
  const V = W.veg; if (V?.lastCenter) { const k = V.lastCenter.join(); const S = window.__vegC ||= { k, mid: 0 }; if (S.k !== k) { S.k = k; S.mid++; } out.midRebuilds = S.mid; }
  if (G) { out.deferred = G.deferred; out.ap = G.asyncPipes; out.gpuErr = G.gpuErrors?.n ?? null; out.notes = G.unported?.size ?? null; out.lost = G.lost || null; }
  if (window.__late) out.lateOpen = __late.open.size;
  return JSON.stringify(out); })()`;
const rows = []; let shot = 0;
const sample = async (s, every = null, label = '') => {
  const t0 = Date.now(); let k = 0;
  while (Date.now() - t0 < s * 1000) {
    const st = JSON.parse(await ev(STATE) || '{}'); st.step = label;
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
    const f = `s_${String(shot++).padStart(4, '0')}.jpg`;
    if (r.result?.data) writeFileSync(`${out}/${f}`, Buffer.from(r.result.data, 'base64'));
    rows.push([f, st]);
    if (every && ++k % every.n === 0) await every.f();
    await wait(500);
  }
};
// the densest group: the listed animal with the most others within 80 m (no position returned)
const DENSE = `(() => { const L = __we.animals.list.filter(a => !a.dead); let best = null, bn = -1; for (const a of L) { let n = 0; for (const b of L) { const dx = a.x - b.x, dz = a.z - b.z; if (dx * dx + dz * dz < 6400) n++; } if (n > bn) { bn = n; best = a; } } window.__dense = best && { x: best.x, z: best.z }; return bn; })()`;

const res = { scen, page, QS, TILE, steps: [] };
const note = (k, v) => { res.steps.push([k, v]); console.log(k, typeof v === 'string' ? v.slice(0, 300) : JSON.stringify(v).slice(0, 300)); };
const signup = async () => {
  await nav(`${base}?tile=${TILE}${QS}`);
  // a throwaway account on this server's own local hub (127.0.0.1), random, never printed (as game.sh play)
  note('signup', await ev(`(async () => { const a = new Uint8Array(12); crypto.getRandomValues(a); const hx = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); const r = await fetch('/api/hub/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 't' + hx.slice(0, 10), password: hx + hx }) }); return r.status; })()`));
};
const titleTo = async (T, kind) => {
  await until(`window.__weTitle && (__weTitle.phase === 'lit' || __weTitle.phase === 'list') ? 1 : 0`, 120, 2000);
  note('choose', await ev(`(__weTitle.choose('${T}'), 'chose ' + __weTitle.sel)`));
  await until(`__weTitle.ring && __weTitle.ring.items.size ? 1 : 0`, 60, 1000);
  if (kind) note('pick', await ev(`(() => { const R = __weTitle.ring; const c = [...R.items.entries()].find(([k, it]) => it.kind === '${kind}')?.[0]; if (!c) return 'none of kind ${kind}'; R.select(c); return 'picked ' + c + ' kept: ' + __weTitle.body; })()`));
  await until(`__weTitle.ready ? 1 : 0`, 300, 2000);
  note('begin', await ev(`(__weTitle.begin(), 'begun ' + __weTitle.body)`));
};

if (scen === 'ring') {
  await signup(); await nav(`${base}?tile=${TILE}${QS}`);
  await titleTo(TILE, E.KIND || 'air');
  let held = false;
  await sample(secs, { n: 4, f: async () => {
    const on = await ev(`!!(window.__we && (__we.ground?.on || (__we.playerSpecies && __we.playerSpecies !== 'spirit')))`);
    if (on && !held) { held = true; note('embodied at sample', rows.length); await lateOn(); await key('keydown', 'KeyW'); }
  } }, 'start');
  await key('keyup', 'KeyW');
} else if (scen === 'herd') {
  const bird = E.BIRD || '';
  await nav(`${base}?tile=${TILE}&skip=1${QS}`);
  note('ready', await until(readyExpr, 300, 1000));
  note('late', await lateOn());
  note('dense', await ev(DENSE));
  if (!bird) note('air', await ev(`(() => { const d = __dense, f = __we.flight; f.reset(d.x + 120, d.z + 120, 40); f.yaw = Math.atan2(120, 120); f.pitch = -0.25; f.hover = true; f.speed = 0; return 'over the group, 40 m up'; })()`));
  else {
    // the spirit moved over the group first, so that a bird summoned for playAs (none listed near) is there
    await ev(`(() => { const d = __dense, f = __we.flight; f.reset(d.x + 120, d.z + 120, 40); return 1; })()`); await wait(3000);
    note('playAs', await ev(`import(new URL('src/playable.js', location.href).href).then(m => m.playAs('${bird}', { animals: __we.animals, spirit: __we.spirit, x: __dense.x, z: __dense.z, timeout: 60000 })).then(String)`));
    await wait(3000);
    note('form', await ev(`__we.playerSpecies || 'spirit'`));
    await key('keydown', 'KeyW');
  }
  const aim = async () => {
    await ev(DENSE);
    if (!bird) await ev(`(() => { const d = __dense, f = __we.flight; const dx = f.pos.x - d.x, dz = f.pos.z - d.z, r = Math.hypot(dx, dz) || 1; if (r > 300) f.reset(d.x + 120, d.z + 120, 40); f.yaw = Math.atan2(-(d.x - f.pos.x), -(d.z - f.pos.z)); f.pitch = -0.25; return 1; })()`);
    else await ev(`(() => { const d = __dense, f = __we.flight; f.yaw = Math.atan2(-(d.x - f.pos.x), -(d.z - f.pos.z)); return 1; })()`);
    if (E.HERD) await ev(`(() => { const A = __we.animals, F = __we.flight; let g = null, bd = 1e18, m = null; for (const a of A.list) { if (!a.group) continue; const d = (a.x - F.pos.x) ** 2 + (a.z - F.pos.z) ** 2; if (d < bd) { bd = d; g = a.group; m = a; } } if (g) A.herdAlarm(g, m, m.x + 18, m.z + 10, m.rng); return !!g; })()`);
  };
  // spirit: orbit the group (yaw re-aimed, 8 m/s forward) so the view sweeps the herd
  if (!bird) await ev(`(() => { window.__orb = setInterval(() => { const f = __we.flight, d = window.__dense; if (!d) return; const a = Math.atan2(f.pos.x - d.x, f.pos.z - d.z) + 0.01; f.pos.x = d.x + 120 * Math.sin(a); f.pos.z = d.z + 120 * Math.cos(a); f.yaw = Math.atan2(-(d.x - f.pos.x), -(d.z - f.pos.z)); }, 50); return 1; })()`);
  await sample(secs, { n: 8, f: aim }, bird || 'spirit');
  await ev(`clearInterval(window.__orb)`); await key('keyup', 'KeyW');
} else if (scen === 'walk') {
  await nav(`${base}?tile=${TILE}&skip=1&as=coyote${QS}`);
  note('ready', await until(readyExpr, 300, 1000));
  note('on', await until(`__we.ground?.on ? 1 : 0`, 90, 1000) || await ev(`import(new URL('src/playable.js', location.href).href).then(m => m.playAs('coyote', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 120000 })).then(String)`));
  await until(`__we.ground?.on ? 1 : 0`, 60, 1000);
  note('late', await lateOn());
  // 60 m short of the next terrain chunk boundary to the east (cs: terrain.chunkInfo), heading east (yaw -pi/2)
  if (E.START) note('placed', await ev(`(() => { const W = __we, cs = W.terrain.chunkInfo.cs, F = W.flight; const x = (Math.floor(F.pos.x / cs) + 1) * cs - 60; W.ground.place(x, F.pos.z); W.flight.yaw = -Math.PI / 2; return 'placed 60 m west of a chunk edge, cs ' + cs; })()`));
  note('yaw', await ev(`(window.__yaw = __we.flight.yaw, 1)`));
  const hold = async () => { await ev(`(__we.flight.yaw = window.__yaw, 1)`); await key('keydown', 'KeyW'); if (E.RUN) await key('keydown', 'ShiftLeft'); };
  await hold();
  await sample(secs, { n: 4, f: hold }, 'out');
  if (E.BACK) {
    await ev(`(window.__yaw += Math.PI, __we.flight.yaw = window.__yaw, 1)`);
    await hold();
    await sample(secs, { n: 4, f: hold }, 'back');
  }
  await key('keyup', 'KeyW'); await key('keyup', 'ShiftLeft');
} else if (scen === 'exit') {
  const H = 'utm10n_680_4280', LM = 'utm12n_557_4964';
  await signup(); await nav(`${base}?tile=${H}${QS}`);
  if (ENTRY) await until(`window.__weGpuState?.renderer ? 1 : 0`, 60, 500);
  // GPU objects made from here on, on the entry: each buffer and texture by a WeakRef, destroyed ones marked; at each
  // count, those made and not destroyed that are still reachable (a GC first where the page allows it)
  if (ENTRY) note('gpu watch', await ev(`(() => { const d = __weGpuState.renderer.backend.device, L = window.__gl = { refs: [] };
    for (const [fn, kind] of [['createBuffer', 'buf'], ['createTexture', 'tex']]) { const f0 = d[fn].bind(d); d[fn] = desc => { const o = f0(desc); const e = { kind, w: new WeakRef(o), dead: false, bytes: desc.size || 0, world: window.__glWorld || 0, label: String(desc.label || '').slice(0, 60) }; const x0 = o.destroy.bind(o); o.destroy = () => { e.dead = true; return x0(); }; L.refs.push(e); return o; }; }
    return 'watching'; })()`));
  // CLOG=1: each compileAsync the page makes, timed (its synchronous part), by world and by whether the world was ready
  if (E.CLOG && ENTRY) await ev(`(() => { const r = __weGpuState.renderer, c0 = r.compileAsync; window.__clog = []; r.compileAsync = function (o, ...a) { const t = performance.now(), p = c0.call(this, o, ...a), ms = performance.now() - t; let n = 0; o?.traverse?.(() => n++); __clog.push([window.__glWorld || 0, !!__weGpuState.world?.ready, o?.isScene ? 'scene' : (o?.material?.name || o?.name || o?.type), n, Math.round(ms * 10) / 10, Math.round(t)]); return p; }; return 1; })()`);
  await titleTo(H, null);
  await until(`window.__we && (!window.__weTitle || __weTitle.closed) ? 1 : 0`, 300, 2000);
  note('late', await lateOn());
  // each world's scene and its renderer-side objects watched for collection (watch(k): the world played now, labels
  // suffixed k); POST=<file.js> is evaluated after each Exit (a proposed main.js change applied at run time)
  const watch = async k => note('watch ' + k, await ev(`(() => { window.__fin ||= { freed: [] }; const reg = window.__finReg ||= new FinalizationRegistry(x => __fin.freed.push(x)); const W = __we; for (const [n, o] of [['scene', W.scene], ['terrain', W.terrain], ['veg', W.veg], ['animals', W.animals], ['gpu world', window.__weGpuState?.world], ['gpu ports', window.__weGpuState?.ports]]) if (o) reg.register(o, n + ${k}); return 'registered'; })()`));
  const post = async () => { if (E.POST) note('post', await ev(readFileSync(E.POST, 'utf8'))); };
  await watch(0);
  const mem = async label => { for (let i = 0; i < 5; i++) { await send('HeapProfiler.collectGarbage'); await wait(2000); } note('mem ' + label, await ev(`(async () => {
    const R = window.__we?.renderer || window.__weRenderer, o = { geo: R?.info?.memory?.geometries, tex: R?.info?.memory?.textures, freed: window.__fin?.freed.slice(), heapMB: Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6) };
    if (window.__gl) { const by = {}; for (const e of __gl.refs) { const k = e.kind + ' w' + e.world; const b = by[k] ||= { made: 0, destroyed: 0, liveReachable: 0, liveMB: 0 }; b.made++; if (e.dead) b.destroyed++; else if (e.w.deref()) { b.liveReachable++; b.liveMB += e.bytes / 1e6; const L = b.labels ||= {}; const lk = e.label.replace(/[0-9]+/g, '#') || '(none)'; L[lk] = (L[lk] || 0) + e.bytes / 1e6; } }
      for (const b of Object.values(by)) if (b.labels) b.labels = Object.entries(b.labels).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => k + ' ' + v.toFixed(1) + ' MB'); for (const b of Object.values(by)) b.liveMB = +b.liveMB.toFixed(1); o.gpu = by; }
    if (window.__clog) { const by = {}; for (const [wd, rd, n, k, ms] of __clog) { const b = by['w' + wd + (rd ? ' ready' : ' load')] ||= { calls: 0, ms: 0, top: {} }; b.calls++; b.ms += ms; if (/animal/.test(n)) b.animals = (b.animals || 0) + 1; const tk = b.top[n] ||= [0, 0]; tk[0]++; tk[1] += ms; } const rd = performance.getEntriesByName('we:ready').map(m => Math.round(m.startTime)); for (const [wd, , n, , , t] of __clog) { if (!/animal/.test(n)) continue; const b = by['w' + wd + ' animalT'] ||= { first: t - (rd[wd] || 0), last: 0 }; b.last = t - (rd[wd] || 0); } for (const b of Object.values(by)) { if (b.first !== undefined) continue; b.ms = Math.round(b.ms); b.top = Object.entries(b.top).sort((x, y) => y[1][1] - x[1][1]).slice(0, 12).map(([n, v]) => n + ' x' + v[0] + ' ' + Math.round(v[1]) + 'ms'); } o.clog = by; }
    return o; })()`)); };
  await key('keydown', 'KeyW'); await sample(secs, null, 'home'); await key('keyup', 'KeyW');
  await mem('home');
  await ev(`(window.__glWorld = 1, 1)`);
  note('exit', await ev(`(document.getElementById('exitBtn').click(), 'exit')`));
  await sample(8, null, 'title'); await post();
  // PROF=1: a CPU profile of the second place's load and first frames (prof.json in the out folder)
  if (E.PROF) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 }); await send('Profiler.start'); }
  await titleTo(LM, null);
  await sample(10, null, 'to lamar');
  if (E.PROF) { await until(`performance.getEntriesByName('we:frame1').length > 1 ? 1 : 0`, 300, 1000); const p = await send('Profiler.stop'); writeFileSync(`${out}/prof.json`, JSON.stringify({ marks: JSON.parse(await ev(`JSON.stringify(performance.getEntriesByType('mark').filter(m => m.name.startsWith('we:')).map(m => [m.name.slice(3), Math.round(m.startTime)]))`)), profile: p.result.profile })); }
  await until(`window.__we && (!window.__weTitle || __weTitle.closed) ? 1 : 0`, 300, 2000);
  await watch(1);
  await key('keydown', 'KeyW'); await sample(secs, null, 'lamar'); await key('keyup', 'KeyW');
  await mem('lamar');
  await ev(`(window.__glWorld = 2, 1)`);
  note('exit2', await ev(`(document.getElementById('exitBtn').click(), 'exit')`));
  await sample(8, null, 'title2'); await post();
  await titleTo(H, null);
  await until(`window.__we && (!window.__weTitle || __weTitle.closed) ? 1 : 0`, 300, 2000);
  await watch(2);
  await key('keydown', 'KeyW'); await sample(secs, null, 'home2'); await key('keyup', 'KeyW');
  await mem('home2');
  // and a third Exit: the title alone, every world gone (all three worlds' objects finalized when none is kept)
  await ev(`(window.__glWorld = 3, 1)`);
  note('exit3', await ev(`(document.getElementById('exitBtn').click(), 'exit')`));
  await sample(8, null, 'title3'); await post();
  await wait(20000);
  await mem('title3');
} else if (scen === 'drop') {
  // the first world's teardown alone: home for secs, its objects registered, Exit, then the title left to itself and
  // polled every 4 s for a minute (one GC first): what has been finalized
  await signup(); await nav(`${base}?tile=utm10n_680_4280${QS}`);
  await titleTo('utm10n_680_4280', null);
  await until(`window.__we && (!window.__weTitle || __weTitle.closed) ? 1 : 0`, 300, 2000);
  await sample(secs, null, 'home');
  note('watch', await ev(`(() => { window.__fin = { freed: [] }; const reg = new FinalizationRegistry(k => __fin.freed.push([k, Math.round(performance.now())])); window.__finReg = reg; const W = __we; reg.register(W.scene, 'scene'); reg.register(W.terrain, 'terrain'); reg.register(W.veg, 'veg'); reg.register(W.animals, 'animals'); if (window.__weGpuState?.world) { reg.register(__weGpuState.world, 'gpu world'); if (__weGpuState.ports) reg.register(__weGpuState.ports, 'gpu ports'); } return 'registered'; })()`));
  const t0 = await ev('performance.now()');
  note('exit', await ev(`(document.getElementById('exitBtn').click(), Math.round(performance.now()))`));
  await wait(6000); await send('HeapProfiler.collectGarbage');
  for (let i = 0; i < 15; i++) { await wait(4000); const v = await ev(`JSON.stringify({ freed: __fin.freed, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6) })`); note('poll ' + i, v); if (JSON.parse(v).freed.length >= 4) break; }
}
{ const v = await ev(`window.__arr ? JSON.stringify(__arr.sum()) : 'null'`); try { res.arr = JSON.parse(v || 'null'); } catch (e) { res.arr = null; console.log('arr failed', String(v).slice(0, 400)); } }
console.log('arr', JSON.stringify((res.arr || []).map(a => { const { frames, ...x } = a; return x; })));
res.late = ENTRY ? await ev(`window.__late ? JSON.stringify(__late.sum()) : null`) : null;
res.end = JSON.parse(await ev(`JSON.stringify({ long: __lt.long.filter(x => x[1] > 250), gpuErr: window.__weGpuState?.gpuErrors ?? null, notes: window.__weGpuState ? [...__weGpuState.unported].map(([k, v]) => k + ': ' + v.why + ' (' + v.object + ') @' + v.at) : null, lost: window.__weGpuState?.lost ?? null, marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('we:')).map(m => [m.name.slice(3), Math.round(m.startTime)]).slice(-12) })`) || '{}');
writeFileSync(`${out}/result.json`, JSON.stringify({ ...res, rows, logs }, null, 1));
console.log('late', res.late);
console.log('end', JSON.stringify(res.end).slice(0, 1500));
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scr.result.identifier });
if (!E.KEEP) await send('Page.navigate', { url: 'about:blank' });   // (KEEP=1: the page left open to look at)
ws.close(); process.exit(0);
