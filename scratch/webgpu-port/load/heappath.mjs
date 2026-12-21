// node --max-old-space-size=8192 heappath.mjs <snap.heapsnapshot> [--tag <substr>] [--id <nodeId>]... [--hist N] [--cut <fromId>:<edgeName>]... [--cutnode <id>]... [--paths N] [--scripts scripts.json]
// The shortest retaining path, GC root to an object tagged before Exit (leak.mjs sets `__leakTag_<what>_<rand>` = {} on
// the world's scene, terrain, veg and animals): reads a V8 heap snapshot (DevTools' format: snapshot.meta, then the flat
// nodes, edges, ..., strings arrays) without JSON.parse of the whole file, builds the reverse edges, and walks retainers
// breadth-first from the tagged object to the synthetic root, weak edges skipped. Prints each step's edge (type and
// name: a closure's context variable, a property, a Map's table) and node (type, constructor or function name, id, and
// for a closure its script and line when --scripts gives leak.mjs's script map).
// --cut skips one edge (its holder's node id and edge name), --cutnode a node, so the next retainer behind a known one
// shows on the same snapshot; --paths N repeats, each time cutting the path's edge nearest the root that leaves a
// non-synthetic node (a first, rough guess at "the page-level handle"), to list several retainers at once.
import { readFileSync } from 'node:fs';
const argv = process.argv.slice(2);
const file = argv[0];
const opt = { tags: [], cuts: [], cutnodes: [], paths: 1, scripts: null };
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--tag') opt.tags.push(argv[++i]);
  else if (a === '--cut') opt.cuts.push(argv[++i]);
  else if (a === '--cutnode') opt.cutnodes.push(+argv[++i]);
  else if (a === '--paths') opt.paths = +argv[++i];
  else if (a === '--id') (opt.ids ||= []).push(+argv[++i]);
  else if (a === '--hist') opt.hist = +argv[++i];
  else if (a === '--scripts') opt.scripts = JSON.parse(readFileSync(argv[++i], 'utf8'));
}
const t0 = Date.now();
const buf = readFileSync(file);
const find = (s, from = 0) => buf.indexOf(Buffer.from(s), from);
const iNodes = find('"nodes":[');
const head = JSON.parse(buf.toString('utf8', 0, iNodes).replace(/,\s*$/, '') + '}');
const meta = head.snapshot.meta;
const NF = meta.node_fields.length, EF = meta.edge_fields.length;
const nTypes = meta.node_types[0], eTypes = meta.edge_types[0];
const nodeCount = head.snapshot.node_count, edgeCount = head.snapshot.edge_count;
// a flat number array from offset p (just after '['): into a typed array of n entries
function nums(p, n) {
  const out = new Float64Array(n); let k = 0, v = 0, inNum = false, neg = false;
  for (; k < n; p++) {
    const c = buf[p];
    if (c >= 48 && c <= 57) { v = v * 10 + (c - 48); inNum = true; }
    else if (c === 45) neg = true;
    else { if (inNum) { out[k++] = neg ? -v : v; v = 0; inNum = false; neg = false; } if (c === 93) break; }
  }
  return { out, end: p };
}
const N = nums(iNodes + 9, nodeCount * NF);
const iEdges = find('"edges":[', N.end);
const E = nums(iEdges + 9, edgeCount * EF);
const nodes = N.out, edges = E.out;
// locations: [object_index, script_id, line, column] (closures)
const loc = new Map();
const iLoc = find('"locations":[', E.end);
const iStr = find('"strings":[', E.end);
if (iLoc > 0 && iLoc < iStr) {
  const n = (() => { let c = 0, p = iLoc + 13; for (; buf[p] !== 93; p++) if (buf[p] === 44) c++; return buf[iLoc + 13] === 93 ? 0 : c + 1; })();
  const L = nums(iLoc + 13, n).out;
  const LFs = meta.location_fields || ['object_index', 'script_id', 'line', 'column'], LF = LFs.length;
  const lo = LFs.indexOf('object_index'), ls = LFs.indexOf('script_id'), ll = LFs.indexOf('line'), lc = LFs.indexOf('column');
  for (let i = 0; i < L.length; i += LF) loc.set(L[i + lo], [L[i + ls], L[i + ll], L[i + lc]]);
}
// strings: offsets only, decoded when asked for
const sStart = [], sEnd = [];
{
  let p = iStr + 11;
  for (;;) {
    while (buf[p] !== 34 && buf[p] !== 93) p++;
    if (buf[p] === 93) break;
    const s = p; p++;
    while (buf[p] !== 34) { if (buf[p] === 92) p++; p++; }
    sStart.push(s); sEnd.push(p); p++;
  }
}
const strCache = new Map();
const str = i => { let v = strCache.get(i); if (v === undefined) { v = JSON.parse(buf.toString('utf8', sStart[i], sEnd[i] + 1)); strCache.set(i, v); } return v; };
const strAt = off => { let lo = 0, hi = sStart.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (sStart[m] <= off) lo = m; else hi = m - 1; } return lo; };
console.error(`read ${nodeCount} nodes, ${edgeCount} edges, ${sStart.length} strings in ${Date.now() - t0} ms`);

