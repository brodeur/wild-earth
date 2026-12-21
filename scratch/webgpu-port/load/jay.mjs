// node jay.mjs <url> <outdir> <seconds> [as]: frames from ready through embodying a bird and flying, with long tasks and GPU errors
import { writeFileSync, mkdirSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9390);
const [url, out, secs = '80', as = 'scrubjay'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const logs = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) logs.push([m.params.type, m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 400)]);
  else if (m.method === 'Log.entryAdded') logs.push(['log:' + m.params.entry.level, (m.params.entry.text || '').slice(0, 700)]);
  else if (m.method === 'Runtime.exceptionThrown') logs.push(['exception', (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 500)]);
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
const pre = `window.__lt = { long: [], gpuErr: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}`;
const scr = await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
await send('Page.navigate', { url });
for (let i = 0; i < 420; i++) { const v = await ev(`new Promise(r => setTimeout(() => r(performance.getEntriesByName('we:ready').length || null), 1000))`); if (v) break; }
await ev(`(() => { const d = window.__weGpuState?.renderer?.backend?.device; if (d) d.addEventListener('uncapturederror', e => { window.__lt.gpuErr.push([Math.round(performance.now()), String(e.error?.message || e).slice(0, 600)]); }); return !!d; })()`);
const t0 = Date.now(); const rows = []; let asked = false, flying = false, i = 0;
while (Date.now() - t0 < +secs * 1000) {
  const st = JSON.parse(await ev(`JSON.stringify({ now: Math.round(performance.now()), on: !!window.__we?.ground?.on, code: window.__we?.ground?.code ?? null, sp: window.__we?.playerSpecies ?? null, n: window.__we?.animals?.count ?? null })`));
  if (!st.on && !st.sp && !asked && Date.now() - t0 > 30000) { asked = true; ev(`import(new URL('src/playable.js', location.href).href).then(m => m.playAs('${as}', { animals: __we.animals, spirit: __we.spirit, x: __we.flight.pos.x, z: __we.flight.pos.z, timeout: 300000 })).then(String)`); }
  if ((st.on || st.sp) && !flying) { flying = true; await ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'KeyW', bubbles: true })), 1)`); }
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
  const f = `s_${String(i++).padStart(3, '0')}_${st.now}.jpg`;
  if (r.result?.data) writeFileSync(`${out}/${f}`, Buffer.from(r.result.data, 'base64'));
  rows.push([f, st]);
  await ev('new Promise(r => setTimeout(r, 350))');
}
const res = JSON.parse(await ev(`JSON.stringify({ long: window.__lt.long.filter(x => x[1] > 250), gpuErrN: window.__lt.gpuErr.length, gpuErr: window.__lt.gpuErr.slice(0, 8), unported: window.__weGpuState ? [...__weGpuState.unported].map(([k, v]) => k + ': ' + v.why + ' @' + v.at) : null, lost: window.__weGpuState?.lost ?? null, marks: performance.getEntriesByType('mark').filter(m => /ready|frame2/.test(m.name)).map(m => [m.name, Math.round(m.startTime)]) })`));
writeFileSync(`${out}/result.json`, JSON.stringify({ url, rows, res, logs }, null, 1));
console.log(JSON.stringify(res).slice(0, 1500));
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scr.result.identifier });
ws.close(); process.exit(0);
