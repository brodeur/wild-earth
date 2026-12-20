// The WebGPU port's start-screen page (client/webgpu-title.html; docs/webgpu-port.md, "The start screen"): the client's
// own TitleScreen (title.js and its MapGlobe, Relief and BodyRing, unchanged) built on a WebGPURenderer, with the stub
// hub (hubStub.js: nothing signs in, nothing is sent), and node materials swapped onto its objects as it makes them. The
// screen runs free as in the game; the harness (scratch/webgpu-port/title.sh) holds it and sets it to the game's state
// through window.__wgt. Nothing here is the game.
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { TitleScreen } from '../title.js';
import { syncShared } from './shared.js';
import { portTitle } from './title.js';
import { portMap } from './mapGlobe.js';
import { portRelief } from './relief.js';
import { portRing } from './bodyRing.js';
import * as TS from './titleState.js';

const P = new URLSearchParams(location.search);
const $s = document.getElementById('wgtStatus'), status = t => { $s.textContent = t; };

async function main() {
  // the game's renderer (main.js: antialias, the pixel ratio at most 1.5, the window's size); an opaque canvas on WebGPU,
  // and the convention's output: no tone mapping, linear output, each material its own transform (gpu/output.js)
  const renderer = new WebGPURenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', forceWebGL: P.get('gl') === '1', trackTimestamp: P.get('ts') === '1' });
  renderer.setPixelRatio(+(P.get('pr') || Math.min(devicePixelRatio, 1.5))); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  document.body.prepend(renderer.domElement);
  await renderer.init();
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  // title.js and mapGlobe.js read renderer.capabilities.getMaxAnisotropy(): WebGPURenderer has its own getMaxAnisotropy()
  renderer.capabilities = { getMaxAnisotropy: () => renderer.getMaxAnisotropy() };
  addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));
  status(`${backend}: loading the places…`);
  const index = await (await fetch('../tiles/index.json', { cache: 'no-cache' })).json();
  // every render the screen makes goes through here: the shared uniforms and textures, then each port's sync
  const syncs = [];
  const render0 = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => { syncShared(); for (const f of syncs) f(); return render0(scene, camera); };
  const T = new TitleScreen({ root: document.getElementById('opening'), renderer, index, tileId: P.get('tile'), hub: 'stub', onSelect: null, onBegin: () => {} });
  // the ports, before the screen's first frame (its constructor asked for it; it runs after this task)
  syncs.push(portTitle(T), portMap(T), portRelief(T));
  // the rings: ported when the screen makes them (its first choice); each body swapped before BodyRing.load compiles it
  let ring = null;
  const choose0 = T.choose.bind(T);
  T.choose = id => { choose0(id); if (T.ring && !ring) { ring = portRing(T.ring); syncs.push(ring.sync); } };
  const compile0 = renderer.compileAsync.bind(renderer);
  renderer.compileAsync = (...a) => { ring?.swapItems(); return compile0(...a); };
  const ringOpts = { ring: (T, id) => { T.choose(id); return T.ring; }, swap: () => ring?.swapItems(), keepHidden: true };

  const tick = () => new Promise(r => setTimeout(r, 0));
  const idle = async () => {
    const dev = renderer.backend.device, gl = renderer.backend.gl;
    if (dev) return dev.queue.onSubmittedWorkDone();
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (;;) { const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) break; await tick(); }
    gl.deleteSync(f);
  };
  window.__wgt = {
    T, renderer, backend, TS,
    hold: () => TS.hold(T), run: () => TS.run(T),
    // the game's dump into the page's screen (held first), then the page's check against it
    async applyState(D) {
      TS.hold(T);
      const pre = TS.uniformDiff(T, D);
      await TS.applyTitle(T, D, renderer, ringOpts);
      this.check = TS.titleCheck(T, D, pre);
      this.check.pictures = await TS.picturesCheck(T, D);
      // the rings' bodies the page has no node material for, against the rule both sides hide by ('unported')
      if (T.ring) {
        const all = [...T.ring.items.values()].filter(it => it.mesh), waiting = all.filter(it => it.mesh.userData.gpuWaiting);
        const rule = all.filter(it => !TS.portedOnRings(it)), same = waiting.length === rule.length && waiting.every(it => rule.includes(it));
        this.check.ringPort = { drawn: all.length - waiting.length, of: all.length, waiting: waiting.map(it => `${it.code} (${TS.kindOf(it)})`), rule: same ? 'same' : rule.map(it => it.code) };
      }
      return 'applied';
    },
    draw() { TS.drawTitle(T, renderer); },
    // one held frame (without `parts`: TS.hide), as a PNG data URL read in the same task as the draw. On the WebGL2
    // fallback the canvas always has alpha: set to 1 after the draw, the GL state put back (as gpu/main.js capture)
    capture(parts = []) {
      const undo = TS.hide(T, parts);
      TS.drawTitle(T, renderer);
      if (!renderer.backend.isWebGPUBackend) {
        const gl = renderer.backend.gl, rf = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), df = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
        const cm = gl.getParameter(gl.COLOR_WRITEMASK), cc = gl.getParameter(gl.COLOR_CLEAR_VALUE), sc = gl.isEnabled(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.colorMask(...cm); gl.clearColor(...cc); if (sc) gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rf); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, df);
      }
      const url = renderer.domElement.toDataURL('image/png');
      undo();
      return url;
    },
    // the wall time of the held frame (state.js wall's protocol): K draws submitted back to back, the queue idle before
    // and after, per frame; the median of the rounds
    async wall({ k = 16, rounds = 9, parts = [] } = {}) {
      const undo = TS.hide(T, parts), out = [];
      this.draw(); await idle();
      for (let r = 0; r < rounds; r++) { await idle(); const t0 = performance.now(); for (let i = 0; i < k; i++) this.draw(); await idle(); out.push((performance.now() - t0) / k); }
      undo(); out.sort((a, b) => a - b);
      return { ms: +out[out.length >> 1].toFixed(2), min: +out[0].toFixed(2), max: +out[out.length - 1].toFixed(2) };
    },
  };
  const tickStatus = () => { if (!T.closed) { status(`${backend}: ${T.phase}${T.landed ? ', landed' : ''}${T.sel ? `, ${T.sel}` : ''}`); setTimeout(tickStatus, 500); } };
  tickStatus();
  window.__wgtReady = true;
}
main().catch(e => { console.error(e); status('error: ' + e.message); window.__wgtError = String(e.stack || e); });
