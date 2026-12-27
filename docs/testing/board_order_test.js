'use strict';
// The boards are listed in alphabetical order of the name shown, with numbers compared by size, so
// that the Amiga 500 comes before the Amiga 1200 (issue #289). The board menu and the website's front
// page both show the boards in the order of js/board-registry.js, so only that list is checked.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js/board-registry.js'), 'utf8'), context);
const labels = Array.from(context.window.PCB_BOARD_REGISTRY, board => board.label);
assert(labels.length, 'no boards registered');
const inOrder = [...labels].sort(new Intl.Collator('en', { numeric: true }).compare);
assert.deepStrictEqual(labels, inOrder, 'js/board-registry.js is out of order. It should read:\n' + inOrder.join('\n'));
console.log(JSON.stringify({ status: 'PASS', boards: labels.length }));
