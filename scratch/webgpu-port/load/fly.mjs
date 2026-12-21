// node fly.mjs <url> <outdir> <seconds> [bird]: from ready, as a bird (the URL's ?as=, or playAs(bird) after 5 s if the
// page is still the spirit), flying forward (W held) and turned every 4 s toward the nearest group of animals 60-400 m
// off (no position is printed or kept); a screenshot every 0.5 s with the page's counters: the form, the animals
// listed, the node states built and pipelines made since the last row (window.__weGpuState.pipes byName), draws
// deferred; result.json: the rows, the long tasks over 500 ms, the device's errors, the notes left. The dark frames are
// the caller's to find in the screenshots.
import { writeFileSync, mkdirSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9390);
const [url, out, secs = '180', bird = ''] = process.argv.slice(2);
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
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable');
const pre = `window.__lt = { long: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}`;
const scr = await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
await send('Page.navigate', { url });
let ready = null;
for (let i = 0; i < 3000 && !ready; i++) ready = await ev(`new Promise(r => setTimeout(() => r(performance.getEntriesByName('we:ready')[0]?.startTime | 0 || null), 200))`);
// the steering: toward the nearest animal 60-400 m off, every 4 s (in the page; nothing of where is returned)
await ev(`(() => { window.__fly = setInterval(() => { const A = window.__we?.animals, F = window.__we?.flight; if (!A || !F) return;
  let best = null, bd = 1e18; for (const a of A.list) { const dx = a.x - F.pos.x, dz = a.z - F.pos.z, d = dx * dx + dz * dz; if (d > 3600 && d < 160000 && d < bd) { bd = d; best = a; } }
  if (best) F.yaw = Math.atan2(-(best.x - F.pos.x), -(best.z - F.pos.z)); }, 4000); return 1; })()`);
const key = (type, code) => ev(`(window.dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', key: '${code}', bubbles: true })), 1)`);
const t0 = Date.now(), rows = []; let asked = false, prev = {}, i = 0;
await key('keydown', 'KeyW');
while (Date.now() - t0 < +secs * 1000) {
  const st = JSON.parse(await ev(`JSON.stringify({ t: Math.round(performance.now()), sp: window.__we?.playerSpecies ?? null, n: window.__we?.animals?.list?.length ?? null, mirror: window.__we?.animals?.mirror ?? null,
    by: window.__weGpuState?.pipes?.byName ?? {}, d: window.__weGpuState?.deferred ?? 0, ap: window.__weGpuState?.asyncPipes ?? 0 })`));
  if (bird && (!st.sp || st.sp === 'spirit') && !asked && Date.now() - t0 > 5000) { asked = true; ev(`import(new URL('src/playable.js', location.href).href).then(m => m.playAs('${bird}', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 300000 })).then(String)`); }
  const built = {}; for (const [k, v] of Object.entries(st.by)) if (v !== (prev[k] || 0)) built[k] = v - (prev[k] || 0);
  prev = st.by; delete st.by; st.built = built;
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
  const f = `s_${String(i++).padStart(3, '0')}_${st.t}.jpg`;
  if (r.result?.data) writeFileSync(`${out}/${f}`, Buffer.from(r.result.data, 'base64'));
  rows.push([f, st]);
  if (i % 40 === 0) await key('keydown', 'KeyW');   // (held again: a body change may drop it)
  await ev('new Promise(r => setTimeout(r, 500))');
}
await key('keyup', 'KeyW');
const res = JSON.parse(await ev(`(clearInterval(window.__fly), JSON.stringify({ long: __lt.long.filter(x => x[1] > 500), longN: __lt.long.length, gpuErr: window.__weGpuState?.gpuErrors ? __weGpuState.gpuErrors.n : null, unported: window.__weGpuState ? [...__weGpuState.unported].map(([k, v]) => k + ': ' + v.why + ' (' + v.object + ') @' + v.at) : null, lost: window.__weGpuState?.lost ?? null }))`));
writeFileSync(`${out}/result.json`, JSON.stringify({ url, ready, rows, res, logs }, null, 1));
console.log('ready', ready, JSON.stringify(res).slice(0, 1500));
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scr.result.identifier });
ws.close(); process.exit(0);
