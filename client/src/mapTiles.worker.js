import { decodeTile } from './mvt.js';

// The home screen's map tiles, drawn off the main thread (mapGlobe.js asks; docs/decisions.md, "the home screen
// redesigned"). The data is OpenFreeMap's planet vector tiles (OpenMapTiles schema, map data © OpenStreetMap
// contributors; no key, no limits, commercial use allowed: the attribution is shown on the screen). Each tile asked for
// (z, x, y in Web Mercator, any zoom) is drawn from the vector tile at min(z, 14) that holds it, overzoomed past 14, on
// an OffscreenCanvas of SIZE px, and sent back as an ImageBitmap.
//
// The style is OSM's map in the home screen's night palette: land, landcover, parks and water first, then rivers,
// boundaries and roads. No names at any zoom (Aaron, 2026-11-27: "if its possible to render the globe tiles without any
// placenames at any scale, I think that would improve the experience"): not of towns, of waters or of peaks; their layers
// are not decoded. No buildings and no points of interest: the land and the ways across it.
//
// Messages in: {t: 'tile', key, z, x, y} and {t: 'drop', keys} (no longer wanted: dropped from the queue).
// Out: {t: 'tile', key, bitmap} or {t: 'tile', key, error}. Nothing a player typed or where they are goes anywhere but
// the tile requests themselves, which are what any web map asks.

const SIZE = 512, DATA_MAX = 14, PARALLEL = 6, CACHE_MAX = 160;
const TILEJSON = 'https://tiles.openfreemap.org/planet';
const LAYERS = new Set(['water', 'waterway', 'landcover', 'landuse', 'park', 'boundary', 'transportation', 'aeroway', 'globallandcover']);

const C = {
  land: '#1c2520', water: '#0e2a38', waterLine: '#1f4a5c', ice: '#8fa4ab', sand: '#2e2f26', rock: '#272b28',
  wood: '#18301f', grass: '#1f2f22', farmland: '#232a1f', wetland: '#16302e', park: '#1d3a2633', parkLine: '#2f5a3e',
  residential: '#21252299', boundary: '#8a9a90', state: '#5b6b62', road: ['#9a8a5c', '#857a59', '#6d6a55', '#565a51', '#454b45', '#3a413c'],
};

let template = null;
const tplP = fetch(TILEJSON).then(r => r.json()).then(j => { template = j.tiles[0]; }).catch(() => { template = null; });
const data = new Map();      // 'z/x/y' of a data tile -> Promise of its decoded layers (LRU by re-insertion)
const queue = [];            // the tiles asked for, oldest first
let running = 0;

onmessage = e => {
  const m = e.data;
  if (m.t === 'tile') { queue.push(m); pump(); }
  else if (m.t === 'drop') { const k = new Set(m.keys); for (let i = queue.length - 1; i >= 0; i--) if (k.has(queue[i].key)) queue.splice(i, 1); }
};

function pump() {
  while (running < PARALLEL && queue.length) {
    const m = queue.shift(); running++;
    draw(m).then(bitmap => postMessage({ t: 'tile', key: m.key, bitmap }, [bitmap]))
      .catch(err => postMessage({ t: 'tile', key: m.key, error: String(err?.message || err) }))
      .finally(() => { running--; pump(); });
  }
}

