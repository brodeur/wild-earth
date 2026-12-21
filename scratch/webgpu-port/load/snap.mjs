// node snap.mjs <out.heapsnapshot> [pre.js]: a heap snapshot of Chrome's first page (CDP_PORT) after five GCs, with the
// page's script map beside it (<out>.scripts.json, for heappath.mjs --scripts); pre.js is evaluated first (to tag
// objects with a `__leakTag_*` property, e.g. the live GPU buffers play.mjs's exit scenario watches)
import { readFileSync, writeFileSync, createWriteStream } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9386);
const [out, pre] = process.argv.slice(2);
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0, sink = null; const pend = new Map(), scripts = {};
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'HeapProfiler.addHeapSnapshotChunk') sink?.write(m.params.chunk);
  else if (m.method === 'Debugger.scriptParsed') scripts[m.params.scriptId] = m.params.url;
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
if (pre) { const r = await send('Runtime.evaluate', { expression: readFileSync(pre, 'utf8'), awaitPromise: true, returnByValue: true }); console.log('pre', JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description).slice(0, 400)); }
for (let i = 0; i < 5; i++) { await send('HeapProfiler.collectGarbage'); await new Promise(r => setTimeout(r, 1500)); }
await send('Debugger.enable'); await new Promise(r => setTimeout(r, 500)); await send('Debugger.disable');
writeFileSync(out + '.scripts.json', JSON.stringify(scripts));
await send('HeapProfiler.enable');
sink = createWriteStream(out);
await send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
await new Promise(r => sink.end(r)); sink = null;
await send('HeapProfiler.disable');
console.log('snapshot', out);
ws.close(); process.exit(0);
