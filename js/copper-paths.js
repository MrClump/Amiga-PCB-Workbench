// Works out, from a board's drawn copper alone, which pairs of pads on a net are joined by one certain path
// (issue #281), and so what a continuity test can turn green (issue #283). It reads the board package and changes nothing.
//
// Each net becomes a graph. Every track is a chain of points along its centre line; pads are single points; a plated
// hole joins the pads at the same place on every layer. Two shapes on a layer are joined where their copper overlaps.
// A route is certain when no other route exists, which is so when every link on it is a bridge: a link that is not
// part of any loop. Filled areas join what touches them, but the route through one is never called certain.
//
// It has no page access. scripts/copper_paths.js gives the same code to the audit and the tests in Node.
// Classic script: defines window.PCBCopperPaths.
(function(){
'use strict';
const EPS = 0.05;          // overlap needed before two shapes count as touching, in board units
const CELL = 40;           // size of a cell of the search grid

// ---- Shapes -------------------------------------------------------------------------------------------------------
const attribute = (text, name) => { const m = new RegExp('(?:^|\\s)' + name + '="([^"]*)"').exec(text); return m ? m[1] : ''; };

// The points of a path, one list for each subpath. Curves other than arcs are not used by any board, so they are refused.
// A browser draws a malformed path up to its first fault, so this returns that much, and calls onFault.
function readPath(d, onFault) {
  const lines = [];
  try { followPath(d, lines); } catch (error) { if (!onFault || !(error instanceof SyntaxError)) throw error; onFault(); }
  return lines.filter(l => l.length > 1);
}
function followPath(d, lines) {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  let i = 0, command = '', x = 0, y = 0, line = null;
  const number = () => { const v = Number(tokens[i++]); if (!Number.isFinite(v)) throw new SyntaxError('Unreadable path: ' + d.slice(0, 80)); return v; };
  const flag = () => {           // the two flags of an arc can be written with nothing between them and what follows
    const t = tokens[i]; if (!/^[01]/.test(t)) throw new SyntaxError('Unreadable arc: ' + d.slice(0, 80));
    if (t.length > 1) tokens[i] = t.slice(1); else i++;
    return t[0] === '1';
  };
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) command = tokens[i++];
    const relative = command === command.toLowerCase(), ox = relative ? x : 0, oy = relative ? y : 0;
    switch (command.toUpperCase()) {
      case 'M': x = ox + number(); y = oy + number(); line = [[x, y]]; lines.push(line); command = relative ? 'l' : 'L'; break;
      case 'L': x = ox + number(); y = oy + number(); line.push([x, y]); break;
      case 'H': x = ox + number(); line.push([x, y]); break;
      case 'V': y = oy + number(); line.push([x, y]); break;
      case 'A': {
        const rx = number(), ry = number(), turn = number(), large = flag(), sweep = flag(), fromX = x, fromY = y;
        x = ox + number(); y = oy + number();
        for (const p of arcPoints(fromX, fromY, x, y, rx, ry, turn, large, sweep)) line.push(p);
        break;
      }
      case 'Z': { const [sx, sy] = line[0]; line.push([sx, sy]); x = sx; y = sy; line = [[x, y]]; break; }
      default: throw new Error('Path command not supported: ' + command);
    }
  }
}

function arcPoints(x1, y1, x2, y2, rx, ry, turn, large, sweep) {
  if (!rx || !ry) return [[x2, y2]];
  const t = turn * Math.PI / 180, cos = Math.cos(t), sin = Math.sin(t), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const u = cos * dx + sin * dy, v = cos * dy - sin * dx, k = Math.sqrt(Math.max(1, u * u / (rx * rx) + v * v / (ry * ry)));
  const a = rx * k, b = ry * k, den = a * a * v * v + b * b * u * u;
  const s = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (a * a * b * b - den) / (den || 1)));
  const cu = s * a * v / b, cv = -s * b * u / a, cx = cos * cu - sin * cv + (x1 + x2) / 2, cy = sin * cu + cos * cv + (y1 + y2) / 2;
  const from = Math.atan2((v - cv) / b, (u - cu) / a);
  let sweepBy = Math.atan2((-v - cv) / b, (-u - cu) / a) - from;
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI;
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI;
  const n = Math.max(2, Math.ceil(Math.abs(sweepBy) / (Math.PI / 12)));
  return Array.from({ length: n }, (_, i) => {
    if (i === n - 1) return [x2, y2];
    const w = from + sweepBy * (i + 1) / n, p = a * Math.cos(w), q = b * Math.sin(w);
    return [cx + cos * p - sin * q, cy + sin * p + cos * q];
  });
}

