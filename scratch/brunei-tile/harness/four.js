// four stills of the reared snake: side, front, back three-quarter, the player's camera
(async () => { const H = __h, we = __we, G = we.ground, f = we.flight, o = window.__opt || {};
  const press = code => dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }));
  if (!G.sn.hoodOn) { press('KeyQ'); await H.wait(2500); }
  const sn = G.sn, L = sn.L, N = sn.nodes, R = sn.rear;
  const hx = N[0] + R.x, hz = N[2] + R.z, hy = N[1] + R.y;   // the raised head (snake.js draw)
  const fx = -Math.sin(f.yaw + R.face), fz = -Math.cos(f.yaw + R.face), rx = -fz, rz = fx, ty = hy - (o.drop ?? 0.04) * L, d = o.d || 0.3;
  const V = [H.at(hx + rx * d * L, hy - 0.02 * L, hz + rz * d * L, hx, ty, hz), H.at(hx + fx * d * L, hy - 0.03 * L, hz + fz * d * L, hx, ty, hz),
    H.at(hx - fx * d * L * 0.8 + rx * d * L * 0.5, hy + 0.03 * L, hz - fz * d * L * 0.8 + rz * d * L * 0.5, hx, ty, hz), null];
  const src = we.renderer.domElement, w = 640, h = Math.round(w * src.height / src.width), cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const g = cv.getContext('2d');
  for (let i = 0; i < 4; i++) { await H.raf(); H.one(V[i]); g.drawImage(src, (i % 2) * w, Math.floor(i / 2) * h, w, h); }
  window.__shot = cv.toDataURL('image/jpeg', 0.9); return JSON.stringify({ st: H.state(), head: [hx, hy, hz].map(v => +v.toFixed(2)), rise: R.y }); })()
