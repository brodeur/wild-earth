// The entry of client/webgpu-game.html (docs/webgpu-port.md, "The entry page"): without WebGPU (no navigator.gpu, or no
// adapter) the page becomes index.html with the same query (the fallback policy, docs/decisions.md 2026-12-19); with it,
// window.__weGpu is set for main.js's seam (gpu/game.js) and the game's own main.js is loaded.
const adapter = navigator.gpu ? await navigator.gpu.requestAdapter().catch(() => null) : null;
if (!adapter) location.replace('index.html' + location.search);
else {
  const G = await import('./game.js');
  window.__weGpu = { renderer: G.renderer, port: G.port, shadowMaterials: G.shadowMaterials, madeShadows: G.madeShadows, farCasterMaterial: G.farCasterMaterial, capture: G.capture, shadowSynced: G.shadowSynced };
  await import('../main.js');
}
