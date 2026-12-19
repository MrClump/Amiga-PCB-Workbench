#!/usr/bin/env node
// Builds the PNG favicons from assets/favicon.svg (issue #137).
//
//   node scripts/build_favicons.js
//
// assets/favicon.svg is the Boing Ball attached to issue #137, unchanged apart from an added
// viewBox so that browsers scale it rather than crop it. Browsers that do not use SVG favicons,
// and iOS/iPadOS home-screen shortcuts, use the PNGs written here:
//   assets/favicon-32.png        32 x 32, the tab icon fallback
//   assets/apple-touch-icon.png  180 x 180, the home-screen icon
// The PNGs are drawn by Playwright's Chromium, a development dependency already used by the
// browser tests. Run this again whenever favicon.svg changes, and commit the results.
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'assets', 'favicon.svg');
const outputs = [
  { file: 'assets/favicon-32.png', size: 32 },
  { file: 'assets/apple-touch-icon.png', size: 180 }
];

(async () => {
  const svg = fs.readFileSync(source);
  const url = 'data:image/svg+xml;base64,' + svg.toString('base64');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const { file, size } of outputs) {
      // Draw onto a canvas of the exact size so the PNG has no page background or anti-aliased border.
      const base64 = await page.evaluate(async ({ url, size }) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, size, size);
        return canvas.toDataURL('image/png').split(',')[1];
      }, { url, size });
      fs.writeFileSync(path.join(root, file), Buffer.from(base64, 'base64'));
      process.stdout.write('Wrote ' + file + ' (' + size + ' x ' + size + ')\n');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { process.stderr.write((error && error.stack) || String(error)); process.stderr.write('\n'); process.exit(1); });
