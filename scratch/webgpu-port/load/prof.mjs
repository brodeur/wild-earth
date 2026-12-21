// node prof.mjs <url> <out.json> [secondsAfterReady]: a CPU profile of the load and the first seconds, with the page's marks
import { writeFileSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9390);
const [url, out, after = '30'] = process.argv.slice(2);
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Profiler.enable');
await send('Profiler.setSamplingInterval', { interval: 2000 });
await send('Page.navigate', { url: 'about:blank' });
await send('Profiler.start');
await send('Page.navigate', { url });
for (let i = 0; i < 420; i++) { const v = await ev(`new Promise(r => setTimeout(() => r(performance.getEntriesByName('we:ready').length || null), 1000))`); if (v) break; }
await ev(`new Promise(r => setTimeout(r, ${+after * 1000}))`);
const marks = await ev(`JSON.stringify(performance.getEntriesByType('mark').filter(m => m.name.startsWith('we:')).map(m => [m.name.slice(3), Math.round(m.startTime)]))`);
const pnow = await ev('performance.now()');
const p = await send('Profiler.stop');
writeFileSync(out, JSON.stringify({ marks: JSON.parse(marks), pnow, profile: p.result.profile }));
console.log('wrote', out, 'pnow', Math.round(pnow));
ws.close(); process.exit(0);
