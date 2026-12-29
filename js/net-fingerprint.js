// A short text that stands for a net as a board package draws it: its pads' IDs and the shapes of its copper (issue #281).
// A continuity test keeps the fingerprint of its net. If the net has another one later, the test needs doing again.
//
// The net's own ID is left out, so that a new name for the same net changes nothing. So are copper IDs and the order things
// are listed in. It must come out the same in every browser, on a page opened from disk, so it does its own arithmetic
// with whole numbers and works from the numbers written in the artwork, never from points worked out along a curve.
//
// scripts/net_fingerprint.js gives the same code to the audit and the tests in Node.
// Classic script: defines window.PCBNetFingerprint.
(function(){
'use strict';
const VERSION = 1;      // Raise it if the rules here change: fingerprints of different versions cannot be compared.

function hash(text) {
  let a = 0x9e3779b9, b = 0x85ebca6b;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x9e3779b1); a = (a << 13) | (a >>> 19);
    b = Math.imul(b ^ c, 0x5f356495); b = (b << 17) | (b >>> 15);
  }
  const mix = (h, other) => { h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) ^ Math.imul(other ^ (other >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
  const x = mix(a, b), y = mix(b, x);
  return VERSION + '-' + [x, y].map(n => n.toString(16).padStart(8, '0')).join('');
}

// To a hundredth of a unit, so that 630 and 629.9999999999999 are the same.
const size = n => { const text = (Math.round(n * 100) / 100).toString(); return text === '-0' ? '0' : text; };
const pathText = d => (d.match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(t => /^[A-Za-z]$/.test(t) ? t : size(Number(t))).join(' ');
function shapeText({ layer, use, shape }) {
  const own = shape.kind === 'circle' ? ['circle', size(shape.x), size(shape.y), size(shape.r)]
    : shape.kind === 'polygon' ? ['polygon', ...shape.points.flat().map(size)]
      : ['path', size(shape.width), pathText(shape.d)];
  return [layer, use, ...own].join(' ');
}

// net: {padIds, copper}, as netsOf() in copper-paths.js gives them. The same copper listed twice counts once.
const list = items => [...new Set(items)].sort().join('\n');
const netFingerprint = ({ padIds, copper }) => hash(list(padIds) + '\n\n' + list(copper.map(shapeText)));
// For a whole board, from the fingerprints of its nets. If it has not changed, no net has.
const boardFingerprint = nets => hash(list(nets));

window.PCBNetFingerprint = Object.freeze({ netFingerprint, boardFingerprint });
})();