const fType = meta.node_fields.indexOf('type'), fName = meta.node_fields.indexOf('name'), fId = meta.node_fields.indexOf('id'), fEC = meta.node_fields.indexOf('edge_count'), fSize = meta.node_fields.indexOf('self_size');
const eT = meta.edge_fields.indexOf('type'), eN = meta.edge_fields.indexOf('name_or_index'), eTo = meta.edge_fields.indexOf('to_node');
const firstEdge = new Uint32Array(nodeCount + 1);
for (let i = 0, e = 0; i < nodeCount; i++) { firstEdge[i] = e; e += nodes[i * NF + fEC]; firstEdge[i + 1] = e; }
const owner = new Uint32Array(edgeCount);
for (let i = 0; i < nodeCount; i++) for (let e = firstEdge[i]; e < firstEdge[i + 1]; e++) owner[e] = i;
const retCount = new Uint32Array(nodeCount + 1);
for (let e = 0; e < edgeCount; e++) retCount[edges[e * EF + eTo] / NF + 1]++;
for (let i = 0; i < nodeCount; i++) retCount[i + 1] += retCount[i];
const retEdges = new Uint32Array(edgeCount);
{ const fill = retCount.slice(); for (let e = 0; e < edgeCount; e++) { const t = edges[e * EF + eTo] / NF; retEdges[fill[t]++] = e; } }
const WEAK = eTypes.indexOf('weak'), INTERNAL = eTypes.indexOf('internal');
// an ephemeron's value (a WeakMap's or WeakSet's entry: "N / part of key (K) -> value (V) pair in WeakMap") is kept only
// while its key is (and its table): walked only when both are reachable (below)
const ephem = e => edges[e * EF + eT] === INTERNAL && str(edges[e * EF + eN]).includes('part of key');
// an ephemeron edge's key and table node indexes (V8 names both in the edge: "... part of key (K @id) -> value (V @id)
// pair in WeakMap (table @id)", given from the key and from the table)
const ephKT = new Map();
const ephOf = e => { const si = edges[e * EF + eN]; let v = ephKT.get(si); if (v === undefined) { const m = /@(\d+)\) -> value .* @(\d+)\) pair in .*\(table @(\d+)\)$/.exec(str(si)); v = m ? [idToIdx.get(+m[1]), idToIdx.get(+m[3])] : null; ephKT.set(si, v); } return v; };
const nodeName = i => str(nodes[i * NF + fName]);
const nodeType = i => nTypes[nodes[i * NF + fType]];
const nodeId = i => nodes[i * NF + fId];
const edgeName = e => { const t = eTypes[edges[e * EF + eT]], v = edges[e * EF + eN]; return (t === 'element' || t === 'hidden') ? String(v) : str(v); };
const edgeType = e => eTypes[edges[e * EF + eT]];
const idToIdx = new Map(); for (let i = 0; i < nodeCount; i++) idToIdx.set(nodeId(i), i);
// what is reachable from the root as V8 sees it: weak edges never, an ephemeron's value only once its key and its table
// both are (a fixpoint), cut edges and nodes skipped; each node marked keeps the edge that first reached it, so the path
// printed is one V8's own marking could have taken (a breadth-first path back from the object can loop through an
// ephemeron whose table only the path itself holds)
const marked = new Uint8Array(nodeCount), mparent = new Int32Array(nodeCount);
let cutEdge = new Set(), cutNode = new Set();
function mark() {
  marked.fill(0); mparent.fill(-1); marked[0] = 1; let pend = [];
  const visit = q0 => { let qq = q0; while (qq.length) { const nq = []; for (const n of qq) for (let e = firstEdge[n]; e < firstEdge[n + 1]; e++) {
    const ty = edges[e * EF + eT]; if (ty === WEAK || cutEdge.has(e)) continue;
    const t = edges[e * EF + eTo] / NF; if (marked[t] || cutNode.has(t)) continue;
    if (ty === INTERNAL && ephem(e)) { pend.push(e); continue; }
    marked[t] = 1; mparent[t] = e; nq.push(t); } qq = nq; } };
  visit([0]);
  for (let changed = true; changed;) {
    changed = false; const p0 = pend; pend = []; const nq = [];
    for (const e of p0) { const t = edges[e * EF + eTo] / NF; if (marked[t]) continue; const kt = ephOf(e); if (kt && kt[0] !== undefined && kt[1] !== undefined && marked[kt[0]] && marked[kt[1]]) { marked[t] = 1; mparent[t] = e; nq.push(t); changed = true; } else pend.push(e); }
    visit(nq);
  }
}

