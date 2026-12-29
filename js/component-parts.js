// The parts of a board and the area to outline for each one (issue #284): the area that its pads cover, widened to the
// outline printed on the board where one goes round that part and no other. No page or storage access.
//
//   partsOf(board, shapes, prints) -> [{id, label, detail, pads: [pad IDs], pins, sides, box, printed, tooLarge, repeated,
//     apart}]
//
// `label` is unique on the board: a board can list one ID for two parts, and then each has a description, such as
// "CN203 (left audio)". `apart` is how the pads of such a part were told from the other's: 'value', 'place', or null when
// the data does not show it. A part with no pads has no box.
// Classic script: defines window.PCBComponentParts.
(function () {
  'use strict';
  const { readPath } = window.PCBCopperPaths;
  // A print this many times larger than a part's pads is something else that is drawn round it, such as a label or a panel.
  const TOO_LARGE = 20;
  const attribute = (text, name) => (new RegExp('(?:^|\\s)' + name + '="([^"]*)"').exec(text) || [])[1] || '';
  const grow = (box, x, y, r = 0) => { box[0] = Math.min(box[0], x - r); box[1] = Math.min(box[1], y - r); box[2] = Math.max(box[2], x + r); box[3] = Math.max(box[3], y + r); return box; };
  const empty = () => [Infinity, Infinity, -Infinity, -Infinity];
  const size = b => (b[2] - b[0]) * (b[3] - b[1]);
  const inside = (b, x, y, t = 0) => x >= b[0] - t && x <= b[2] + t && y >= b[1] - t && y <= b[3] + t;

  // The printed lines on each side, joined where their ends meet, as one box for each drawing. Filled shapes are lettering.
  function readPrints(board) {
    const sideOf = {}, sides = board.manifest.sides, found = [];
    for (const side of ['TOP', 'BOT']) for (const [group, shown] of Object.entries((sides[side] || {}).groups || {})) if (shown) sideOf[group] = sideOf[group] ? null : side;
    const lines = { TOP: [], BOT: [] };
    let group = '';
    for (const [, id, tag, text] of board.svg.matchAll(/<g\b[^>]*?\bid="([^"]+)"|<(path|circle|rect)\b([^>]*)>/g)) {
      if (id) { group = id; continue; }
      const cls = attribute(text, 'class').split(/\s+/), side = sideOf[group];
      if (!side || !cls.includes('silk') || cls.includes('filled')) continue;
      const n = name => Number(attribute(text, name)) || 0;
      if (tag === 'circle') found.push({ side, box: [n('cx') - n('r'), n('cy') - n('r'), n('cx') + n('r'), n('cy') + n('r')] });
      else if (tag === 'rect') found.push({ side, box: [n('x'), n('y'), n('x') + n('width'), n('y') + n('height')] });
      else for (const points of readPath(attribute(text, 'd'), () => {})) if (points.length > 1) lines[side].push(points);
    }
    for (const side of ['TOP', 'BOT']) {
      const parent = lines[side].map((_, i) => i), root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, ends = new Map();
      lines[side].forEach((points, i) => { for (const [x, y] of [points[0], points[points.length - 1]]) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        const key = (Math.round(x) + dx) + ',' + (Math.round(y) + dy);
        if (ends.has(key)) parent[root(i)] = root(ends.get(key)); else if (!dx && !dy) ends.set(key, i);
      } });
      const boxes = new Map();
      lines[side].forEach((points, i) => { const r = root(i); if (!boxes.has(r)) boxes.set(r, empty()); for (const [x, y] of points) grow(boxes.get(r), x, y); });
      for (const box of boxes.values()) found.push({ side, box });
    }
    return found;
  }

  const plain = text => String(text || '').toLowerCase().replace(/[^a-z0-9+.*]/g, '');
  // Pads of two parts with one ID: by the value that each pad gives, or else by the widest gap between them, if each side of
  // the gap has every pin once. Returns null if neither tells them apart.
  function split(rows, pads, at) {
    const byValue = rows.map(row => pads.filter(p => plain(p.value) === plain(row.type + row.value)));
    if (new Set(rows.map(r => plain(r.type + r.value))).size === rows.length && byValue.every(l => l.length) && byValue.reduce((n, l) => n + l.length, 0) === pads.length) return { how: 'value', groups: byValue };
    if (rows.length !== 2) return null;
    for (const axis of [0, 1]) {
      const sorted = [...pads].sort((a, b) => at(a)[axis] - at(b)[axis]);
      let cut = 0, gap = 0;
      for (let i = 1; i < sorted.length; i++) { const d = at(sorted[i])[axis] - at(sorted[i - 1])[axis]; if (d > gap) { gap = d; cut = i; } }
      const groups = [sorted.slice(0, cut), sorted.slice(cut)], pins = groups.map(l => [...new Set(l.map(p => p.pinInfo))].sort().join('|'));
      const once = groups.every(l => new Set(l.map(p => p.layer + p.pinInfo)).size === l.length);
      if (cut && once && pins[0] === pins[1]) return { how: 'place', axis, groups };
    }
    return null;
  }

  const words = text => String(text || '').replace(/_/g, ' ').replace(/(^|\s)null(?=\s|$)/g, '').trim();
  // What a part is. The sources say "null" for some, but then have it on other pads of the part, as "IC 74F04".
  const valueOf = ({ value, type }, pads) => words(value) || words(pads.map(p => p.value).find(one => words(one).replace(/^IC$/, ''))).replace(/^IC\s+/, '') || words(type);
  function partsOf(board, shapes, prints = readPrints(board)) {
    const places = new Map(), at = p => places.get(p.id).c, onPart = { TOP: [], BOT: [] }, byName = new Map(), rows = new Map(), parts = [];
    for (const pad of board.pads) {
      const s = shapes.get(pad.id); if (!s || !onPart[pad.layer]) continue;
      const box = s.kind === 'circle' ? grow(empty(), s.x, s.y, s.r) : (s.points || readPath(s.d).flat()).reduce((b, [x, y]) => grow(b, x, y), empty());
      places.set(pad.id, { box, c: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] });
      if (!byName.has(pad.name)) byName.set(pad.name, []); byName.get(pad.name).push(pad);
    }
    for (const row of board.components) { if (!rows.has(row.id)) rows.set(row.id, []); rows.get(row.id).push(row); }
    for (const [id, own] of rows) {
      const pads = byName.get(id) || [];
      if (own.length === 1) { parts.push({ id, label: id, detail: valueOf(own[0], pads), pads, repeated: false, apart: null }); continue; }
      const found = split(own, pads, at);
      own.forEach((row, i) => {
        const same = own.filter(r => plain(r.value) === plain(row.value)).length > 1;
        const place = found && found.how === 'place' ? (found.axis ? ['upper', 'lower'] : ['left', 'right'])[i] : '';
        const text = words(row.value).toLowerCase() === words(row.value) || !/^[A-Z ]+$/.test(words(row.value)) ? words(row.value) : words(row.value).toLowerCase();
        parts.push({ id, label: `${id} (${[same && (place || 'number ' + (i + 1)), text].filter(Boolean).join(' ')})`, detail: words(row.type), pads: found ? found.groups[i] : pads, repeated: true, apart: found && found.how });
      });
    }
    for (const part of parts) for (const p of part.pads) onPart[p.layer].push({ part, c: at(p) });
    for (const part of parts) {
      part.pins = new Set(part.pads.map(p => p.pinInfo)).size;
      part.sides = ['TOP', 'BOT'].filter(side => part.pads.some(p => p.layer === side));
      part.box = null; part.printed = false;
      if (part.pads.length) {
        const box = part.pads.reduce((b, p) => { const o = places.get(p.id).box; return grow(grow(b, o[0], o[1]), o[2], o[3]); }, empty()), centres = part.pads.map(at);
        const round = prints.filter(o => part.sides.includes(o.side) && centres.every(([x, y]) => inside(o.box, x, y)) && !onPart[o.side].some(q => q.part !== part && inside(o.box, ...q.c))).sort((a, b) => size(a.box) - size(b.box))[0];
        const fits = round && size(round.box) <= TOO_LARGE * size(box);
        part.tooLarge = !!round && !fits;
        part.box = fits ? grow(grow([...box], round.box[0], round.box[1]), round.box[2], round.box[3]) : box;
        part.printed = !!fits;
      }
      part.pads = part.pads.map(p => p.id);
    }
    return parts;
  }

  // For the app: the parts of the board in view, worked out the first time that they are needed.
  // byRef({id, pads}): the part that a record is about. Two parts can share an ID, so its pads decide. at(x, y, side): the
  // smallest part there, in the coordinates of the artwork.
  function create(board) {
    let list = null, ids = null;
    const all = () => {
      if (!list) {
        // A name with an asterisk is a drawing, such as a logo.
        list = partsOf(board, window.PCBCopperPaths.readShapes(board.svg).shapes).filter(p => !p.id.includes('*')); ids = new Map();
        for (const part of list) { if (!ids.has(part.id)) ids.set(part.id, []); ids.get(part.id).push(part); }
      }
      return list;
    };
    const byRef = ({ id, pads = [] }) => { all(); const own = ids.get(id) || []; return own.find(p => pads.some(pad => p.pads.includes(pad))) || (own.length === 1 && !(pads.length && own[0].pads.length) ? own[0] : null); };
    const at = (x, y, side) => all().filter(p => p.box && p.sides.includes(side) && inside(p.box, x, y)).sort((a, b) => size(a.box) - size(b.box))[0] || null;
    return Object.freeze({ all, byRef, at });
  }

  window.PCBComponentParts = Object.freeze({ readPrints, partsOf, create });
})();
