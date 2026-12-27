#!/usr/bin/env node
// Fit-view margin check (#64). Simulated: loads each registered board package in a Node vm; no browser.
// For every board with a source outline (manifest.viewportClip), the fit viewBox must be the outline's
// bounding box plus the same margin on all four sides, and must lie inside the source frame rect, so the
// zoomed-out view shows an even band of board colour and no black past the frame. A centred crop also puts
// the Bottom-view mirror axis (2·x + width) on the outline's centre, so Top and Bottom fit to the same box.
// Each board's viewBoxRevision must be the one recorded here, so a changed fit view cannot ship without
// the revision bump that discards views saved under the old fit.
// The Amiga 500 Rev 8A has no source outline, so it keeps the full source canvas: cropping it would invent geometry.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.resolve(process.argv[2] || '.');
const FILES = ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js'];
// Margin in SVG units, and the viewBoxRevision the current fit view carries.
const EXPECTED = {
  'a600-rev2a': { margin: 50, revision: 2 },
  // The A1200 crop (viewBoxRevision 4) predates #64; its right-hand margin is 50.4.
  'a1200-rev1d1': { margin: 50, revision: 4, tolerance: 0.5 },
  'a1200-rev2b': { margin: 50, revision: 1 },
  'a4000d-rev2': { margin: 50, revision: 2 },
  'a4000t-rev4': { margin: 50, revision: 1 },
  'cd32-rev3': { margin: 50, revision: 3 },
  'cd32-rev4-1': { margin: 50, revision: 2 },
  // The outline is 46.384 units below the top of the frame, so the margin is 40, not 50.
  'a2000-rev6a': { margin: 40, revision: 2 },
  'a2000-eatx-r31': { margin: 50, revision: 1 },
  'reamiga-4000cr': { margin: 50, revision: 2 },
  'a500-rev8a': { noOutline: true, revision: 1 }
};

function loadBoard(id) {
  const context = vm.createContext({ window: {} });
  for (const file of FILES) {
    vm.runInContext(fs.readFileSync(path.join(root, 'data', id, file), 'utf8'), context, { filename: 'data/' + id + '/' + file });
  }
  return context.window.PCB_BOARD;
}

// Bounding box of an absolute M/L/H/V/Z polygon, the only commands the outline clips use.
function polygonBounds(d) {
  const tokens = d.match(/[MLHVZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  let command = null, x = 0, y = 0;
  const xs = [], ys = [];
  for (let i = 0; i < tokens.length;) {
    if (/^[A-Za-z]$/.test(tokens[i])) {
      command = tokens[i++];
      assert(/^[MLHVZ]$/.test(command), 'Unsupported outline path command ' + command + ' in ' + d);
      if (command === 'Z') continue;
    }
    if (command === 'M' || command === 'L') { x = +tokens[i++]; y = +tokens[i++]; }
    else if (command === 'H') x = +tokens[i++];
    else if (command === 'V') y = +tokens[i++];
    else throw new Error('Number without a command in ' + d);
    xs.push(x); ys.push(y);
  }
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

function frameRect(svg) {
  const tag = (svg.match(/<rect\b[^>]*class="frame"[^>]*>/) || [])[0];
  assert(tag, 'No frame rect in the board SVG');
  // parseFloat, not Number: the A2000 source writes the frame size in px ("3350px").
  const attr = name => parseFloat((tag.match(new RegExp('\\b' + name + '="([^"]+)"')) || [])[1]);
  return { x: attr('x'), y: attr('y'), width: attr('width'), height: attr('height') };
}

const registry = fs.readFileSync(path.join(root, 'js', 'board-registry.js'), 'utf8');
const ids = Array.from(registry.matchAll(/id:\s*'([^']+)'/g), m => m[1]);
assert.deepStrictEqual([...ids].sort(), Object.keys(EXPECTED).sort(), 'Registered boards and the boards this check knows differ: add the new board here');

const results = {};
for (const id of ids) {
  const board = loadBoard(id), manifest = board.manifest, expected = EXPECTED[id];
  const vb = manifest.viewBox, frame = frameRect(board.svg);
  assert.strictEqual(manifest.viewBoxRevision || 1, expected.revision, id + ': viewBoxRevision is ' + (manifest.viewBoxRevision || 1) + ', expected ' + expected.revision);
  if (expected.noOutline) {
    assert(!manifest.viewportClip, id + ': a source outline is now declared; give the board an even fit-view margin and record it here');
    assert(vb.x === frame.x && vb.y === frame.y && vb.width === frame.width && vb.height === frame.height, id + ': without a source outline the fit view must stay the whole source frame');
    results[id] = 'no source outline: full source frame kept';
    continue;
  }
  assert(manifest.viewportClip && manifest.viewportClip.d, id + ': no source outline declared');
  const o = polygonBounds(manifest.viewportClip.d);
  const margins = { top: o.minY - vb.y, left: o.minX - vb.x, right: vb.x + vb.width - o.maxX, bottom: vb.y + vb.height - o.maxY };
  const tolerance = expected.tolerance || 1e-6;
  for (const [side, margin] of Object.entries(margins)) {
    assert(Math.abs(margin - expected.margin) <= tolerance, id + ': ' + side + ' fit-view margin is ' + margin + ', expected ' + expected.margin);
  }
  const eps = 1e-6;
  assert(vb.x >= frame.x - eps && vb.y >= frame.y - eps && vb.x + vb.width <= frame.x + frame.width + eps && vb.y + vb.height <= frame.y + frame.height + eps,
    id + ': fit view reaches past the source frame rect ' + JSON.stringify(frame));
  const axisOffset = (2 * vb.x + vb.width) / 2 - (o.minX + o.maxX) / 2;
  assert(Math.abs(axisOffset) <= tolerance / 2, id + ': Bottom-view mirror axis is ' + axisOffset + ' units off the outline centre');
  results[id] = { margins, axisOffset: +axisOffset.toFixed(5) };
}
console.log(JSON.stringify({ status: 'PASS', boards: results }, null, 2));
