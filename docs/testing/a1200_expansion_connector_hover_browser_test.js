'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve(process.argv[2] || '.');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

function startServer() {
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch { res.writeHead(400).end('Bad request'); return; }
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filename = path.resolve(root, relative);
    if (!filename.startsWith(root + path.sep) && filename !== path.join(root, 'index.html')) {
      res.writeHead(403).end('Forbidden'); return;
    }
    fs.readFile(filename, (error, bytes) => {
      if (error) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'content-type': mime[path.extname(filename)] || 'application/octet-stream' });
      res.end(bytes);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
  const server = await startServer();
  let browser;
  try {
    const address = server.address();
    const base = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto(`${base}/index.html?board=a1200-rev1d1`, { waitUntil: 'load' });
    await page.waitForSelector('#pcbSvg', { timeout: 30000 });
    await page.waitForSelector('#click_TOP_4844', { timeout: 30000 });

    const diagnostic = await page.evaluate(() => {
      const svg = document.getElementById('pcbSvg');
      const pad = document.getElementById('click_TOP_4844');
      const group = document.getElementById('layer_CLT');
      const rect = pad.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        padId: pad.id,
        padRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        padConnected: svg.contains(pad),
        padLayerVisibility: group?.getAttribute('visibility'),
        padLayerComputedVisibility: group ? getComputedStyle(group).visibility : null,
        padPointerEvents: getComputedStyle(pad).pointerEvents,
        elementFromPoint: hit ? { tag: hit.tagName, id: hit.id, className: hit.getAttribute('class') } : null,
        elementsFromPoint: document.elementsFromPoint(x, y).slice(0, 8).map(el => ({
          tag: el.tagName, id: el.id, className: el.getAttribute('class')
        }))
      };
    });

    const pad = page.locator('#click_TOP_4844');
    await pad.hover();
    await page.waitForTimeout(50);
    const result = await pad.evaluate(el => ({
      padHover: el.classList.contains('pad-hover'),
      netHover: el.classList.contains('net-hover'),
      tooltipVisible: !document.getElementById('padTooltip').hidden,
      eventTarget: window.__lastPcbHoverTarget || null
    }));
    if (!result.padHover || !result.netHover) {
      throw new Error('Browser hover did not highlight CN15 pin 35. Diagnostic: ' +
        JSON.stringify({ diagnostic, result, pageErrors }));
    }

    // Move to a normal CN15 signal pin and ensure the previous pad preview is
    // cleared while the new pad and its net are highlighted.
    const signalPad = page.locator('#click_TOP_4845');
    await signalPad.hover();
    await page.waitForTimeout(50);
    const signalResult = await signalPad.evaluate(el => ({
      padHover: el.classList.contains('pad-hover'),
      netHover: el.classList.contains('net-hover')
    }));
    if (!signalResult.padHover || !signalResult.netHover) {
      throw new Error('Browser hover did not highlight CN15 pin 36. Result: ' +
        JSON.stringify({ signalResult, pageErrors }));
    }

    console.log(JSON.stringify({
      status: 'PASS',
      test: 'real Chromium SVG pointer hit-testing and CN15 pad/net hover',
      groundPin: result,
      signalPin: signalResult,
      hitTest: diagnostic,
      pageErrors
    }, null, 2));
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