const boxOf = points => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
};

// Every shape with an ID, and the places of the holes. A shape is a track (lines with a width) or a blob (a pad or area).
function readShapes(svg) {
  const shapes = new Map(), holes = new Set();
  for (const [, tag, text] of svg.matchAll(/<(path|circle|rect)\b([^>]*)>/g)) {
    const cls = attribute(text, 'class').split(/\s+/), id = attribute(text, 'id');
    const n = name => Number(attribute(text, name)) || 0;
    if (cls.includes('hole')) {
      const c = tag === 'circle' ? [n('cx'), n('cy')] : tag === 'rect' ? [n('x') + n('width') / 2, n('y') + n('height') / 2] : centreOf(boxOf(readPath(attribute(text, 'd')).flat()));
      holes.add(c);
    }
    if (!id) continue;
    if (tag === 'circle') shapes.set(id, { id, cls, kind: 'circle', x: n('cx'), y: n('cy'), r: n('r') });
    else if (tag === 'rect') shapes.set(id, { id, cls, kind: 'polygon', points: [[n('x'), n('y')], [n('x') + n('width'), n('y')], [n('x') + n('width'), n('y') + n('height')], [n('x'), n('y') + n('height')], [n('x'), n('y')]] });
    else shapes.set(id, { id, cls, kind: 'path', d: attribute(text, 'd'), width: n('stroke-width') || 1 });
  }
  return { shapes, holes: [...holes] };
}
const centreOf = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

