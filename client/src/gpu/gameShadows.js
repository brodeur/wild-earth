// The game's entry page on WebGPU (client/webgpu-game.html; docs/webgpu-port.md, "The entry page"): its import map puts
// this module in place of shadows.js for every importer, so main.js's `new Shadows(...)` is this subclass. With the
// entry's window.__weGpu set it hands the client's own Shadows the node materials for its casters and contact-AO discs
// (shadows.js's nodeMaterials seam, as the test page passes them), and records every addCaster's options so the entry can
// make a caster's proxies again once the module that answers for it is ported (port, gpu/game.js). Nothing else changes:
// every other export is shadows.js's own (the one module instance, imported here under another URL).
import { Shadows as Base } from '../shadows.js?orig';
export * from '../shadows.js?orig';

export class Shadows extends Base {
  constructor(o) {
    const G = window.__weGpu;
    super(G ? { ...o, nodeMaterials: o.nodeMaterials || G.shadowMaterials() } : o);
    if (G) G.madeShadows(this);
  }
  addCaster(object3d, opts = {}) { (this.gpuOpts ||= new Map()).set(object3d, opts); return super.addCaster(object3d, opts); }
  // (after the proxies have followed their sources' instance arrays: the entry makes a caster material again where its
  // array was replaced, gpu/game.js shadowSynced; WebGPU binds the array a material was built with)
  sync() { const out = super.sync(); window.__weGpu?.shadowSynced?.(this); return out; }
  removeCaster(object3d) { this.gpuOpts?.delete(object3d); return super.removeCaster(object3d); }
}
