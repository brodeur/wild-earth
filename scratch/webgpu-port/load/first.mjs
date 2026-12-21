// node first.mjs <url> <outdir> [seconds]: the frames right after ready, a screenshot as fast as CDP gives them, each
// with the page's time, its mean brightness left to sheet.py; the page's frame and build counters at each
// (window.__weGpuState: deferred draws, async pipelines, pipes.frames) and the long tasks
import { writeFileSync, mkdirSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9390);
const [url, out, secs = '6'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable');
const pre = `window.__lt = { long: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}`;
const scr = await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
await send('Page.navigate', { url });
let ready = null;
for (let i = 0; i < 3000 && !ready; i++) ready = await ev(`new Promise(r => setTimeout(() => r(performance.getEntriesByName('we:ready')[0]?.startTime | 0 || null), 100))`);
const t0 = Date.now(), rows = [];
while (Date.now() - t0 < +secs * 1000) {
  const st = await ev(`JSON.stringify({ t: Math.round(performance.now()), d: window.__weGpuState?.deferred ?? null, ap: window.__weGpuState?.asyncPipes ?? null, form: window.__we?.playerSpecies ?? null, spirit: !!window.__weGpuState?.inSpirit })`);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
  const s = JSON.parse(st);
  if (r.result?.data) writeFileSync(`${out}/s_${String(rows.length).padStart(3, '0')}_${s.t}.jpg`, Buffer.from(r.result.data, 'base64'));
  rows.push(s);
}
const res = await ev(`JSON.stringify({ long: __lt.long, frames: window.__weGpuState?.pipes?.frames?.slice(0, 40) ?? null, marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('we:')).map(m => [m.name.slice(3), Math.round(m.startTime)]).slice(-8) })`);
writeFileSync(`${out}/result.json`, JSON.stringify({ url, ready, rows, ...JSON.parse(res) }, null, 1));
console.log('ready', ready, 'shots', rows.length);
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scr.result.identifier });
ws.close(); process.exit(0);
