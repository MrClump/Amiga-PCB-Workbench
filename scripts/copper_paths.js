'use strict';
// js/copper-paths.js, which works out the routes between pads, for the audit and the tests in Node (issues #281 and
// #283), and a way to load a board package without a browser.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const appScript = require('./app_script.js');

const FILES = ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js'];
function loadBoard(id, read = file => fs.readFileSync(path.join(__dirname, '..', 'data', id, file), 'utf8')) {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(FILES.map(read).join('\n;\n'), context, { filename: id });
  return context.window.PCB_BOARD;
}

module.exports = { loadBoard, ...appScript('js/copper-paths.js').PCBCopperPaths };
