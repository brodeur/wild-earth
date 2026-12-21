// node loadtime.mjs <url> <outdir> [secondsAfterReady]: marks, long tasks, rAF gaps, screenshots after ready
import { writeFileSync, mkdirSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9390);
const [url, out, after = '30'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const logs = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) logs.push([Math.round(m.params.timestamp), m.params.type, m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300)]);
  else if (m.method === 'Log.entryAdded') logs.push([Math.round(m.params.entry.timestamp), 'log:' + m.params.entry.level, (m.params.entry.text || '').slice(0, 600)]);
  else if (m.method === 'Runtime.exceptionThrown') logs.push([Math.round(m.params.timestamp), 'exception', (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 300)]);
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
const pre = `window.__lt = { raf: [], long: [] };
(function loop(t) { const L = window.__lt.raf; L.push(Math.round(performance.now())); requestAnimationFrame(loop); })();
try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}`;
const scr = await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
const t0 = Date.now();
await send('Page.navigate', { url });
let ready = null;
for (let i = 0; i < 420; i++) {
  const v = await ev(`new Promise(r => setTimeout(() => r(performance.getEntriesByName('we:ready').length ? Math.round(performance.getEntriesByName('we:ready')[0].startTime) : (document.getElementById('status')?.textContent || '').startsWith('error') ? 'ERR ' + document.getElementById('status').textContent : null), 1000))`);
  if (v != null) { ready = v; break; }
}
console.log('ready at', ready, 'wall', Date.now() - t0);
await ev(`(() => { const d = window.__weGpuState?.renderer?.backend?.device; window.__lt.gpuErr = []; if (d) d.addEventListener('uncapturederror', e => { window.__lt.gpuErr.push([Math.round(performance.now()), String(e.error?.message || e).slice(0, 500)]); }); return !!d; })()`);
const N = +after;
for (let i = 0; i < N; i++) {
  const now = await ev('Math.round(performance.now())');
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
  if (r.result?.data) writeFileSync(`${out}/s_${String(i).padStart(2, '0')}_${now}.jpg`, Buffer.from(r.result.data, 'base64'));
  await ev('new Promise(r => setTimeout(r, 900))');
}
const res = await ev(`(() => { const L = window.__lt, gaps = []; for (let i = 1; i < L.raf.length; i++) if (L.raf[i] - L.raf[i - 1] > 300) gaps.push([L.raf[i - 1], L.raf[i] - L.raf[i - 1]]);
  return JSON.stringify({ marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('we:')).map(m => [m.name.slice(3), Math.round(m.startTime)]), long: L.long.filter(x => x[1] > 400), gaps, frames: L.raf.length, now: Math.round(performance.now()),
    hour: window.__we?.clock?.hour ?? null, gpu: !!window.__weGpuState, unported: window.__weGpuState ? [...__weGpuState.unported].map(([k, v]) => k + ': ' + v.why + ' @' + v.at) : null, lost: window.__weGpuState?.lost ?? null, gpuErr: (L.gpuErr || []).length, gpuErrFirst: (L.gpuErr || []).slice(0, 6), ground: !!window.__we?.ground?.on, code: window.__we?.ground?.code ?? null }); })()`);
writeFileSync(`${out}/result.json`, JSON.stringify({ url, ready, result: JSON.parse(res), logs }, null, 1));
console.log(res.slice(0, 200)); console.log('logs', logs.length);
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scr.result.identifier });
ws.close(); process.exit(0);
