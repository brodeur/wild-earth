// ?flipy=1, the page's checking mode (docs/webgpu-port.md, "The eye-level ground on WebGPU, traced" and "The checking
// mode: the page drawn upside down"): the main pass rasterised upside down, as ANGLE on Metal rasterises every WebGL draw
// (GL's bottom-up rows in Metal's top-down framebuffer), so the interpolated varyings at a pixel round as the game's do.
// For each render to the canvas the camera's projection has its y row negated and every canvas pipeline's front face is
// reversed (the winding mirrors with the picture); the canvas is shown with CSS scaleY(-1) (the compositor's own
// transform) and toDataURL returns the picture the right way up. Render targets (the shadow cascades, the bakes) are
// drawn as before. The upright page stays the default (docs/decisions.md, 2026-12-20).
//
// The flip's sign comes from here alone: FLIPY, 1 upright and -1 flipped, set once by flipMainPass on the WebGPU backend
// before any material is built (the WebGL2 fallback never takes it). Modules do not multiply by it: each term that reads
// the screen's y goes through one of the helpers below, which build the very node the module built before when FLIPY is 1
// (so the upright page's WGSL is unchanged, hash for hash) and the term's mirror when it is -1, so a flipped canvas draw
// computes what the upright one does at the same displayed pixel. Every material built with FLIPY -1 is for the canvas;
// one that also draws into a render target would see the wrong sign there (none does on the page: the casters and bakes
// have their own materials).
import { dFdy as dFdy0, screenCoordinate, screenSize, vec2, vec4 } from 'three/tsl';

export let FLIPY = 1;
// dFdy(x) as the upright page's (TSL's dFdy along the framebuffer's rows, which the flip reverses)
export const dFdy = x => FLIPY < 0 ? dFdy0(x).negate() : dFdy0(x);
// gl_FragCoord.y, GL's rows from the bottom of the picture (screenCoordinate counts the framebuffer's rows from the top)
export const glFragY = () => FLIPY < 0 ? screenCoordinate.y : screenSize.y.sub(screenCoordinate.y);
// a corner's offset in clip space (a point's quad, -1..1 with y up the picture): the flipped projection's y is down
export const clipOffset = k => FLIPY < 0 ? vec2(k.x, k.y.negate()) : k;
// a clip position written without the camera's projection (a full-screen quad): mirrored with the projection
export const clipDirect = p => FLIPY < 0 ? p.mul(vec4(1.0, -1.0, 1.0, 1.0)) : p;

export function flipMainPass(renderer) {
  const PU = renderer.backend.pipelineUtils;
  if (!PU) return false;   // the WebGL2 fallback: ANGLE already draws so
  FLIPY = -1;
  let canvasPipe = false;
  const cr = PU.createRenderPipeline.bind(PU), gp = PU._getPrimitiveState.bind(PU);
  PU.createRenderPipeline = (ro, promises) => { canvasPipe = ro.context.textures === null; try { return cr(ro, promises); } finally { canvasPipe = false; } };
  PU._getPrimitiveState = (o, g, m) => { const d = gp(o, g, m); if (canvasPipe) d.frontFace = d.frontFace === 'ccw' ? 'cw' : 'ccw'; return d; };
  const r0 = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    if (renderer.getRenderTarget() !== null || !camera.projectionMatrix) return r0(scene, camera);
    const e = camera.projectionMatrix.elements, ei = camera.projectionMatrixInverse.elements;
    const flip = () => { for (const i of [1, 5, 9, 13]) e[i] = -e[i]; for (const i of [4, 5, 6, 7]) ei[i] = -ei[i]; };
    flip(); try { return r0(scene, camera); } finally { flip(); }
  };
  const el = renderer.domElement; el.style.transform = 'scaleY(-1)';
  el.toDataURL = (...a) => {
    const c = document.createElement('canvas'); c.width = el.width; c.height = el.height;
    const x = c.getContext('2d'); x.translate(0, c.height); x.scale(1, -1); x.drawImage(el, 0, 0);
    return c.toDataURL(...a);
  };
  return true;
}
