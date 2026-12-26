#!/usr/bin/env node
'use strict';
// Takes the pictures of the boards on the website's landing page (issue #268) from the app in this working
// tree, opened from disk in Chromium, and writes them to online-only/boards/. The online build needs one
// for every board in js/board-registry.js. Run it for a new board, or when a board's artwork changes:
//   node scripts/capture_board_pictures.js [--board=<id>] [--out=<directory>]
// Each is the whole top side, cut to the board's edges, at most 560 pixels on its longer side. It needs the
// development dependencies (npm ci) and Playwright's Chromium. The app itself does not use this script.
// Check every picture by eye before committing it. online-only/traced-connection.jpg, the picture beside the
// introduction, is a cut of the Amiga 500 with net LINE321 selected, and was taken by hand.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { boardContext, waitForApp } = require('../docs/testing/ui_helpers.js');
const { parseRegistry, REGISTRY, BOARD_PICTURES } = require('./online_build.js');

const root = path.resolve(__dirname, '..');
const option = name => (process.argv.find(argument => argument.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const out = path.resolve(option('out') || path.join(root, BOARD_PICTURES));

async function capture(browser, id) {
  const context = await boardContext(browser, { viewport: { width: 1500, height: 1100 } });
  try {
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href + '?board=' + id);
    await waitForApp(page);
    await page.locator('#panelCollapse').click();
    await page.waitForTimeout(300);
    await page.locator('#fit').click();
    await page.evaluate(() => { document.getElementById('panelExpand').style.visibility = 'hidden'; }); // it lies over the board
    await page.waitForTimeout(700); // longer than the viewport's moving state and the batched redraws
    const shot = (await page.screenshot({ clip: await page.locator('#svgHost').boundingBox() })).toString('base64');
    const plain = await context.newPage();
    const picture = await plain.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
      const whole = canvas(image.width, image.height).getContext('2d');
      whole.drawImage(image, 0, 0);
      const pixels = whole.getImageData(0, 0, image.width, image.height).data;
      let left = Infinity, top = Infinity, right = -1, bottom = -1; // the board is the green part
      for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
        const at = (y * image.width + x) * 4;
        if (pixels[at + 1] <= 70 || pixels[at + 1] <= pixels[at] + 40) continue;
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      const width = right - left + 1, height = bottom - top + 1, scale = Math.min(1, 560 / Math.max(width, height));
      const small = canvas(Math.round(width * scale), Math.round(height * scale)), drawing = small.getContext('2d');
      drawing.imageSmoothingQuality = 'high';
      drawing.drawImage(image, left, top, width, height, 0, 0, small.width, small.height);
      return small.toDataURL('image/jpeg', 0.8).split(',')[1];
    }, shot);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, id + '.jpg'), Buffer.from(picture, 'base64'));
    process.stdout.write(id + '.jpg\n');
  } finally { await context.close(); }
}

(async () => {
  const all = parseRegistry(fs.readFileSync(path.join(root, REGISTRY), 'utf8')).map(({ id }) => id);
  const ids = option('board') ? all.filter(id => id === option('board')) : all;
  if (!ids.length) throw new Error('no such board in ' + REGISTRY);
  const browser = await chromium.launch();
  try { for (const id of ids) await capture(browser, id); } finally { await browser.close(); }
})().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