function dataTile(z, x, y) {
  const k = `${z}/${x}/${y}`;
  let p = data.get(k);
  if (p) { data.delete(k); data.set(k, p); return p; }
  p = tplP.then(async () => {
    if (!template) throw new Error('no map source');
    const r = await fetch(template.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    if (r.status === 204 || r.status === 404) return {};   // nothing there (open ocean at some zooms)
    if (!r.ok) throw new Error(`map tile ${r.status}`);
    return decodeTile(new Uint8Array(await r.arrayBuffer()), LAYERS);
  });
  p.catch(() => data.delete(k));
  data.set(k, p);
  while (data.size > CACHE_MAX) data.delete(data.keys().next().value);
  return p;
}

async function draw({ z, x, y }) {
  const dz = Math.max(0, z - DATA_MAX), k = 2 ** dz, sx = Math.floor(x / k), sy = Math.floor(y / k);
  const layers = await dataTile(z - dz, sx, sy);
  const cv = new OffscreenCanvas(SIZE, SIZE), g = cv.getContext('2d');
  const ox = x - sx * k, oy = y - sy * k;
  // tile units of the data tile -> this tile's pixels
  const tf = ext => { const s = SIZE * k / ext; return [s, -ox * SIZE, -oy * SIZE]; };
  const path = (f, close) => {
    const [s, tx, ty] = f.tf; g.beginPath();
    for (const r of f.geom) {
      g.moveTo(r[0] * s + tx, r[1] * s + ty);
      for (let i = 2; i < r.length; i += 2) g.lineTo(r[i] * s + tx, r[i + 1] * s + ty);
      if (close) g.closePath();
    }
  };
  const each = (name, fn) => { const l = layers[name]; if (!l) return; const t = tf(l.extent); for (const f of l.features) { f.tf = t; fn(f, f.props); } };
  const fill = (f, c) => { path(f, true); g.fillStyle = c; g.fill('evenodd'); };
  const line = (f, c, w, dash = null) => { path(f, false); g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); };
  g.lineJoin = 'round'; g.lineCap = 'round';
  // the ground
  g.fillStyle = C.land; g.fillRect(0, 0, SIZE, SIZE);
  const cover = { wood: C.wood, forest: C.wood, grass: C.grass, farmland: C.farmland, wetland: C.wetland, sand: C.sand, rock: C.rock, ice: C.ice, glacier: C.ice };
  each('globallandcover', (f, p) => { if (f.type === 3 && cover[p.class]) fill(f, cover[p.class]); });
  each('landcover', (f, p) => { if (f.type === 3 && cover[p.class]) fill(f, cover[p.class]); });
  each('landuse', (f, p) => { if (f.type === 3 && /^(residential|suburb|neighbourhood|commercial|industrial|retail)$/.test(p.class)) fill(f, C.residential); });
  each('park', f => { if (f.type === 3) { fill(f, C.park); if (z >= 8) line(f, C.parkLine, 1.2); } });
  each('water', (f, p) => { if (f.type === 3 && p.brunnel !== 'tunnel') fill(f, C.water); });
  // the lines over it
  const wz = Math.max(0, z - 8);
  each('waterway', (f, p) => {
    if (f.type !== 2 || p.brunnel === 'tunnel') return;
    const w = p.class === 'river' ? 1 + wz * 0.5 : p.class === 'canal' ? 0.8 + wz * 0.3 : z >= 12 ? 0.6 + (z - 12) * 0.35 : 0;
    if (w > 0) line(f, C.waterLine, w);
  });
  each('boundary', (f, p) => {
    if (f.type !== 2 || p.maritime) return;
    if (p.admin_level === 2) line(f, C.boundary, z < 4 ? 1 : 1.6, p.disputed ? [4, 4] : null);
    else if (p.admin_level === 4 && z >= 4) line(f, C.state, 1.1, [6, 4]);
  });
  const ROADS = { motorway: [0, 5], trunk: [1, 6], primary: [2, 8], secondary: [3, 10], tertiary: [4, 11], minor: [5, 13], service: [5, 15], track: [5, 14], path: [5, 15] };
  const roads = [];
  each('transportation', (f, p) => {
    const r = ROADS[p.class]; if (f.type !== 2 || !r || z < r[1] || p.brunnel === 'tunnel') return;
    roads.push([r[0], f, p]);
  });
  roads.sort((a, b) => b[0] - a[0]);   // the small ways first, the big ones over them
  for (const [rank, f, p] of roads) {
    const w = Math.max(0.6, (3.2 - rank * 0.45) * 2 ** ((z - 12) * 0.45));
    line(f, C.road[rank], Math.min(w, 14), p.class === 'path' || p.class === 'track' ? [3, 4] : null);
  }
  g.setLineDash([]);
  return cv.transferToImageBitmap();
}