// ---- Geometry -----------------------------------------------------------------------------------------------------
function nearestOnSegment(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0;
  return { t, d: Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy) };
}
function crossing(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}
function inPolygons(px, py, rings) {
  let inside = false;
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    if ((ay > py) !== (by > py) && px < (bx - ax) * (py - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
// A filled area can have thousands of edges, so they are kept in a grid, and in bands from top to bottom.
const MANY = 60, BAND = 10;
function indexArea(blob) {
  if (blob.edges !== undefined) return blob.edges;
  if (blob.rings.reduce((n, ring) => n + ring.length, 0) < MANY) return blob.edges = null;
  const edges = { grid: new Grid(), bands: new Map() };
  for (const ring of blob.rings) for (let i = 1; i < ring.length; i++) {
    const edge = [ring[i - 1], ring[i]], b = boxOf(edge); edges.grid.add(edge, b);
    for (let k = Math.floor(b[1] / BAND); k <= Math.floor(b[3] / BAND); k++) { if (!edges.bands.has(k)) edges.bands.set(k, []); edges.bands.get(k).push(edge); }
  }
  return blob.edges = edges;
}
// The place on a segment nearest to a large area, if it is less than `within` away; otherwise it can say Infinity. An area
// can have over 100,000 edges, so a caller that only asks whether two shapes touch says how near that is.
const REACH = 60;
function segmentToArea(a, b, edges, within = REACH) {
  if (inPolygons(a[0], a[1], edges.bands.get(Math.floor(a[1] / BAND)) || [])) return { t: 0, d: 0 };
  let best = { t: 0, d: Infinity };
  for (const [p, q] of edges.grid.near(boxOf([a, b]), within)) {
    const x = crossing(a, b, p, q); if (x) return { t: x.t, d: 0 };
    for (const found of [nearestOnSegment(p[0], p[1], a, b), { t: 0, d: nearestOnSegment(a[0], a[1], p, q).d }, { t: 1, d: nearestOnSegment(b[0], b[1], p, q).d }]) if (found.d < best.d) best = found;
  }
  return best;
}
// How far a point is from a blob's copper: 0 inside it.
function distanceToBlob(px, py, blob, within) {
  if (blob.kind !== 'circle' && indexArea(blob)) return segmentToArea([px, py], [px, py], blob.edges, within).d;
  if (blob.kind === 'circle') return Math.max(0, Math.hypot(px - blob.x, py - blob.y) - blob.r);
  if (inPolygons(px, py, blob.rings)) return 0;
  let best = Infinity;
  for (const ring of blob.rings) for (let i = 1; i < ring.length; i++) best = Math.min(best, nearestOnSegment(px, py, ring[i - 1], ring[i]).d);
  return best;
}
// The place on a segment nearest to a blob, and how far away it is.
function segmentToBlob(a, b, blob, within) {
  if (blob.kind === 'circle') { const n = nearestOnSegment(blob.x, blob.y, a, b); return { t: n.t, d: Math.max(0, n.d - blob.r) }; }
  if (indexArea(blob)) return segmentToArea(a, b, blob.edges, within);
  let best = { t: 0, d: distanceToBlob(a[0], a[1], blob) };
  const end = distanceToBlob(b[0], b[1], blob); if (end < best.d) best = { t: 1, d: end };
  for (const ring of blob.rings) for (let i = 1; i < ring.length; i++) {
    const x = crossing(a, b, ring[i - 1], ring[i]); if (x) return { t: x.t, d: 0 };
    const n = nearestOnSegment(ring[i][0], ring[i][1], a, b); if (n.d < best.d) best = n;
  }
  return best;
}

class Joined {
  constructor() { this.parent = []; }
  add() { this.parent.push(this.parent.length); return this.parent.length - 1; }
  find(i) { while (this.parent[i] !== i) i = this.parent[i] = this.parent[this.parent[i]]; return i; }
  join(a, b) { a = this.find(a); b = this.find(b); if (a !== b) this.parent[Math.max(a, b)] = Math.min(a, b); }
}

class Grid {
  constructor() { this.cells = new Map(); }
  *keys(b, by) { for (let x = Math.floor((b[0] - by) / CELL); x <= Math.floor((b[2] + by) / CELL); x++) for (let y = Math.floor((b[1] - by) / CELL); y <= Math.floor((b[3] + by) / CELL); y++) yield x * 100003 + y; }
  add(item, b, by = 0) { for (const k of this.keys(b, by)) { const c = this.cells.get(k); if (c) c.push(item); else this.cells.set(k, [item]); } }
  near(b, by = 0) { const found = new Set(); for (const k of this.keys(b, by)) for (const item of this.cells.get(k) || []) found.add(item); return found; }
}

// ---- One net ------------------------------------------------------------------------------------------------------
// tracks: {id, layer, width, lines}. blobs: {id, layer, kind, x, y, r | rings, area}. terminals: {key, blob}, where one
// key can be on several layers. through: lists of blobs joined by a plated hole.
function analyseNet({ tracks, blobs, terminals, through }) {
  const joined = new Joined(), segments = [], grids = new Map();
  const grid = layer => { if (!grids.has(layer)) grids.set(layer, new Grid()); return grids.get(layer); };
  for (const blob of blobs) blob.node = joined.add();
  for (const list of through) for (const blob of list) joined.join(list[0].node, blob.node);
  for (const [index, track] of tracks.entries()) for (const line of track.lines) {
    const nodes = line.map(() => joined.add());
    if (line.length > 2 && Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < EPS) joined.join(nodes[0], nodes.at(-1));
    for (let i = 1; i < line.length; i++) {
      const s = { index, line, track, half: track.width / 2, a: line[i - 1], b: line[i], na: nodes[i - 1], nb: nodes[i], cuts: [], order: segments.length };
      s.length = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); s.box = boxOf([s.a, s.b]); segments.push(s);
      grid(track.layer).add(s, s.box, s.half);
    }
  }
  // The graph point at a place on a segment: an end if it is within the track's own width of it, or else a new cut.
  const pointAt = (s, t) => {
    if (t * s.length <= s.half) return s.na;
    if ((1 - t) * s.length <= s.half) return s.nb;
    for (const cut of s.cuts) if (Math.abs(cut.t - t) * s.length <= s.half) return cut.node;
    const node = joined.add(); s.cuts.push({ t, node }); return node;
  };
  for (const blob of blobs) {
    const b = blob.kind === 'circle' ? [blob.x - blob.r, blob.y - blob.r, blob.x + blob.r, blob.y + blob.r] : boxOf(blob.rings.flat());
    blob.box = b;
    for (const s of grid(blob.layer).near(b)) {
      const reach = s.half - EPS, endA = distanceToBlob(s.a[0], s.a[1], blob, reach) < reach, endB = distanceToBlob(s.b[0], s.b[1], blob, reach) < reach;
      if (endA) joined.join(blob.node, s.na);
      if (endB) joined.join(blob.node, s.nb);
      if (!endA && !endB) { const n = segmentToBlob(s.a, s.b, blob, reach); if (n.d < reach) joined.join(blob.node, pointAt(s, n.t)); }
    }
  }
  // Pads that overlap each other, and pads on a filled area.
  const blobGrid = new Map();
  for (const blob of blobs) { if (!blobGrid.has(blob.layer)) blobGrid.set(blob.layer, new Grid()); blobGrid.get(blob.layer).add(blob, blob.box); }
  for (const blob of blobs) for (const other of blobGrid.get(blob.layer).near(blob.box)) {
    if (other.node <= blob.node) continue;
    const [p, q] = blob.kind === 'circle' ? [blob, other] : [other, blob];
    const corner = (from, to) => from.rings.some(r => r.some(([x, y]) => x >= to.box[0] && x <= to.box[2] && y >= to.box[1] && y <= to.box[3] && distanceToBlob(x, y, to, 0) === 0));
    const touch = p.kind === 'circle' ? distanceToBlob(p.x, p.y, q, p.r) < p.r - EPS : corner(p, q) || corner(q, p);
    if (touch) { if (blob.area || other.area) (blob.areaLinks = blob.areaLinks || []).push(other); else joined.join(blob.node, other.node); }
  }
  for (const s of segments) for (const o of grid(s.track.layer).near(s.box, s.half)) {
    if (o.order <= s.order || o.line === s.line) continue;
    const reach = s.half + o.half - EPS;
    if (o.box[0] - reach > s.box[2] || o.box[2] + reach < s.box[0] || o.box[1] - reach > s.box[3] || o.box[3] + reach < s.box[1]) continue;
    const ends = [[s, 'a', o], [s, 'b', o], [o, 'a', s], [o, 'b', s]].map(([from, end, to]) => ({ from, end, to, ...nearestOnSegment(from[end][0], from[end][1], to.a, to.b) }));
    const touching = ends.filter(e => e.d < Math.max(s.half, o.half) || e.d < reach);
    if (touching.length) {
      for (const e of touching) joined.join(e.end === 'a' ? e.from.na : e.from.nb, pointAt(e.to, e.t));
      // One whose centre line lies in another's copper is the same copper, not a second route.
      const within = (from, to) => touching.filter(e => e.from === from && e.d <= to.half).length === 2;
      if (within(o, s)) o.covered = true; else if (within(s, o)) s.covered = true;
    } else { const x = crossing(s.a, s.b, o.a, o.b); if (x) joined.join(pointAt(s, x.t), pointAt(o, x.u)); }
  }
  // Links shorter than the track is wide are inside its own copper.
  const links = [], inside = [];
  for (const s of segments) {
    const points = [{ t: 0, node: s.na }, ...s.cuts.sort((p, q) => p.t - q.t), { t: 1, node: s.nb }];
    for (let i = 1; i < points.length; i++) {
      const length = (points[i].t - points[i - 1].t) * s.length;
      if (length <= s.half) { joined.join(points[i - 1].node, points[i].node); inside.push({ s, t0: points[i - 1].t, t1: points[i].t }); }
      else if (s.covered) inside.push({ s, t0: points[i - 1].t, t1: points[i].t });
      else links.push({ from: points[i - 1].node, to: points[i].node, s, t0: points[i - 1].t, t1: points[i].t, length });
    }
  }
  const areas = new Set(blobs.filter(b => b.area).map(b => joined.find(b.node)));
  for (const blob of blobs) for (const other of blob.areaLinks || []) links.push({ from: blob.node, to: other.node, area: true, length: 0 });
  // A short piece with both ends at one place, such as a corner between two overlapping tracks, belongs to that place.
  const all = links.map(l => ({ ...l, from: joined.find(l.from), to: joined.find(l.to) })), graph = all.filter(l => l.from !== l.to);
  for (const l of all) if (l.from === l.to && l.s && l.length <= 4 * l.s.track.width) inside.push(l);
  for (const l of graph) if (areas.has(l.from) || areas.has(l.to)) l.area = true;
  markBridges(graph, joined.parent.length);
  const group = keep => { const j = new Joined(); j.parent = joined.parent.map((_, i) => i); for (const l of graph) if (keep(l)) j.join(l.from, l.to); return n => j.find(n); };
  const certain = group(l => l.bridge && !l.area), drawn = group(l => !l.area), any = group(() => true);
  const pins = new Map();
  for (const { key, blob } of terminals) if (!pins.has(key)) pins.set(key, joined.find(blob.node));
  return { graph, inside, blobs, find: n => joined.find(n), pins, certain, drawn, any, areas };
}

// Marks each link that is not part of a loop. Written without recursion, because a ground net has thousands of links.
function markBridges(graph, size) {
  const next = Array.from({ length: size }, () => null), seen = new Int32Array(size), low = new Int32Array(size);
  graph.forEach((l, i) => { (next[l.from] = next[l.from] || []).push(i); (next[l.to] = next[l.to] || []).push(i); l.bridge = false; });
  let clock = 0;
  for (let root = 0; root < size; root++) {
    if (seen[root] || !next[root]) continue;
    seen[root] = low[root] = ++clock;
    const stack = [{ node: root, by: -1, at: 0 }];
    while (stack.length) {
      const top = stack.at(-1);
      if (top.at < next[top.node].length) {
        const i = next[top.node][top.at++]; if (i === top.by) continue;
        const to = graph[i].from === top.node ? graph[i].to : graph[i].from;
        if (seen[to]) low[top.node] = Math.min(low[top.node], seen[to]);
        else { seen[to] = low[to] = ++clock; stack.push({ node: to, by: i, at: 0 }); }
      } else {
        stack.pop(); const up = stack.at(-1); if (!up) continue;
        low[up.node] = Math.min(low[up.node], low[top.node]);
        if (low[top.node] > seen[up.node]) graph[top.by].bridge = true;
      }
    }
  }
}

// What joins two pins: 'certain', 'loop', 'area' or 'not drawn'.
function judge(net, a, b) {
  const p = net.pins.get(a), q = net.pins.get(b);
  if (p === undefined || q === undefined) return 'not drawn';
  if (net.certain(p) === net.certain(q)) return 'certain';
  if (net.drawn(p) === net.drawn(q)) return 'loop';
  return net.any(p) === net.any(q) ? 'area' : 'not drawn';
}

// The certain route between two pins, as links in no particular order, or null. `partial` says that it uses only part
// of at least one track, so that lighting whole shapes would show copper that was not tested.
function certainRoute(net, a, b) {
  if (judge(net, a, b) !== 'certain') return null;
  if (!net.next) { net.next = new Map(); for (const l of net.graph) if (l.bridge && !l.area) for (const [n, m] of [[l.from, l.to], [l.to, l.from]]) { if (!net.next.has(n)) net.next.set(n, []); net.next.get(n).push([m, l]); } }
  const from = net.pins.get(a), to = net.pins.get(b), came = new Map([[from, null]]), queue = [from];
  for (const n of queue) { if (n === to) break; for (const [m, l] of net.next.get(n) || []) if (!came.has(m)) { came.set(m, [n, l]); queue.push(m); } }
  const links = []; for (let step = came.get(to); step; step = came.get(step[0])) links.push(step[1]);
  if (!net.lengths) { net.lengths = new Map(); for (const l of net.graph) if (l.s) net.lengths.set(l.s.track, (net.lengths.get(l.s.track) || 0) + l.length); }
  const used = new Map(); for (const l of links) used.set(l.s.track, (used.get(l.s.track) || 0) + l.length);
  // `inside` holds the short pieces at the places the route passes, which complete its copper.
  const places = new Set([from, to, ...links.flatMap(l => [l.from, l.to])]);
  const inside = net.inside.filter(p => places.has(net.find(p.s.na)) || places.has(net.find(p.s.nb)));
  return { links, inside, partial: [...used].some(([track, length]) => net.lengths.get(track) - length > track.width) };
}

// What a test that passed between several pins supports: the certain routes among them, as links and `inside` pieces, with
// the pads and holes that they pass. `unsure` has a pair of pins for each part of the test with no certain route to the
// first pin, and why: 'loop', 'area' or 'not drawn'.
function certainCopper(net, keys) {
  const groups = new Map(), first = keys[0], unsure = [];
  for (const key of new Set(keys)) { const pin = net.pins.get(key); if (pin === undefined) continue; const g = net.certain(pin); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(key); }
  for (const [g, [key]] of groups) if (g !== net.certain(net.pins.get(first))) unsure.push({ from: first, to: key, why: judge(net, first, key) });
  const links = new Set(), inside = new Set();
  for (const [from, ...others] of groups.values()) for (const to of others) { const route = certainRoute(net, from, to); for (const l of route.links) links.add(l); for (const p of route.inside) inside.add(p); }
  const places = new Set([...links].flatMap(l => [l.from, l.to]));
  return { links: [...links], inside: [...inside], blobs: net.blobs.filter(b => !b.area && places.has(net.find(b.node))), unsure };
}

// The copper to show when every pad of a net has been tested: only what reaches one of its pads. A source can list one shape
// on several nets, such as the tracks of a whole bus, and the rest of that shape is another net's copper. `pieces` is how
// many separate pieces the pads are in: more than one means that the drawing has a gap.
function wholeNet(net) {
  const reached = new Set([...net.pins.values()].map(p => net.any(p)));
  const isReached = node => reached.has(net.any(net.find(node)));
  return { links: net.graph.filter(l => l.s && isReached(l.from)), inside: net.inside.filter(p => isReached(p.s.na)), blobs: net.blobs.filter(b => isReached(b.node)), pieces: reached.size };
}

// ---- A board ------------------------------------------------------------------------------------------------------
const LAYER_OF_FIELD = { topCopper: 'TOP', bottomCopper: 'BOT', inner1Copper: 'IN1', inner2Copper: 'IN2', topFlash: 'TOP', bottomFlash: 'BOT', topPadOverlay: 'TOP', bottomPadOverlay: 'BOT', inner1PadOverlay: 'IN1', inner2PadOverlay: 'IN2' };
const isVia = pad => /^via$/i.test(pad.name || '');

// The nets of a board. The artwork is read once, when the first net is asked for, and each net is put together when it is
// asked for and then kept. get(id) is null for a net with fewer than two pins, which has nothing to test.
function boardNets(board) {
  let read = null; const made = new Map(), graphs = new Map(), nets = () => read || (read = readNets(board));
  const get = id => { if (!made.has(id)) made.set(id, nets().net(id)); return made.get(id); };
  // analyseNet() marks the shapes it is given, so it is asked once for each net.
  return { ids: () => nets().ids, get, graph(id) { if (!graphs.has(id)) { const net = get(id); graphs.set(id, net && analyseNet(net)); } return graphs.get(id); } };
}
function* netsOf(board) { const nets = readNets(board); for (const id of nets.ids) { const net = nets.net(id); if (net) yield net; } }

function readNets(board) {
  const { shapes, holes } = readShapes(board.svg), holeGrid = new Grid();
  for (const h of holes) holeGrid.add(h, [h[0], h[1], h[0], h[1]]);
  const drilled = c => [...holeGrid.near([c[0], c[1], c[0], c[1]], 1)].some(h => Math.hypot(h[0] - c[0], h[1] - c[1]) < 1);
  const asBlob = (shape, layer) => shape.kind === 'circle' ? { ...shape, layer } : { id: shape.id, cls: shape.cls, layer, kind: 'polygon', rings: shape.points ? [shape.points] : readPath(shape.d, fault(shape.id)) };
  const faults = new Set(), fault = id => () => faults.add(id);
  const byNet = new Map(), entry = id => { if (!byNet.has(id)) byNet.set(id, { lines: new Set(), pads: [] }); return byNet.get(id); };
  for (const line of Object.keys(board.traces)) entry(board.canonicalTraceId(line)).lines.add(line);
  for (const pad of board.pads) if (pad.traceId && !(board.isUnconnectedTrace && board.isUnconnectedTrace(board.canonicalTraceId(pad.traceId)))) entry(board.canonicalTraceId(pad.traceId)).pads.push(pad);
  const net = id => {
    if (!byNet.has(id)) return null;
    const { lines, pads } = byNet.get(id);
    if (new Set(pads.filter(p => !isVia(p)).map(p => p.name + '|' + p.pinInfo)).size < 2) return null;
    const tracks = [], blobs = [], copper = [], terminals = [], vias = [], through = [], used = new Set();
    for (const line of lines) for (const [field, layer] of Object.entries(LAYER_OF_FIELD)) for (const ref of board.traces[line][field] || []) {
      const shape = shapes.get(ref); if (!shape || used.has(ref) || shape.cls.includes('pads_click')) continue;
      used.add(ref);
      const track = shape.kind === 'path' && !shape.cls.includes('pads') && !shape.cls.includes('zone'), hidden = track && shape.cls.includes('draw2');
      copper.push({ id: ref, layer: hidden ? 'HIDDEN' : layer, use: track ? 'track' : shape.cls.includes('zone') ? 'area' : 'pad', shape });
      if (track) tracks.push({ id: ref, layer: hidden ? 'HIDDEN' : layer, width: shape.width, lines: readPath(shape.d, fault(ref)) });
      else blobs.push({ ...asBlob(shape, layer), area: shape.cls.includes('zone') });
    }
    const flat = new Grid(); for (const b of blobs) if (!b.area) flat.add(b, b.kind === 'circle' ? [b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r] : boxOf(b.rings.flat()));
    const places = new Map(), spots = new Grid();
    for (const pad of pads) {
      const target = shapes.get(pad.id); if (!target) continue;
      const own = asBlob(target, pad.layer), c = own.kind === 'circle' ? [own.x, own.y] : centreOf(boxOf(own.rings.flat()));
      // The pad's own copper is the shape under its centre; the click target can be larger, so it is the last resort.
      let blob = [...flat.near([c[0], c[1], c[0], c[1]])].find(b => b.layer === pad.layer && distanceToBlob(c[0], c[1], b) === 0);
      if (!blob) { blob = own; blobs.push(own); }
      let spot = [...spots.near([c[0], c[1], c[0], c[1]], 1)].find(s => Math.hypot(s.c[0] - c[0], s.c[1] - c[1]) < 0.5);
      if (!spot) { spot = { c, blobs: [], drilled: drilled(c) }; spots.add(spot, [c[0], c[1], c[0], c[1]]); places.set(spot, spot); }
      spot.blobs.push(blob);
      const at = spot.c.map(v => v.toFixed(1)).join();
      if (isVia(pad)) vias.push({ at, pad }); else terminals.push({ key: spot.drilled ? c.map(v => v.toFixed(1)).join() : pad.id, at, blob, pad });
    }
    const hidden = tracks.some(t => t.layer === 'HIDDEN');
    for (const spot of places.values()) if (spot.drilled) {
      if (hidden) { const h = { ...spot.blobs[0], layer: 'HIDDEN' }; blobs.push(h); spot.blobs.push(h); }
      if (spot.blobs.length > 1) through.push(spot.blobs);
    }
    if (new Set(terminals.map(t => t.key)).size < 2) return null;
    return { id, padIds: pads.map(p => p.id), copper, tracks, blobs, terminals, vias, through, ground: board.isGroundLine(id) === true, faults };
  };
  return { ids: [...byNet.keys()], net };
}

window.PCBCopperPaths = Object.freeze({ readPath, readShapes, analyseNet, judge, certainRoute, certainCopper, wholeNet, netsOf, boardNets });
})();
