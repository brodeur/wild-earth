// The render scale (docs/decisions.md, 2026-12-18, the render quick wins): the world drawn at a fraction of the
// canvas's pixels each way, by lowering the canvas's own pixel ratio; the page's compositor stretches it to the window
// (a bilinear stretch: softer, never sharpened).
//
// Why the pixel ratio and not a scaled target with an upscale pass: on ANGLE/Metal (Chrome on a Mac) only the canvas's
// own multisampling is cheap, because its samples are resolved as each tile is written and never stored; a
// multisampled target, or a copy of the canvas taken mid-frame, stores all four samples and resolves them in a pass of
// its own, which cost 3.5-7 ms more than the pixels it saved (the commit before this one has that form, with FSR1's
// EASU and RCAS, for the WebGPU port, where the samples can be declared discarded). Lowering the pixel ratio keeps the
// canvas's MSAA, the spirit's copy pass, the underground x-ray pass, tone mapping and the sRGB encode exactly as they
// were: everything still draws to the canvas, only the canvas is smaller.
//
// The adaptive mode lowers the scale only while the frame's GPU time is over the budget, and raises it again only once
// the time predicted at the next step up is well under it, with a pause after every change (each change reallocates
// the canvas), so it does not pump.

export const SCALE_STEPS = [1, 0.9, 0.85, 0.8, 0.75, 0.67, 0.6];
// the scale the world draws at now, for what sizes itself in the canvas's pixels by the device's ratio (sight.js's dots)
export const view = { scale: 1 };

export class RenderScale {
  // scale: the fraction of the base pixel ratio's pixels each way (the setting; the ceiling when adaptive); budget: GPU
  // ms a frame the adaptive mode keeps under; min: the lowest it goes
  constructor(renderer, { scale = 1, adaptive = false, budget = 14, min = 0.67 } = {}) {
    this.renderer = renderer;
    this.base = renderer.getPixelRatio();   // main.js's min(devicePixelRatio, 1.5)
    this.target = Math.min(1, Math.max(0.5, scale)); this.scale = this.target;
    this.adaptive = adaptive; this.budget = budget; this.min = min;
    this.gpu = []; this.heldUntil = 0; this.changes = 0; this.world = false;
  }
  setScale(s) { this.target = Math.min(1, Math.max(0.5, s)); if (!this.adaptive || this.scale > this.target) this.scale = this.target; this.gpu.length = 0; if (this.world) this.apply(true); }
  setAdaptive(on) { this.adaptive = on; if (!on) this.scale = this.target; this.gpu.length = 0; if (this.world) this.apply(true); }
  // main.js, before each frame's draw: the world's scale while the world draws, the base ratio while the title screen
  // has the canvas (it sizes itself by the ratio). A change of scale applies at once (setScale, adapt), so what reads the
  // canvas's size in the frame's updates (weather.js, scent.js, spirit.js) reads it before the draw
  apply(world) {
    this.world = world;
    const pr = world ? this.base * this.scale : this.base, r = this.renderer;
    view.scale = world ? this.scale : 1;
    if (Math.abs(r.getPixelRatio() - pr) > 1e-6) r.setPixelRatio(pr);   // setSize inside, at the same CSS size
  }
  // main.js, once a frame after the draw: the adaptive step. gpuMs: the latest frame's GPU time (null: not known)
  adapt(now, gpuMs) {
    if (!this.adaptive || !this.world || gpuMs == null || !Number.isFinite(gpuMs)) return;
    const g = this.gpu; g.push(gpuMs); if (g.length > 40) g.shift();
    if (g.length < 20 || now < this.heldUntil) return;
    const s = [...g].sort((a, b) => a - b), med = s[s.length >> 1];
    const steps = SCALE_STEPS.filter(x => x <= this.target + 1e-6 && x >= this.min - 1e-6);
    const i = steps.findIndex(x => Math.abs(x - this.scale) < 1e-3);
    // the time at another scale, by the measure at eye level (docs/decisions.md): about half of it fixed, the rest
    // with the pixels
    const at = s1 => med * (0.5 + 0.5 * (s1 / this.scale) ** 2);
    let next = this.scale;
    if (med > this.budget && i < steps.length - 1) {
      let j = Math.max(i, 0) + 1; while (j < steps.length - 1 && at(steps[j]) > this.budget) j++;   // far over: down more than one step
      next = steps[j];
    } else if (i > 0 && at(steps[i - 1]) < this.budget * 0.8) next = steps[i - 1];
    if (next !== this.scale) { this.scale = next; g.length = 0; this.heldUntil = now + 2000; this.changes++; this.apply(true); }   // now, so the next frame's updates read the new size (weather.js's streaks)
  }
  dispose() { if (this.renderer.getPixelRatio() !== this.base) this.renderer.setPixelRatio(this.base); }
}
