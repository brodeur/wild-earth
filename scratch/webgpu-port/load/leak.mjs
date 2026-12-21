// node leak.mjs <page> <outdir> [secs]: is a world left by Exit freed, and if not, what holds it (docs/webgpu-port.md,
// "The exited world: what kept it"). <page> client/ (the game) or client/webgpu-game.html (the entry page); PORT the
// server's port, CDP_PORT Chrome's, QS= appended to the query ('&net=0': no shared animals). The steps: a throwaway
// account on the server's own local hub, the title, home chosen and Started, secs played (W held), the world's scene,
// terrain, veg and animals tagged (a property `__leakTag_<what>_<rand>` holding an object, findable in a snapshot) and
// registered on a FinalizationRegistry, PRE=<file.js> evaluated on the page (a proposed change applied at run time),
// Exit, POST=<file.js> evaluated, then GCs and polls for a minute (stopping when all four are freed); SNAP=1 then takes a
// heap snapshot (<outdir>/snap.heapsnapshot, streamed) and the script map (<outdir>/scripts.json) for heappath.mjs.
import { writeFileSync, mkdirSync, readFileSync, createWriteStream } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9386), SP = +(process.env.PORT || 8797);
const [page, out, secsA = '30'] = process.argv.slice(2);
const secs = +secsA, E = process.env, QS = E.QS || '';
const H = 'utm10n_680_4280';
mkdirSync(out, { recursive: true });
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(), scripts = {}; let snapOut = null;
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'HeapProfiler.addHeapSnapshotChunk') snapOut?.write(m.params.chunk);
  else if (m.method === 'Debugger.scriptParsed') scripts[m.params.scriptId] = m.params.url;
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
  if (r.result?.exceptionDetails) return 'EXC ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 300); return r.result?.result?.value; };
const wait = ms => ev(`new Promise(r => setTimeout(() => r(1), ${ms}))`);
const until = async (expr, s = 300, step = 1000) => { for (let i = 0; i < s * 1000 / step; i++) { const v = await ev(expr); if (v && !String(v).startsWith('EXC')) return v; await wait(step); } return null; };
const key = (type, code) => ev(`(window.dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', key: '${code}', bubbles: true })), 1)`);
const log = (k, v) => console.log(k, typeof v === 'string' ? v.slice(0, 600) : JSON.stringify(v).slice(0, 600));
await send('Page.enable');
const base = `http://127.0.0.1:${SP}/${page}`;
await send('Page.navigate', { url: `${base}?tile=${H}${QS}` }); await wait(1500);
log('signup', await ev(`(async () => { const a = new Uint8Array(12); crypto.getRandomValues(a); const hx = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); const r = await fetch('/api/hub/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 't' + hx.slice(0, 10), password: hx + hx }) }); return r.status; })()`));
await send('Page.navigate', { url: `${base}?tile=${H}${QS}` }); await wait(1500);
// the entry page: every GPU buffer made from here on watched (a WeakRef, its label, destroyed or not; play.mjs exit's way)
if (page.includes('webgpu')) { await until(`window.__weGpuState?.renderer ? 1 : 0`, 60, 500); log('gpu watch', await ev(`(() => { const d = __weGpuState.renderer.backend.device, L = window.__gl = { refs: [] };
  for (const [fn, kind] of [['createBuffer', 'buf'], ['createTexture', 'tex']]) { const f0 = d[fn].bind(d); d[fn] = desc => { const o = f0(desc); const e = { kind, w: new WeakRef(o), dead: false, bytes: desc.size?.width ? desc.size.width * (desc.size.height || 1) * 4 : (desc.size || 0), world: window.__glWorld || 0, label: String(desc.label || '').slice(0, 60) }; const x0 = o.destroy.bind(o); o.destroy = () => { e.dead = true; return x0(); }; L.refs.push(e); return o; }; }
  return 'watching'; })()`)); }
