// The game's entry page on WebGPU (client/webgpu-game.html; docs/webgpu-port.md, "The entry page"): its import map puts
// this module in place of impostors.js, so main.js's `new Impostors(...)` is this subclass. With the entry's
// window.__weGpu set, the far atlas is baked by the client's own bake in a WebGL context of its own (build(null), as the
// test page bakes it: its programs are GLSL), and the far casters' material is gpu/impostors.js's (farCasterMaterial,
// handed in by the entry). Every other export is impostors.js's own.
import { Impostors as Base } from '../impostors.js?orig';
export * from '../impostors.js?orig';

export class Impostors extends Base {
  *build(renderer = null) { return yield* super.build(window.__weGpu ? null : renderer); }
  casterMaterial(crowns) { const G = window.__weGpu; return G ? G.farCasterMaterial(this, crowns) : super.casterMaterial(crowns); }
}
