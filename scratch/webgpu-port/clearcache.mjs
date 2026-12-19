// node clearcache.mjs: empty the harness Chrome's HTTP cache (module scripts are otherwise kept across loads)
const PORT = +(process.env.CDP_PORT || 9384);
const T = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page')[0];
const ws = new WebSocket(T.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
await new Promise(r => { ws.addEventListener('message', r); ws.send(JSON.stringify({ id: 1, method: 'Network.clearBrowserCache' })); });
ws.close(); console.log('cache cleared');
