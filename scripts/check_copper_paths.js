'use strict';
// A second opinion on scripts/copper_paths.js, by a different method (issue #281). For a sample of the routes that it
// calls certain, the net's copper is painted on a fine grid, and flood-filled from one pad. With the route's copper
// taken away, the other pad must be out of reach: if it can still be reached, a second route was missed. With only the
// route, the pads and the holes, it must be in reach. Usage:
// node scripts/check_copper_paths.js <board-id> [routes] [seed]
const { loadBoard, analyseNet, certainRoute, netsOf } = require('./copper_paths.js');

const STEP = 0.5;
function flood({ blobs, through }, pieces, from, to) {
  const layers = new Map(), key = (x, y) => x * 65536 + y;
  const cells = layer => { if (!layers.has(layer)) layers.set(layer, new Set()); return layers.get(layer); };
  const paint = (layer, x0, y0, x1, y1, inside) => { const set = cells(layer); for (let x = Math.floor(x0 / STEP); x <= x1 / STEP; x++) for (let y = Math.floor(y0 / STEP); y <= y1 / STEP; y++) if (inside(x * STEP, y * STEP)) set.add(key(x, y)); };
  for (const { a, b, width, layer } of pieces) {
    const h = width / 2, dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
    paint(layer, Math.min(a[0], b[0]) - h, Math.min(a[1], b[1]) - h, Math.max(a[0], b[0]) + h, Math.max(a[1], b[1]) + h, (x, y) => {
      const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) <= h; });
  }
  const seed = new Map();
  for (const b of blobs) {
    const box = b.box; seed.set(b, [Math.round((box[0] + box[2]) / 2 / STEP), Math.round((box[1] + box[3]) / 2 / STEP)]);
    paint(b.layer, ...box, b.kind === 'circle' ? (x, y) => Math.hypot(x - b.x, y - b.y) <= b.r : () => true);
    cells(b.layer).add(key(...seed.get(b)));
  }
  const holes = new Map(); for (const list of through) for (const b of list) holes.set(b.layer + key(...seed.get(b)), list);
  const seen = new Set(), queue = [[from.layer, ...seed.get(from)]], target = to.layer + key(...seed.get(to));
  seen.add(from.layer + key(...seed.get(from)));
  while (queue.length) {
    const [layer, x, y] = queue.pop(), here = layer + key(x, y); if (here === target) return true;
    const next = [[layer, x + 1, y], [layer, x - 1, y], [layer, x, y + 1], [layer, x, y - 1]];
    for (const b of holes.get(here) || []) next.push([b.layer, ...seed.get(b)]);
    for (const n of next) { const k = n[0] + key(n[1], n[2]); if (!seen.has(k) && layers.get(n[0])?.has(key(n[1], n[2]))) { seen.add(k); queue.push(n); } }
  }
  return false;
}

function check(id, wanted, seed = 7) {
  const nets = []; for (const net of netsOf(loadBoard(id))) if (!net.ground && net.tracks.length < 400 && !net.blobs.some(b => b.area)) nets.push(net);
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  const result = { routes: 0, secondRoute: [], broken: [] };
  for (let tries = 0; result.routes < wanted && tries < wanted * 20; tries++) {
    const net = nets[random(nets.length)], graph = net.graph || (net.graph = analyseNet(net)), keys = [...graph.pins.keys()];
    const a = keys[random(keys.length)], b = keys[random(keys.length)]; if (a === b) continue;
    const route = certainRoute(graph, a, b); if (!route || !route.links.length) continue;
    const on = new Set(route.links), at = (s, t) => [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t];
    const piece = l => ({ a: at(l.s, l.t0), b: at(l.s, l.t1), width: l.s.track.width, layer: l.s.track.layer });
    const terminal = k => net.terminals.find(t => t.key === k).blob;
    result.routes++;
    const kept = graph.graph.filter(l => l.s && !on.has(l)).map(piece);
    if (flood(net, kept, terminal(a), terminal(b))) result.secondRoute.push([net.id, a, b]);
    // The short pieces at the places it passes are part of the route.
    const stubs = route.inside.map(piece);
    if (!flood(net, [...route.links.map(piece), ...stubs], terminal(a), terminal(b))) result.broken.push([net.id, a, b]);
  }
  return result;
}
module.exports = { check };
if (require.main === module) {
  const [id, routes = '200', seed = '7'] = process.argv.slice(2), r = check(id, Number(routes), Number(seed));
  console.log(`${id}: ${r.routes} routes checked, ${r.secondRoute.length} with a second route, ${r.broken.length} not joined ${JSON.stringify([...r.secondRoute.slice(0, 4), '|', ...r.broken.slice(0, 4)])}`);
}
