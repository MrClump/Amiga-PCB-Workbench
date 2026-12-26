#!/usr/bin/env node
'use strict';
// Takes the ten pictures of the app's features on the website's landing page (issue #268) from the app in this
// working tree, opened from disk in Chromium, and writes them to online-only/features/. Each is a close-up of
// one board with a feature in use, and none of the app's own controls. online-only/online-landing.js shows them
// in turn, with their captions. Run it if one of these boards, or how a feature looks, changes:
//   node scripts/capture_feature_pictures.js [--picture=<name>] [--out=<directory>]
// It needs the development dependencies (npm ci) and Playwright's Chromium. The app itself does not use this
// script. Check every picture by eye before committing it.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { boardContext, waitForApp } = require('../docs/testing/ui_helpers.js');

const root = path.resolve(__dirname, '..');
const option = name => (process.argv.find(argument => argument.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const out = path.resolve(option('out') || path.join(root, 'online-only', 'features'));
const WIDTH = 1040, HEIGHT = 560; // in the picture's own pixels
const VISIBLE = 0.42; // the height of the part that the landing page shows on a wide screen, as a share of the width

// pins: the connections to select, each by a part and the name of one of its pins. trace: one, by its ID.
// frame: the parts the picture is centred on, or 'trace' for the whole selected connection. grow: how much
// wider than them it is. right and down: how far it is moved, as a share of the part shown.
// point: a part and pin that the mouse points at. The page is then half as wide, so that the label can be read.
const PICTURES = {
  trace: { board: 'a500-rev8a', trace: 'LINE321', frame: 'trace', grow: 1.15 },
  several: { board: 'a1200-rev2b', pins: ['U4', 'D16', 'D17', 'D18', 'D19', 'D20', 'D21', 'D22', 'D23'], frame: ['U4'], grow: 1.7, right: -0.12, down: 0.45 },
  pin: { board: 'a600-rev2a', point: ['U1', 'A7'], frame: ['U1'], grow: 1.1, down: 0.24 },
  overlay: { board: 'cd32-rev3', overlay: 0.8, frame: ['U5'], grow: 1.15 },
  inner: { board: 'a4000t-rev4', pins: ['U700', 'A0', 'A1', 'A2', 'EA1', 'A3', 'EA2'], ghosts: 'inner', frame: ['U150'], grow: 2.2, right: -0.1 },
  opposite: { board: 'a2000-rev6a', pins: ['U101', '46', '43', '56', '8', '41', '2'], ghosts: 'opposite', frame: ['U101'], grow: 1.5 },
  black: { board: 'a4000d-rev2', colour: 'black', pins: ['U450', 'D23', 'D22', 'D21', 'D20'], frame: ['U450', 'U211'], grow: 0.85, right: -0.08 },
  white: { board: 'cd32-rev4-1', colour: 'white', pins: ['U1', 'A2', 'A3', 'A4'], frame: ['U1'], grow: 1.35, right: -0.2 },
  underside: { board: 'a2000-eatx-r31', side: 'BOT', pins: ['U100', 'D4', 'D3', 'D2', 'D1', 'D0', 'D15'], frame: ['U100'], grow: 0.6, down: 0.35 },
  value: { board: 'a1200-rev1d1', point: ['R346', 'POS'], frame: ['R346', 'U7'], grow: 0.9, down: 0.32 }
};

// Runs in the app. Sets the scene, and returns where to point the mouse, if anywhere.
/* global PCB_BOARD, vb, selections, ghostInner, ghostOpposite, setSide, selectDot, setOverlayOpacity, stepGhosts, viewBounds, artworkBounds, artworkElement, canonicalLineId, selectionBounds, setViewBox */
function setScene({ scene, width, visible }) {
  const pads = PCB_BOARD.pads, pinName = pad => (String(pad.pinInfo).match(/\((.*)\)/) || [])[1] || '';
  const find = (part, pin) => {
    const pad = pads.find(row => row.name === part && pinName(row) === pin);
    if (!pad) throw new Error(`${part} has no pin called ${pin}`);
    return pad;
  };
  if (scene.side) setSide(scene.side);
  const [part, ...pins] = scene.pins || [];
  const picks = pins.map(pin => find(part, pin));
  if (scene.trace) picks.push(pads.find(row => canonicalLineId(row.traceId) === canonicalLineId(scene.trace)));
  if (picks.length > 1) document.getElementById('multiSelect').click();
  for (const pad of picks) selectDot(pad.id, false, false, true);
  if (scene.ghosts) for (let step = 0; step < 4 && !(scene.ghosts === 'inner' ? ghostInner : ghostOpposite); step++) {
    document.getElementById('showOppositeSide').checked = true;
    stepGhosts();
  }
  if (scene.overlay) setOverlayOpacity(scene.overlay);
  const boxes = scene.frame === 'trace' ? [viewBounds(selectionBounds())]
    : pads.filter(row => scene.frame.includes(row.name)).map(row => artworkElement(row.id)).filter(Boolean).map(element => viewBounds(artworkBounds(element)));
  const left = Math.min(...boxes.map(b => b.x - b.width / 2)), right = Math.max(...boxes.map(b => b.x + b.width / 2));
  const top = Math.min(...boxes.map(b => b.y - b.height / 2)), bottom = Math.max(...boxes.map(b => b.y + b.height / 2));
  const host = document.getElementById('svgHost').getBoundingClientRect(), tall = width * visible;
  const unit = Math.max((right - left) / width, (bottom - top) / tall) * scene.grow; // board units to a pixel
  vb.w = unit * host.width; vb.h = unit * host.height;
  vb.x = (left + right) / 2 + (scene.right || 0) * unit * width - vb.w / 2;
  vb.y = (top + bottom) / 2 + (scene.down || 0) * unit * tall - vb.h / 2;
  setViewBox();
  for (const id of ['panelExpand', 'traceCards']) document.getElementById(id).style.visibility = 'hidden'; // they lie over the board
  if (!scene.point) return null;
  const pad = viewBounds(artworkBounds(artworkElement(find(...scene.point).id)));
  return { x: host.x + (pad.x - vb.x) / unit, y: host.y + (pad.y - vb.y) / unit };
}

async function capture(browser, name) {
  const scene = PICTURES[name], scale = scene.point ? 2 : 1, width = WIDTH / scale, height = HEIGHT / scale;
  const context = await boardContext(browser, { viewport: scene.point ? { width: 760, height: 520 } : { width: 1500, height: 900 }, deviceScaleFactor: scale });
  try {
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href + '?board=' + scene.board);
    await waitForApp(page);
    await page.locator('#panelCollapse').click();
    await page.waitForTimeout(300);
    if (scene.colour) await page.locator('#pcbColour').selectOption(scene.colour);
    const point = await page.evaluate(setScene, { scene, width, visible: VISIBLE });
    await page.waitForTimeout(700); // longer than the viewport's moving state and the batched redraws
    if (point) { await page.mouse.move(point.x - 3, point.y - 3); await page.mouse.move(point.x, point.y); await page.waitForTimeout(700); }
    const host = await page.locator('#svgHost').boundingBox();
    fs.mkdirSync(out, { recursive: true });
    await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 80, clip: { x: host.x + (host.width - width) / 2, y: host.y + (host.height - height) / 2, width, height } });
    process.stdout.write(name + '.jpg\n');
  } finally { await context.close(); }
}

(async () => {
  const names = Object.keys(PICTURES).filter(name => !option('picture') || name === option('picture'));
  if (!names.length) throw new Error('no such picture; choose from ' + Object.keys(PICTURES).join(', '));
  const browser = await chromium.launch();
  const some = async () => { while (names.length) await capture(browser, names.shift()); };
  try { await Promise.all([some(), some()]); } finally { await browser.close(); }
})().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
