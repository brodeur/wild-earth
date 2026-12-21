import { Discard, float, vec2, clamp, dot, length, max, mix, smoothstep, fract, screenCoordinate, screenSize } from 'three/tsl';
import { su } from './shared.js';

// The squirrel's cut on the WebGPU page (docs/webgpu-port.md, "The trees' last pieces"): squirrelControl.js leafCut's
// 'sq-cut' chain, the dissolve of the leaf and twig cards nearer the lens than the squirrel, written out as the GLSL has it,
// on the client's very LEAF_CUT `{ value }` objects (the squirrel's cutLeaves sets them), passed in as U (gpu/squirrelCut.js:
// this file imports nothing of the client, so gpu/vegetation.js does not load squirrelControl.js).
// cutDiscard(vView, U): the term, vView the material's vViewPosition (-mvPosition), U LEAF_CUT. Its dither is gl_FragCoord's (rows from
// the bottom: screenCoordinate counts from the top on both backends, as gpu/vegetation.js ditherN).
export function cutDiscard(vView, U) {
  const A = su(U.a), B = su(U.b), R = su(U.r), Ln = su(U.lens);
  const cp = vView.negate().toVar(), cz = max(1e-3, cp.z.negate()).toVar();
  const cs = cp.xy.div(cz), ca = A.xy.div(max(1e-3, A.z.negate())).toVar(), cb = B.xy.div(max(1e-3, B.z.negate())), ab = cb.sub(ca).toVar();
  const ct = clamp(dot(cs.sub(ca), ab).div(max(dot(ab, ab), 1e-6)), 0.0, 1.0).toVar();
  const cd = length(cs.sub(ca).sub(ab.mul(ct))), cr = mix(R.x, R.y, ct).toVar(), depth = mix(A.z.negate(), B.z.negate(), ct).toVar();
  const ck = float(1.0).sub(smoothstep(cr, cr.add(R.z), cd)).mul(float(1.0).sub(smoothstep(depth.sub(0.25), depth.sub(0.05), cz))).toVar();
  ck.assign(max(ck, float(1.0).sub(smoothstep(Ln.x.sub(Ln.y), Ln.x, length(cp))).mul(float(1.0).sub(smoothstep(A.z.negate().sub(0.25), A.z.negate().sub(0.05), cz)))));
  const fc = vec2(screenCoordinate.x, screenSize.y.sub(screenCoordinate.y)).add(vec2(23.0, 7.0));
  const cn = fract(float(52.9829189).mul(fract(dot(fc, vec2(0.06711056, 0.00583715)))));
  Discard(cn.lessThan(ck.mul(A.w)));
}
