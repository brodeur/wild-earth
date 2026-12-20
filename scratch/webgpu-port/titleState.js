// Evaluated in the WebGL client's start screen (client/?hub=stub&tile=<id>; docs/webgpu-port.md, "The start screen"): the
// screen held and drawn as the port page draws it, through client/src/gpu/titleState.js (imported by both sides).
// __t.load(): the module. __t.hold() / __t.run(): the screen's loop stopped and started. __t.dump(): the drawn state.
// __t.capture(parts): one held frame (parts hidden: TS.hide), a PNG data URL read in the same task as the draw.
// __t.wall(o): the held frame's wall time (state.js wall's protocol). __t.settled(): the map's drawn tiles all on their
// own pictures with nothing asked (the frame the page can make from the same tiles). __t.place(id): a place chosen as
// a row's click chooses it, without the world's build behind it (onSelect taken off for the harness).
(() => {
  const P = window.__t = {};
  const T = () => window.__weTitle, R = () => window.__weRenderer;
  P.load = async () => { P.S = await import(new URL('src/gpu/titleState.js', location.href).href); return 'ok'; };
  P.hold = () => P.S.hold(T());
  P.run = () => P.S.run(T());
  P.dump = async () => { const D = P.S.titleState(T(), R()); D.pics = await P.S.mapPictures(T()); return D; };
  P.capture = (parts = []) => {
    const r = R(), gl = r.getContext(), undo = P.S.hide(T(), parts);
    P.S.drawTitle(T(), r); r.state.buffers.color.setMask(true);
    const cc = gl.getParameter(gl.COLOR_CLEAR_VALUE); gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.colorMask(true, true, true, true); gl.clearColor(cc[0], cc[1], cc[2], cc[3]);
    const url = r.domElement.toDataURL('image/png'); undo(); return url;
  };
  P.wall = async ({ k = 16, rounds = 9, parts = [] } = {}) => {
    const r = R(), gl = r.getContext(), undo = P.S.hide(T(), parts), draw = () => P.S.drawTitle(T(), r);
    const idle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (;;) { const q = gl.clientWaitSync(f, 0, 0); if (q === gl.ALREADY_SIGNALED || q === gl.CONDITION_SATISFIED) break; await new Promise(s => setTimeout(s, 0)); } gl.deleteSync(f); };
    draw(); await idle(); const out = [];
    for (let i = 0; i < rounds; i++) { await idle(); const t0 = performance.now(); for (let j = 0; j < k; j++) draw(); await idle(); out.push((performance.now() - t0) / k); }
    undo(); out.sort((a, b) => a - b); return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) };
  };
  P.settled = () => { const M = T().map; return M.asked === 0 && (M.drawn || []).every(t => t.state === "ready" && t.mesh?.parent === M.root); };
  P.place = id => { const t = T(); t.onSelect = null; t.choose(id); return t.sel; };
  return 'title state ok';
})()
