// node heldprof.mjs [frames] : a CPU profile of N held frames (default 300) on the loaded page, after exp.sh has left it
// holding the start view with xp.js loaded (__xp.frame, each frame followed by the queue's idle); prints the frames'
// CPU time and the top self times by function and by file (the speed lane, docs/webgpu-port.md)
const PORT = +(process.env.CDP_PORT || 9388), N = +(process.argv[2] || 300);
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 300000 })).result?.result?.value;
await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 100 });
await ev(`(async () => { for (let i = 0; i < 4; i++) { __xp.frame(); await __xp.idle(); } })()`);
await send('Profiler.start');
const cpu = await ev(`(async () => { let c = 0; for (let i = 0; i < ${N}; i++) { const t = performance.now(); __xp.frame(); c += performance.now() - t; await __xp.idle(); } return c / ${N}; })()`);
const { result: { profile: P } } = await send('Profiler.stop');
const self = new Map(), dt = new Map(); let tot = 0;
for (let i = 0; i < P.samples.length; i++) { const d = P.timeDeltas[i] || 0; dt.set(P.samples[i], (dt.get(P.samples[i]) || 0) + d); }
const byFn = new Map(), byFile = new Map();
for (const n of P.nodes) { const t = (dt.get(n.id) || 0) / 1000; if (!t) continue; const f = n.callFrame, nm = f.functionName || '(anon)';
  if (nm === '(idle)' || nm === '(program)' || nm === '(garbage collector)') { byFn.set(nm, (byFn.get(nm) || 0) + t); continue; }
  tot += t; const file = (f.url.split('/').pop() || '(native)'); byFn.set(`${nm} ${file}:${f.lineNumber + 1}`, (byFn.get(`${nm} ${file}:${f.lineNumber + 1}`) || 0) + t); byFile.set(file, (byFile.get(file) || 0) + t); }
const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `  ${(v / N).toFixed(3)} ms/frame  ${k}`).join('\n');
console.log(`frames ${N}, CPU per frame (the frame call) ${cpu.toFixed(2)} ms, profiled JS ${(tot / N).toFixed(2)} ms/frame`);
console.log('by file:\n' + top(byFile)); console.log('by function:\n' + top(byFn));
ws.close();
