"""Writes scratch/lamar-models/boot.html: client/index.html with a base href and a frame pump in place of
requestAnimationFrame, for a browser pane that is hidden (no frames). In the page: `await __frames(seconds)` runs the
world's loop for that long (MessageChannel yields); nothing runs between calls. Not committed (it is index.html's copy)."""
from pathlib import Path
root = Path(__file__).resolve().parents[2]
html = (root / 'client' / 'index.html').read_text()
shim = '''<base href="/client/"><script>
(() => {
  let q = [], id = 1;
  window.requestAnimationFrame = cb => { q.push([id, cb]); return id++; };
  window.cancelAnimationFrame = k => { q = q.filter(([i]) => i !== k); };
  const ch = new MessageChannel(); let wake = null; ch.port1.onmessage = () => { const w = wake; wake = null; if (w) w(); };
  const yieldNow = () => new Promise(r => { wake = r; ch.port2.postMessage(0); });
  window.__yield = yieldNow;
  window.__frames = async (seconds = 1, minDt = 14) => {
    const t0 = performance.now(); let n = 0, last = 0;
    while (performance.now() - t0 < seconds * 1000) {
      const now = performance.now();
      if (now - last >= minDt) { last = now; const cbs = q; q = []; for (const [, cb] of cbs) { try { cb(now); } catch (e) { console.error(e); window.__frameErr = String(e && e.stack || e); } } n++; }
      await yieldNow();
    }
    return n;
  };
})();
</script>'''
assert '<head>' in html
(root / 'scratch' / 'lamar-models' / 'boot.html').write_text(html.replace('<head>', '<head>' + shim, 1))
print('boot.html written')
