// node cdpeval.mjs '<expression>'            : evaluate on Chrome's first page (CDP_PORT), print the value (JSON)
// node cdpeval.mjs --src <url part> <regex> [ctx] : print the lines of a script the page has already parsed (its source
//                                               from the debugger, no fetch) that match the regex, with ctx lines around
// node cdpeval.mjs --src <url part> --dump <file> : the whole of that script's source into a file
// node cdpeval.mjs --file <file.js>           : evaluate a file's contents
import { readFileSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9386);
const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(), scripts = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Debugger.scriptParsed') scripts.push(m.params);
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const a = process.argv.slice(2);
if (a[0] === '--src') {
  await send('Debugger.enable'); await new Promise(r => setTimeout(r, 500));
  const s = scripts.find(x => x.url.includes(a[1]));
  if (!s) { console.log('no script', a[1]); process.exit(1); }
  const src = (await send('Debugger.getScriptSource', { scriptId: s.scriptId })).result.scriptSource.split('\n');
  await send('Debugger.disable');
  if (a[2] === '--dump') { (await import('node:fs')).writeFileSync(a[3], src.join('\n')); console.log('wrote', a[3], src.length, 'lines'); process.exit(0); }
  const re = new RegExp(a[2]), ctx = +(a[3] || 0);
  for (let i = 0; i < src.length; i++) if (re.test(src[i])) { console.log(`--- ${i + 1}`); for (let j = Math.max(0, i - ctx); j <= Math.min(src.length - 1, i + ctx); j++) console.log(`${j + 1}: ${src[j].slice(0, 220)}`); }
} else {
  const expr = a[0] === '--file' ? readFileSync(a[1], 'utf8') : a[0];
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
  console.log(r.result?.exceptionDetails ? 'EXC ' + (r.result.exceptionDetails.exception?.description || '') : JSON.stringify(r.result?.result?.value, null, 1));
}
ws.close(); process.exit(0);
