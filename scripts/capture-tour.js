#!/usr/bin/env node
// Issue #322: plays a chapter of the walkthrough in headless Chromium and saves what the slide viewer
// (js/walkthrough.js) needs: a picture at each pause of the demo, with where the ring and the card were.
// Usage: node scripts/capture-tour.js [chapter]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const chapter = Number(process.argv[2]) || 1;
const size = {width: 1366, height: 768};
const scale = 1.5;
const quality = 0.75;
const settle = 900; // Real time for the board to be drawn and the card to find its place.
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'tour-slides', `chapter-${chapter}`);
// Added to the app before its own scripts: the app itself does not load the player (issue #353).
const player = {path: path.join(root, 'tour-player', 'tour.js')};

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: size, deviceScaleFactor: scale});
    await page.addInitScript(player);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (/Tour .*failed/.test(message.text())) errors.push(message.text()); });
    await page.addInitScript(() => {
      window.PCBTourShot = (ms, press) => new Promise(done => { window.tourPause = {ms, press, done}; });
    });
    const converter = await browser.newPage();
    fs.rmSync(out, {recursive: true, force: true});
    fs.mkdirSync(out, {recursive: true});
    const saved = new Map();
    async function picture() {
      // Set on the elements: the app's content policy refuses an added stylesheet.
      const hide = hidden => page.evaluate(hidden => {
        for (const el of document.querySelectorAll('.tour-card,.tour-ring')) {
          el.style.transition = hidden ? 'none' : '';
          el.style.visibility = hidden ? 'hidden' : '';
        }
      }, hidden);
      await hide(true);
      const png = await page.screenshot();
      await hide(false);
      const key = crypto.createHash('sha1').update(png).digest('hex');
      if (!saved.has(key)) {
        const webp = await converter.evaluate(async ({data, quality}) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          canvas.getContext('2d').drawImage(image, 0, 0);
          return canvas.toDataURL('image/webp', quality).split(',')[1];
        }, {data: png.toString('base64'), quality});
        const name = `${String(saved.size + 1).padStart(3, '0')}.webp`;
        fs.writeFileSync(path.join(out, name), Buffer.from(webp, 'base64'));
        saved.set(key, name);
      }
      return `chapter-${chapter}/${saved.get(key)}`;
    }
    const state = () => page.evaluate(() => {
      const text = selector => document.querySelector(selector)?.textContent || '';
      const card = document.querySelector('.tour-card');
      const ring = document.querySelector('.tour-ring');
      const px = value => Math.round(parseFloat(value));
      return {
        ring: ring.hidden ? null : {x: px(ring.style.left), y: px(ring.style.top), w: px(ring.style.width), h: px(ring.style.height)},
        card: {x: px(card.style.left), y: px(card.style.top), w: px(card.style.width)},
        kicker: text('.tour-card small'), title: text('.tour-card h2'), words: text('.tour-card p')
      };
    });

    async function closeUp({from, clip}) {
      // Sharp enough to fill the slide.
      const near = await browser.newPage({viewport: size, deviceScaleFactor: size.width * scale / clip.width});
      await near.addInitScript(player);
      await near.addInitScript(() => { window.PCBTourShot = (ms, press) => new Promise(done => { window.tourPause = {ms, press, done}; }); });
      await near.goto(`${pathToFileURL(path.join(root, 'index.html')).href}?board=a600-rev2a&tour=${from}`);
      // The chapter's first pause: its records are in place.
      await near.waitForFunction(() => window.tourPause && !document.querySelector('.tour-card p').textContent.startsWith('Setting up'), null, {timeout: 60000});
      await near.evaluate(() => {
        const verified = document.getElementById('showVerified');
        if (verified.checked) verified.click();
        document.getElementById('projectTab').click();
        for (const el of document.querySelectorAll('.tour-card,.tour-ring')) el.style.visibility = 'hidden';
      });
      await near.waitForTimeout(settle);
      const png = await near.screenshot({clip});
      await near.close();
      const webp = await converter.evaluate(async ({data, quality}) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas.toDataURL('image/webp', quality).split(',')[1];
      }, {data: png.toString('base64'), quality});
      fs.writeFileSync(path.join(out, 'poster.webp'), Buffer.from(webp, 'base64'));
      return `chapter-${chapter}/poster.webp`;
    }

    await page.goto(`${pathToFileURL(path.join(root, 'index.html')).href}?board=a600-rev2a&tour=${chapter}`);
    const steps = [];
    let frames = [];
    // The step's caption is what the card says first; later cards of the step have words of their own.
    let caption = null;
    let said = null;
    let parts = 0;
    for (;;) {
      const next = await (await page.waitForFunction(() => {
        // Not while the card says that the demo is being set up.
        if (document.querySelector('.tour-card p')?.textContent.startsWith('Setting up')) return null;
        if (window.tourPause) return {ms: window.tourPause.ms, press: window.tourPause.press};
        const forward = document.querySelector('.tour-card button.is-main');
        if (forward && !forward.disabled) return {stepEnd: true};
        if (document.querySelector('.tour-card h2')?.textContent === 'End of the demo') return {end: true};
        return null;
      }, null, {timeout: 60000})).jsonValue();
      if (next.end) break;
      await page.waitForTimeout(settle);
      const now = await state();
      const image = await picture();
      if (caption === null) caption = said = now.words;
      const frame = {image, ring: now.ring};
      if (now.words !== said) {
        said = now.words;
        if (said !== caption) frame.say = ++parts;
      }
      if (now.words !== caption) frame.words = now.words;
      if (next.stepEnd) {
        // How the step is left, held until Forward.
        frames.push({...frame, hold: 0});
        steps.push({kicker: now.kicker, title: now.title, words: caption, card: now.card, frames});
        frames = [];
        caption = said = null;
        parts = 0;
        await page.evaluate(() => document.querySelector('.tour-card button.is-main').click());
        continue;
      }
      frames.push({...frame, card: now.card, hold: next.ms, ...(next.press && {press: true})});
      await page.evaluate(() => { const pause = window.tourPause; window.tourPause = null; pause.done(); });
    }
    if (errors.length) throw new Error(`The demo reported: ${errors.join('; ')}`);
    // The chapter names the picture that stands for it, as [step, picture of the step], -1 for the step's last.
    // Or as {from, clip}: a close-up of the Project tab with the made-up records that chapter `from` sets up.
    const chosen = await page.evaluate(() => window.PCBTourChapter.poster);
    let poster;
    if (Array.isArray(chosen)) {
      const [step, at] = chosen;
      poster = steps[step - 1].frames.at(at < 0 ? at : at - 1).image;
    } else poster = await closeUp(chosen);
    const data = {chapter, size, poster, steps};
    fs.writeFileSync(path.join(root, 'tour-slides', `chapter-${chapter}.js`), `window.PCBSlides=${JSON.stringify(data)};\n`);
    const bytes = [...saved.values()].reduce((sum, name) => sum + fs.statSync(path.join(out, name)).size, 0);
    console.log(`${steps.length} steps, ${steps.reduce((n, s) => n + s.frames.length, 0)} frames, ${saved.size} pictures, ${(bytes / 1048576).toFixed(2)} MB`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
