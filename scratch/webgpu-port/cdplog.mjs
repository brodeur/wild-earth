// node cdplog.mjs URL SECONDS: navigate the harness Chrome's first tab and print the page's console messages and
// exceptions for SECONDS (the WebGPU port's shader errors arrive there, not as exceptions)
const PORT = +(process.env.CDP_PORT || 9384);
const [url, secs = 30] = process.argv.slice(2);
const T = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page')[0];
const ws = new WebSocket(T.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++id, method, params }));
const seen = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  let t = null;
  if (m.method === 'Runtime.consoleAPICalled') t = `[${m.params.type}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' ');
  else if (m.method === 'Runtime.exceptionThrown') t = '[exception] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === 'Log.entryAdded') t = `[log ${m.params.entry.level}] ${m.params.entry.text}`;
  if (t) { t = t.slice(0, +(process.env.MAXLEN || 3000)); seen.set(t, (seen.get(t) || 0) + 1); if (seen.get(t) === 1) console.log(t); }
});
send('Network.enable'); send('Network.setCacheDisabled', { cacheDisabled: true }); send('Runtime.enable'); send('Log.enable'); send('Page.enable'); send('Page.navigate', { url });
await new Promise(r => setTimeout(r, secs * 1000));
ws.close(); process.exit(0);
