'use strict';
// Runs one of the app's classic scripts in Node and returns what it puts on `window`. The scripts it is used for have no
// page access, so the audit and the tests run the same code as the app (issue #283).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
module.exports = function appScript(file, window = {}) {
  vm.runInThisContext('(function(window){' + fs.readFileSync(path.join(root, file), 'utf8') + '\n})', { filename: file })(window);
  return window;
};
