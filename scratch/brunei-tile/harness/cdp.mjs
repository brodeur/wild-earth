// tiny CDP client: node cdp.mjs [--tab N] nav URL | eval EXPR | evalf FILE | shot OUT [quality] | tabs | newtab URL | close N
import { readFileSync, writeFileSync } from 'node:fs';
const PORT = +(process.env.CDP_PORT || 9341);
let args = process.argv.slice(2), tab = 0;
if (args[0] === '--tab') { tab = +args[1]; args = args.slice(2); }
const [cmd, ...rest] = args;
const list = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
if (cmd === 'tabs') { console.log(JSON.stringify((await list()).map((t, i) => [i, t.id, t.url.slice(0, 120)]))); process.exit(0); }
if (cmd === 'newtab') { const r = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(rest[0] || 'about:blank')}`, { method: 'PUT' }); console.log(await r.text()); process.exit(0); }
const pages = await list();
if (cmd === 'close') { const t = pages[+rest[0]]; await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`); console.log('closed', t.url); process.exit(0); }
const T = process.env.TAB_URL ? pages.find(p => p.url.includes(process.env.TAB_URL)) : pages[tab]; if (!T) { console.error('no tab', tab); process.exit(1); }
const ws = new WebSocket(T.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
  if (r.result?.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails)).slice(0, 2000);
  const v = r.result?.result; return v?.value !== undefined ? v.value : v?.description ?? v;
};
if (cmd === 'nav') { await send('Page.enable'); await send('Page.navigate', { url: rest[0] }); console.log('ok'); }
else if (cmd === 'eval') { const v = await ev(rest.join(' ')); console.log(typeof v === 'string' ? v : JSON.stringify(v)); }
else if (cmd === 'evalf') { const v = await ev(readFileSync(rest[0], 'utf8')); console.log(typeof v === 'string' ? v : JSON.stringify(v)); }
else if (cmd === 'evalo') { const v = await ev(rest.slice(1).join(' ')); writeFileSync(rest[0], typeof v === 'string' ? v : JSON.stringify(v)); console.log('wrote', rest[0]); }
else if (cmd === 'shot') { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: +(rest[1] || 80) }); writeFileSync(rest[0], Buffer.from(r.result.data, 'base64')); console.log('wrote', rest[0]); }
ws.close(); process.exit(0);