await until(`window.__weTitle && (__weTitle.phase === 'lit' || __weTitle.phase === 'list') ? 1 : 0`, 120, 2000);
log('choose', await ev(`(__weTitle.choose('${H}'), 'chose ' + __weTitle.sel)`));
await until(`__weTitle.ready ? 1 : 0`, 300, 2000);
log('begin', await ev(`(__weTitle.begin(), 'begun')`));
await until(`window.__we && (!window.__weTitle || __weTitle.closed) ? 1 : 0`, 300, 2000);
await key('keydown', 'KeyW'); await wait(secs * 1000); await key('keyup', 'KeyW');
const rand = Math.random().toString(36).slice(2, 8);
log('watch', await ev(`(() => { window.__fin = { freed: [] }; const reg = new FinalizationRegistry(k => __fin.freed.push(k)); window.__finReg = reg; const W = __we;
  const o = { scene: W.scene, terrain: W.terrain, veg: W.veg, animals: W.animals };
  if (window.__weGpuState?.world) o.gpuworld = __weGpuState.world;
  for (const [k, v] of Object.entries(o)) { if (!v) continue; reg.register(v, k); v['__leakTag_' + k + '_${rand}'] = { leakTag: k }; }
  return Object.keys(o).join(' '); })()`));
if (E.PRE) log('pre', await ev(readFileSync(E.PRE, 'utf8')));
await ev(`(window.__glWorld = 1, 1)`);
log('exit', await ev(`(document.getElementById('exitBtn').click(), 'exit')`));
await wait(8000);
if (E.POST) log('post', await ev(readFileSync(E.POST, 'utf8')));
const want = await ev(`(() => { let n = 0; for (const k of ['scene', 'terrain', 'veg', 'animals', 'gpuworld']) if (k !== 'gpuworld' || window.__weGpuState) n++; return n; })()`);
let last = null;
for (let i = 0; i < 15; i++) {
  await send('HeapProfiler.collectGarbage'); await wait(4000);
  last = JSON.parse(await ev(`JSON.stringify({ freed: __fin.freed, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6), we: !!window.__we })`));
  log('poll ' + i, last); if (last.freed.length >= want) break;
}
// the GPU buffers made before the Exit (the title's and the world's) still live: by label, and TAGBUF=n tags n of them
// (`__leakTag_buf<i>_<label>`) for the snapshot
const gpu = await ev(`(() => { if (!window.__gl) return null; const by = {}; let n = 0, mb = 0; const tag = ${+(E.TAGBUF || 0)}, kind = '${E.TAGKIND || 'buf'}'; let t = 0;
  for (const e of __gl.refs) { if (e.world !== 0 || e.dead) continue; const o = e.w.deref(); if (!o) continue; n++; mb += e.bytes / 1e6; const k = e.kind + ' ' + (e.label.replace(/[0-9]+/g, '#') || '(none)'); const b = by[k] ||= [0, 0]; b[0]++; b[1] += e.bytes / 1e6;
    if (t < tag && e.kind === kind && e.bytes > 4096 && Math.random() < 0.3) { o['__leakTag_' + kind + t + '_' + k.replace(/[^a-z#]/gi, '')] = { buf: 1 }; t++; } }
  return { live: n, liveMB: +mb.toFixed(1), tagged: t, top: Object.entries(by).sort((x, y) => y[1][1] - x[1][1]).slice(0, 15).map(([k, v]) => k + ' x' + v[0] + ' ' + v[1].toFixed(1) + ' MB') }; })()`);
log('gpu live from before the Exit', gpu);
const res = { page, QS, last, gpu };
if (E.SNAP && (last.freed.length < want || E.TAGBUF)) {
  await send('Debugger.enable'); await wait(500); await send('Debugger.disable');
  writeFileSync(`${out}/scripts.json`, JSON.stringify(scripts));
  await send('HeapProfiler.enable');
  snapOut = createWriteStream(`${out}/snap.heapsnapshot`);
  await send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  await new Promise(r => snapOut.end(r)); snapOut = null;
  await send('HeapProfiler.disable');
  log('snapshot', `${out}/snap.heapsnapshot`);
}
writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 1));
if (!E.KEEP) await send('Page.navigate', { url: 'about:blank' });
ws.close(); process.exit(0);
