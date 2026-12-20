// ?flipy=1 (a prototype, docs/webgpu-port.md, "The eye-level ground on WebGPU, traced"): the main pass rasterised upside
// down, as ANGLE on Metal rasterises every WebGL draw (GL's bottom-up rows in Metal's top-down framebuffer), so the
// interpolated varyings at a pixel round as the game's do. For each render to the canvas the camera's projection has its
// y row negated and every canvas pipeline's front face is reversed (the winding mirrors with the picture); the canvas is
// shown with CSS scaleY(-1) (the compositor's own transform) and toDataURL returns the picture the right way up.
// Render targets (the shadow cascades, the bakes) are drawn as before. Not reconciled: shader terms that read the
// screen's y (screenCoordinate, screenUV, dFdy's sign) now see GL's convention, which the port's modules had converted.
export function flipMainPass(renderer) {
  const PU = renderer.backend.pipelineUtils;
  if (!PU) return false;   // the WebGL2 fallback: ANGLE already draws so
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
