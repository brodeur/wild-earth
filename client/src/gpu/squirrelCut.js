import { LEAF_CUT } from '../squirrelControl.js';
import { SPECIES } from '../trees.js';
import { canopyCards, twigsClose } from './vegetation.js';

// The squirrel's cut on the WebGPU page (docs/webgpu-port.md, "The trees' last pieces"): its term is gpu/cutTerm.js, on the
// client's very LEAF_CUT `{ value }` objects (squirrelControl.js, exported for this).
// The switch (no trace of the cut while it is off): the materials gpu/vegetation.js made (portVegetation's mats) stay as
// they are, with nothing of the cut in their node graphs; while LEAF_CUT.a.w > 0 (the squirrel in a tree) the near cards,
// the close cards and the close twigs are drawn by twins built with the term (once, on the first switch), and given back
// when it falls to 0. sync() before each render.
export function portCut(veg, port) {
  const on = new Map();   // mesh -> [off, on]
  let twinsMade = false, state = false;
  const make = () => {
    const L = veg.lodU, tw = port.mats && veg.twigMat ? twigsClose(veg.twigMat, L, { cut: LEAF_CUT }) : null;
    for (const [id, M] of Object.entries(port.mats)) {
      const near = canopyCards(veg.canopyMat[id].near, SPECIES[id], L, 'near', { cut: LEAF_CUT });
      const close = M.close ? canopyCards(veg.canopyMat[id].close, SPECIES[id], L, 'close', { cut: LEAF_CUT }) : null;
      for (const e of veg.meshes[id]) {
        on.set(e.near.canopy, [M.canopy, near]);
        if (close) on.set(e.close.canopy, [M.close, close]);
        if (close && e.close.twigs && tw) on.set(e.close.twigs, [e.close.twigs.material, tw]);
      }
    }
    twinsMade = true;
  };
  const sync = () => {
    const want = LEAF_CUT.a.value.w > 0; if (want === state) return;
    if (want && !twinsMade) make();
    for (const [mesh, [off, cut]] of on) mesh.material = want ? cut : off;
    state = want;
  };
  return { sync, get on() { return state; }, twins: on };
}
