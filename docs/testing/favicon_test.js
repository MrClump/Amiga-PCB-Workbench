#!/usr/bin/env node
// Favicon check (#137). Reads files only; no browser.
// - index.html and every data-quality page link the SVG favicon, the 32 x 32 PNG fallback and the
//   Apple touch icon, inside <head>, by relative paths that exist (so they work from disk).
// - assets/favicon.svg is plain artwork: only <svg> and <path> elements, no scripts, event
//   handlers, links or external references, and a viewBox so browsers scale it.
// - The PNGs are real PNG files of the sizes their links declare.
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const expectedLinks = [
  { rel: 'icon', href: 'assets/favicon-32.png', type: 'image/png', sizes: '32x32' },
  { rel: 'icon', href: 'assets/favicon.svg', type: 'image/svg+xml' },
  { rel: 'apple-touch-icon', href: 'assets/apple-touch-icon.png' }
];

function attributes(tag) {
  const result = {};
  for (const match of tag.matchAll(/([a-z-]+)\s*=\s*"([^"]*)"/gi)) result[match[1].toLowerCase()] = match[2];
  return result;
}

const pages = ['index.html', ...fs.readdirSync(root).filter(name => /^data-quality.*\.html$/.test(name)).sort()];
assert.ok(pages.length >= 2, 'expected index.html and at least one data-quality page');
for (const page of pages) {
  const html = read(page);
  const head = (html.match(/<head>([\s\S]*?)<\/head>/i) || [])[1];
  assert.ok(head, page + ': no <head> element');
  const iconLinks = [...head.matchAll(/<link\b[^>]*>/gi)].map(match => attributes(match[0]))
    .filter(link => /\b(icon|apple-touch-icon)\b/i.test(link.rel || ''));
  assert.deepStrictEqual(iconLinks, expectedLinks, page + ': favicon links differ from the expected three');
  const outside = html.replace(/<head>[\s\S]*?<\/head>/i, '');
  assert.ok(!/rel="(icon|apple-touch-icon)"/i.test(outside), page + ': favicon link outside <head>');
}

for (const link of expectedLinks) assert.ok(fs.existsSync(path.join(root, link.href)), link.href + ' does not exist');

// The SVG is shown by the browser as an image, where scripts do not run, but it must still hold only artwork.
const svg = read('assets/favicon.svg');
const elements = new Set([...svg.matchAll(/<([a-zA-Z][\w:-]*)/g)].map(match => match[1]));
assert.deepStrictEqual([...elements].sort(), ['path', 'svg'], 'favicon.svg may hold only <svg> and <path> elements');
assert.ok(!/<!DOCTYPE|<!ENTITY/i.test(svg), 'favicon.svg must not declare a DOCTYPE or entities');
assert.ok(!/\son[a-z]+\s*=/i.test(svg), 'favicon.svg must not have event-handler attributes');
assert.ok(!/(?:xlink:)?href\s*=|url\(|@import|javascript:/i.test(svg), 'favicon.svg must not link or refer to anything');
assert.strictEqual([...svg.matchAll(/https?:\/\//g)].length, 1, 'favicon.svg may name only its SVG namespace URL');
assert.match(svg, /<svg\b[^>]*\bviewBox="0 0 1254 1254"/, 'favicon.svg needs its viewBox so browsers scale it');

function pngSize(file) {
  const bytes = fs.readFileSync(path.join(root, file));
  assert.ok(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), file + ' is not a PNG');
  assert.strictEqual(bytes.toString('latin1', 12, 16), 'IHDR', file + ': no IHDR chunk');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}
assert.deepStrictEqual(pngSize('assets/favicon-32.png'), [32, 32], 'favicon-32.png must be 32 x 32');
assert.deepStrictEqual(pngSize('assets/apple-touch-icon.png'), [180, 180], 'apple-touch-icon.png must be 180 x 180');

process.stdout.write('Favicon: ' + pages.length + ' pages link the three icons; favicon.svg holds artwork only; PNG sizes match\n');
