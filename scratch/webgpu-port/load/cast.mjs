// node cast.mjs <url> <outdir> [secondsAfterReady]: every frame the compositor sends (Page.startScreencast, 960 px wide)
// from navigation to some seconds after ready (the loading screen's few among them), each saved with its time on the page's clock (performance.now), so the
// first frames after ready can be seen as they were presented; result.json: the frames' times, the marks, long tasks
import { writeFileSync, mkdirSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9390);
const [url, out, after = '6'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(), frames = [];
let origin = null;   // wall seconds at the page's performance.timeOrigin
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.screencastFrame') {
    const { data, metadata, sessionId } = m.params;
    frames.push({ wall: metadata.timestamp, data });
    send('Page.screencastFrameAck', { sessionId });
  }
});
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable');
const pre = `window.__lt = { long: [] }; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}`;
const scr = await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
await send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 960, everyNthFrame: 1 });
await send('Page.navigate', { url });
let ready = null;
for (let i = 0; i < 3000 && !ready; i++) ready = await ev(`new Promise(r => setTimeout(() => r(performance.getEntriesByName('we:ready')[0]?.startTime | 0 || null), 200))`);
origin = await ev('performance.timeOrigin / 1000');
const now0 = await ev('performance.now()');
await ev(`new Promise(r => setTimeout(r, ${+after * 1000}))`);
await send('Page.stopScreencast');
const res = JSON.parse(await ev(`JSON.stringify({ long: __lt.long, marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('we:')).map(m => [m.name.slice(3), Math.round(m.startTime)]).slice(-6), form: window.__we?.playerSpecies ?? null })`));
const rows = frames.filter(f => f.wall >= origin).map((f, i) => { const t = Math.round((f.wall - origin) * 1000); writeFileSync(`${out}/f_${String(i).padStart(3, '0')}_${t}.jpg`, Buffer.from(f.data, 'base64')); return t; });
writeFileSync(`${out}/result.json`, JSON.stringify({ url, ready, castFrom: Math.round(now0), frames: rows, ...res }, null, 1));
console.log('ready', ready, 'cast from', Math.round(now0), 'frames', rows.length);
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scr.result.identifier });
ws.close(); process.exit(0);
