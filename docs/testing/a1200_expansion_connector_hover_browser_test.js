'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium, firefox } = require('playwright');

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

async function testBrowser(name, browserType, base) {
  const browser = await browserType.launch({ headless: true });
  try {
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
        hitRadius: Number(pad.getAttribute('r')),
        screenScale: pad.getScreenCTM()?.a || null,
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
      tooltipVisible: !document.getElementById('padTooltip').hidden
    }));
    if (!result.padHover || !result.netHover) {
      throw new Error(`${name}: Browser hover did not highlight CN15 pin 35. Diagnostic: ` +
        JSON.stringify({ diagnostic, result, pageErrors }));
    }
    if (diagnostic.hitRadius < 8) {
      throw new Error(`${name}: CN15 hit target radius was not enlarged. Diagnostic: ` +
        JSON.stringify(diagnostic));
    }
    // Move six SVG units away from the centre: outside the original 4.59-unit
    // hit circle but inside the new 8-unit target. This verifies the useful
    // finger-area margin rather than only testing a pinpoint centre hit.
    const offset = await pad.evaluate(el => {
      const r = el.getBoundingClientRect();
      const scale = el.getScreenCTM().a;
      return { x: r.left + r.width / 2 + 6 * scale, y: r.top + r.height / 2 };
    });
    await page.mouse.move(offset.x, offset.y);
    await page.waitForTimeout(50);
    const edgeResult = await pad.evaluate(el => ({
      padHover: el.classList.contains('pad-hover'),
      netHover: el.classList.contains('net-hover')
    }));
    if (!edgeResult.padHover || !edgeResult.netHover) {
      throw new Error(`${name}: CN15 hover failed in the enlarged edge area. Result: ` +
        JSON.stringify({ diagnostic, edgeResult, pageErrors }));
    }

    const signalPad = page.locator('#click_TOP_4845');
    await signalPad.hover();
    await page.waitForTimeout(50);
    const signalResult = await signalPad.evaluate(el => ({
      padHover: el.classList.contains('pad-hover'),
      netHover: el.classList.contains('net-hover')
    }));
    if (!signalResult.padHover || !signalResult.netHover) {
      throw new Error(`${name}: Browser hover did not highlight CN15 pin 36. Result: ` +
        JSON.stringify({ signalResult, pageErrors }));
    }

    await context.close();
    return { browser: name, status: 'PASS', groundPin: result, edgeArea: edgeResult, signalPin: signalResult, hitTest: diagnostic, pageErrors };
  } finally {
    await browser.close();
  }
}

(async () => {
  const server = await startServer();
  try {
    const address = server.address();
    const base = `http://127.0.0.1:${address.port}`;
    const results = [];
    results.push(await testBrowser('Chromium', chromium, base));
    results.push(await testBrowser('Firefox', firefox, base));
    console.log(JSON.stringify({ status: 'PASS', tests: results }, null, 2));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
