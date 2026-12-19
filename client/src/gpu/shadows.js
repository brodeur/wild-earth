import { float } from 'three/tsl';

// atmosphere.js csmShadow (shadows.js's three cascades) in TSL: not ported yet (docs/webgpu-port.md, step 3). Until it
// is, every lookup is lit, which is what the GLSL returns while csmStrength is 0.
export function csmShadow(/* U, p, n, kN, kL, soft */) { return float(1.0); }