// the tagged objects: the holders of a property edge named __leakTag_*
const tagIdx = [];
for (let off = find('"__leakTag_', iStr); off > 0; off = find('"__leakTag_', off + 1)) tagIdx.push(strAt(off));
const PROP = eTypes.indexOf('property');
const targets = [];
for (const si of tagIdx) {
  const name = str(si);
  if (opt.tags.length && !opt.tags.some(t => name.includes(t))) continue;
  for (let e = 0; e < edgeCount; e++) if (edges[e * EF + eT] === PROP && edges[e * EF + eN] === si) targets.push([name, owner[e]]);
}
for (const id of opt.ids || []) targets.push(['node @' + id, idToIdx.get(id)]);
// --hist N: the N largest kinds of what is reachable, by type and name (constructor), count and self size
if (opt.hist) {
  mark(); const by = new Map();
  for (let i = 0; i < nodeCount; i++) { if (!marked[i]) continue; const k = nodeType(i) + ' ' + (nodeType(i) === 'object' || nodeType(i) === 'native' || nodeType(i) === 'closure' ? nodeName(i).slice(0, 50) : ''); const e = by.get(k) || [0, 0]; e[0]++; e[1] += nodes[i * NF + fSize]; by.set(k, e); }
  for (const [k, [n, b]] of [...by].sort((x, y) => y[1][1] - x[1][1]).slice(0, opt.hist)) console.log(`${(b / 1e6).toFixed(1).padStart(8)} MB ${String(n).padStart(9)}  ${k}`);
}
if (!targets.length) { console.log('no tagged object found (all freed?)', tagIdx.map(str)); process.exit(0); }

cutNode = new Set(opt.cutnodes.map(id => idToIdx.get(id)));
const applyCuts = () => { for (const c of opt.cuts) { const k = c.indexOf(':'); const id = +c.slice(0, k), nm = c.slice(k + 1); const i = idToIdx.get(id); if (i === undefined) continue; for (let e = firstEdge[i]; e < firstEdge[i + 1]; e++) if (edgeName(e) === nm) cutEdge.add(e); } };
applyCuts();
const scriptOf = i => { const l = loc.get(i * NF); if (!l) return ''; const url = opt.scripts?.[l[0]] || ('script ' + l[0]); return ` @${url.replace(/^.*\/client\//, '')}:${l[1] + 1}`; };
const desc = i => `${nodeType(i)} ${JSON.stringify(nodeName(i).slice(0, 80))} @${nodeId(i)}${nodeType(i) === 'closure' ? scriptOf(i) : ''}`;

function pathTo(target) {
  mark();
  if (!marked[target]) return null;
  const path = [[target, -1]];
  for (let n = target; n !== 0;) { const e = mparent[n]; const f = owner[e]; path.unshift([f, e]); n = f; }
  return path;
}
for (const [name, ti] of targets) {
  console.log(`\n== ${name} on ${desc(ti)}`);
  for (let k = 0; k < opt.paths; k++) {
    const p = pathTo(ti);
    if (!p) { console.log(k ? '  no path left from the root past the cuts' : '  NOT reachable from the root: garbage awaiting collection'); break; }
    console.log(`  path ${k + 1} (${p.length - 1} edges):`);
    if (process.env.BRIEF) console.log('    ' + p.filter(([n]) => nodeType(n) !== 'synthetic').map(([n, e]) => `${nodeName(n).slice(0, 40)}${nodeType(n) === 'closure' ? '()' + scriptOf(n) : ''} @${nodeId(n)}${e >= 0 ? ` .${edgeName(e)} ` : ''}`).join('> '));
    else for (const [n, e] of p) console.log(`    ${desc(n)}${e >= 0 ? `\n      --[${edgeType(e)} ${JSON.stringify(edgeName(e))}]-->` : ''}`);
    // cut for the next path: the first edge leaving a non-synthetic node past the root's own (GC roots / Window)
    let cut = -1;
    for (let j = 0; j < p.length - 1; j++) { const [n, e] = p[j]; const ty = nodeType(n); if (ty !== 'synthetic' && !/^system \/ NativeContext/.test(nodeName(n))) { cut = e; break; } }
    if (cut < 0) cut = p[p.length - 2][1];
    cutEdge.add(cut);
    console.log(`  (cut for the next: ${nodeId(owner[cut])}:${edgeName(cut)})`);
  }
}
