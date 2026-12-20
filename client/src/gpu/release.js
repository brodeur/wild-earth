// Releasing static arrays after upload on WebGPURenderer (docs/webgpu-port.md, "The switch's plumbing, part b").
// gpuRelease.js asks three to call BufferAttribute.onUploadCallback once an attribute is on the GPU (releaseGeometry
// registers its drop there); r186.1's backends never call it (the WebGL2 backend's call is commented out, the WebGPU
// backend's createAttribute has none), so on WebGPURenderer every array stays on the JS heap. releaseUploaded does that
// call's job from outside: it walks the given roots, and for every attribute releaseGeometry registered (its
// onUploadCallback is not three's no-op) whose GPU buffer the backend holds, drops the array and clears the callback.
//
// Not gpuRelease's `array = null`: three's WebGPU backend reads attribute.array whenever it makes a pipeline for the
// geometry (createShaderVertexBuffers: array.BYTES_PER_ELEMENT; _getVertexFormat: array.constructor), and every draw reads
// the index's (setIndexBuffer: index.array instanceof Uint16Array). A null array breaks the next pipeline made on that
// geometry (a shadow proxy, a material swap); an empty array of the same type keeps both answers right (an index on
// WebGPU is already 32-bit: the backend widens 8- and 16-bit ones and puts the copy in attribute.array). `count` is a
// property set at construction, and the bounds were computed by releaseGeometry first.
import * as THREE from 'three';

const NOOP = THREE.BufferAttribute.prototype.onUploadCallback;

// the backend holds a GPU buffer for this attribute (it has been drawn at least once)
export function uploaded(renderer, a) {
  const B = renderer.backend, d = B.get(a.isInterleavedBufferAttribute ? a.data : a);
  return B.isWebGPUBackend ? !!d.buffer : !!d.bufferGPU;
}
// one sweep over roots (scenes or objects). drop: false counts and registers what would go, dropping nothing (the
// control). registry: a FinalizationRegistry each dropped (or, with drop false, each kept) array is registered with,
// its byte length the held value. Returns { n, bytes, waiting } (waiting: registered but not drawn yet)
export function releaseUploaded(renderer, roots, { drop = true, registry = null, seen = null } = {}) {
  const geos = new Set(); let n = 0, bytes = 0, waiting = 0;
  for (const r of roots) r?.traverse?.(o => { if (o.geometry && !geos.has(o.geometry)) geos.add(o.geometry); });
  for (const g of geos) for (const a of [...Object.values(g.attributes), g.index]) {
    if (!a || a.isInterleavedBufferAttribute || a.onUploadCallback === NOOP || !a.array?.length) continue;
    if (seen?.has(a)) continue;
    if (!uploaded(renderer, a)) { waiting++; continue; }
    const arr = a.array; n++; bytes += arr.byteLength; registry?.register(arr, arr.byteLength);
    if (drop) { a.array = new arr.constructor(0); a.onUploadCallback = NOOP; } else seen?.add(a);
  }
  return { n, bytes, waiting };
}
// gpuRelease.js's own drop (array = null) on one attribute, for the check that it breaks a later pipeline on WebGPU
export const dropNull = a => { a.array = null; a.onUploadCallback = NOOP; };
