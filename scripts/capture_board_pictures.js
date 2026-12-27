#!/usr/bin/env node
'use strict';
// Takes the pictures of the boards that the board menu (issue #293) and the website's landing page (#268)
// show, from the app in this working tree, opened from disk in Chromium. It writes each board in each PCB
// colour to assets/boards/<colour>/<id>.jpg; every board in js/board-registry.js needs all of them. Run it
// for a new board, or when a board's artwork or a PCB colour changes:
//   node scripts/capture_board_pictures.js [--board=<id>] [--out=<directory>]
// Each is the whole top side, cut to the board's edges, at most 560 pixels on its longer side. It needs the
// development dependencies (npm ci) and Playwright's Chromium. The app itself does not use this script.
// Check every picture by eye before committing it. The pictures beside the introduction come from
// scripts/capture_feature_pictures.js.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { boardContext, waitForApp } = require('../docs/testing/ui_helpers.js');
const { parseRegistry, REGISTRY, BOARD_PICTURES, PICTURE_COLOURS } = require('./online_build.js');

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
    // Green first: the board's edges are found by looking for green, and the same cut is used for every colour.
    const shots = [];
    for (const colour of PICTURE_COLOURS) {
      await page.evaluate(name => {
        const input = document.querySelector(`#pcbColour input[value="${name}"]`);
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, colour);
      await page.waitForTimeout(900); // longer than the viewport's moving state and the batched redraws
      shots.push((await page.screenshot({ clip: await page.locator('#svgHost').boundingBox() })).toString('base64'));
    }
    const plain = await context.newPage();
    const pictures = await plain.evaluate(async data => {
      const images = [];
      for (const shot of data) {
        const image = new Image();
        image.src = 'data:image/png;base64,' + shot;
        await image.decode();
        images.push(image);
      }
      const green = images[0];
      const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
      const whole = canvas(green.width, green.height).getContext('2d');
      whole.drawImage(green, 0, 0);
      const pixels = whole.getImageData(0, 0, green.width, green.height).data;
      let left = Infinity, top = Infinity, right = -1, bottom = -1; // the board is the green part
      for (let y = 0; y < green.height; y++) for (let x = 0; x < green.width; x++) {
        const at = (y * green.width + x) * 4;
        if (pixels[at + 1] <= 70 || pixels[at + 1] <= pixels[at] + 40) continue;
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      const width = right - left + 1, height = bottom - top + 1, scale = Math.min(1, 560 / Math.max(width, height));
      return images.map(image => {
        const small = canvas(Math.round(width * scale), Math.round(height * scale)), drawing = small.getContext('2d');
        drawing.imageSmoothingQuality = 'high';
        drawing.drawImage(image, left, top, width, height, 0, 0, small.width, small.height);
        return small.toDataURL('image/jpeg', 0.8).split(',')[1];
      });
    }, shots);
    PICTURE_COLOURS.forEach((colour, index) => {
      fs.mkdirSync(path.join(out, colour), { recursive: true });
      fs.writeFileSync(path.join(out, colour, id + '.jpg'), Buffer.from(pictures[index], 'base64'));
      process.stdout.write(`${colour}/${id}.jpg\n`);
    });
  } finally { await context.close(); }
}

(async () => {
  const all = parseRegistry(fs.readFileSync(path.join(root, REGISTRY), 'utf8')).map(({ id }) => id);
  const ids = option('board') ? all.filter(id => id === option('board')) : all;
  if (!ids.length) throw new Error('no such board in ' + REGISTRY);
  const browser = await chromium.launch();
  try { for (const id of ids) await capture(browser, id); } finally { await browser.close(); }
})().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
