// into the nearest animal of window.__opt.code (summoned if there is none within 300 m); returns its state
(async () => { const H = __h, we = __we, A = we.animals, f = we.flight, o = window.__opt || {}, code = o.code || 'ophiophagus_hannah';
  we.spirit.coolT = 1e9;
  const near = () => H.of(code).filter(a => A.playable(a) && (a.vis ?? 1) > 0.5 && a.id !== o.not).sort((p, q) => Math.hypot(p.x - f.pos.x, p.z - f.pos.z) - Math.hypot(q.x - f.pos.x, q.z - f.pos.z))[0];
  let a = near();
  if (!a || Math.hypot(a.x - f.pos.x, a.z - f.pos.z) > 300 || o.summon) { A.summon(code, 6, o.at || null); await H.wait(2500); a = near(); }
  if (!a) return JSON.stringify({ err: 'no ' + code, n: H.of(code).length });
  f.reset(a.x + 1.5, a.z + 1.5, 2); f.speed = 0; f.hover = true; await H.wait(2500);
  const ok = we.spirit.enter(a.id); await H.wait(3500); we.spirit.coolT = 0;
  return JSON.stringify({ ok, id: a.id, st: H.state(), errs: H.shaderErrors() }); })()
