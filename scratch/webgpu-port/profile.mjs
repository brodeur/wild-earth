// node profile.mjs EXPR [top]: the harness Chrome's first tab under the V8 CPU profiler while EXPR (awaited) runs;
// prints self time by function (name, file:line) and the total, so three's per-frame CPU work can be read by part.
const PORT = +(process.env.CDP_PORT || 9384);
const [expr, top = 40] = process.argv.slice(2);
const T = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page')[0];
const ws = new WebSocket(T.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 100 });
await send('Profiler.start');
const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
const { result: { profile } } = await send('Profiler.stop');
const dt = {}; for (let i = 0; i < profile.samples.length; i++) dt[profile.samples[i]] = (dt[profile.samples[i]] || 0) + (profile.timeDeltas[i] || 0);
const self = new Map(); let total = 0;
for (const n of profile.nodes) {
  const t = (dt[n.id] || 0) / 1000; const f = n.callFrame;
  const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
  self.set(key, (self.get(key) || 0) + t); total += t;
}
console.log(JSON.stringify(r.result?.result?.value ?? r.result));
console.log('total ms', total.toFixed(1));
for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, +top)) console.log(v.toFixed(1).padStart(8), k);
ws.close(); process.exit(0);
