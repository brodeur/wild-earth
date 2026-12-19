import { Fn, vec3, vec4, clamp, sRGBTransferOETF, toneMappingExposure } from 'three/tsl';

// The WebGL client's output transform, in a node material (the 'material' output mode, docs/webgpu-port.md): three's
// GLSL ACESFilmicToneMapping (tonemapping_pars_fragment) at renderer.toneMappingExposure, then the sRGB encode.
// Not TSL's acesFilmicToneMapping: in r186.1 its RRTAndODTFit computes b = v * ((v + 0.4329510) * 0.983729) + 0.238081
// where the GLSL has v * (0.983729 * v + 0.4329510) + 0.238081, so it comes out a little brighter (one 8-bit level on
// a quarter to a half of the values; scratch/webgpu-port/tonemap.js). The sRGB encodes agree to the bit.
const rrtOdt = v => v.mul(v.add(0.0245786)).sub(0.000090537).div(v.mul(v.mul(0.983729).add(0.4329510)).add(0.238081));
// the GLSL's mat3s are given by columns; here each row is a dot product
const mulRows = (r0, r1, r2, c) => vec3(c.dot(vec3(...r0)), c.dot(vec3(...r1)), c.dot(vec3(...r2)));
export const acesGLSL = Fn(([color, exposure]) => {
  const c = color.mul(exposure).div(0.6).toVar();
  c.assign(mulRows([0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777], c));
  c.assign(rrtOdt(c));
  c.assign(mulRows([1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602], c));
  return clamp(c, 0.0, 1.0);
}, { color: 'vec3', exposure: 'float', return: 'vec3' });
// a linear colour (vec4) to what the WebGL client writes to its canvas
export const clientOutput = col => vec4(sRGBTransferOETF(acesGLSL(col.rgb, toneMappingExposure)), col.a);
