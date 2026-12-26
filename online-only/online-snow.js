// ONLINE-ONLY. A seasonal effect: pixel snow in the blank areas round the board, from 20 December to
// 4 January each year. ?snow in the address turns it on at any time; &snowspeed=10 makes it settle faster.
// The board's rectangle is cut out of the snow, so it is never over the board. While the whole board is in
// view, snow settles on its top edge and at the foot of the viewer, until the board is moved.
// Only with Accelerated rendering, and never when the visitor's system asks for reduced motion.
// Depends on: window.PCB_ENVIRONMENT (js/environment.js), window.matchMedia, and in index.html the #status
// and #svgHost elements. From js/loupe.js, once it has started: `renderer` and its viewChanged(), `svg`, `vb`,
// `side`, viewScale(), readBoardViewBox() and BENCHMARK. Nothing in the core depends on this file.
(function () {
  'use strict';
  if (window.PCB_ENVIRONMENT !== 'ONLINE') return;
  // The first and last day, both included, by the visitor's own clock, and the first year it starts in.
  const FIRST = { month: 12, day: 20 }, LAST = { month: 1, day: 4 }, FIRST_YEAR = 2027;
  const PIXEL = 2;            // size of a snow pixel, and width of a column of settled snow, in CSS pixels
  const DEEPEST = 30;         // deepest settled snow, in CSS pixels
  const ZOOMED_OUT = 1.15;    // settles only while the board is no larger than this times its fitted size
  const AREA_PER_FLAKE = 4200, MOST_FLAKES = 320, MOST_CLUMPS = 500;

  function inSeason(date) {
    const month = date.getMonth() + 1, day = date.getDate(), year = date.getFullYear();
    if (month === FIRST.month && day >= FIRST.day) return year >= FIRST_YEAR;
    return month === LAST.month && day <= LAST.day && year > FIRST_YEAR;
  }
  const query = new URLSearchParams(window.location.search);
  if (!query.has('snow') && !inSeason(new Date())) return;
  const stillness = window.matchMedia('(prefers-reduced-motion: reduce)');
  const speed = Math.max(1, Math.min(100, Number(query.get('snowspeed')) || 1));
  const rand = (a, b) => a + Math.random() * (b - a);

  function start() {
    // Without Accelerated rendering there is no renderer. The benchmark is left alone.
    if (!renderer || BENCHMARK || stillness.matches) return;
    const drawing = renderer, viewChanged = drawing.viewChanged, host = document.getElementById('svgHost');
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
    if (!c) return;
    canvas.id = 'snow';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated';
    // Above the board's canvas, and under the transparent <svg> that receives the pointer.
    host.insertBefore(canvas, svg);

    const fit = readBoardViewBox();
    let width = 0, height = 0, ratio = 1, board = null, key = '', last = 0, time = 0, frame = 0, skip = false;
    let flakes = [], clumps = [], roof = new Float32Array(1), ground = new Float32Array(1);

    function stop() {
      cancelAnimationFrame(frame);
      canvas.remove();
      drawing.viewChanged = viewChanged;
    }
    // Snow must never get in the way: after any error it is taken away and the application goes on.
    const guard = run => (...args) => {
      try { run(...args); } catch (error) { console.warn('The snow has stopped.', error); stop(); }
    };

    // The board on the screen, in CSS pixels.
    function boardNow() {
      const k = viewScale(vb, { width, height });
      return { x: (width - vb.w * k) / 2 + (fit.x - vb.x) * k, y: (height - vb.h * k) / 2 + (fit.y - vb.y) * k, w: fit.w * k, h: fit.h * k, k };
    }
    const share = (from, length, limit) => Math.max(0, Math.min(limit, from + length) - Math.max(0, from));
    const hasBlank = () => width * height - share(board.x, board.w, width) * share(board.y, board.h, height) >= 1;
    const zoomedOut = () => board.k <= viewScale(fit, { width, height }) * ZOOMED_OUT;

    function newFlake(anywhere) {
      const near = Math.random(), size = 1 + near * near * 3.2;
      return {
        x: rand(-30, width + 30), y: anywhere ? rand(-20, height) : rand(-40, -6), size, fall: 22 + size * 13 + rand(-5, 8),
        sway: rand(4, 16), phase: rand(0, 7), rate: rand(.4, 1.1), behind: Math.random() < .4,
        colour: near < .35 ? '#8494a8' : near < .7 ? '#c0cddc' : '#ffffff'
      };
    }
    // Snow that had settled falls away.
    function shake() {
      const drop = (pile, left, base) => {
        for (let i = 0; i < pile.length; i += 2) for (let y = 1; y < pile[i] && clumps.length < MOST_CLUMPS; y += 5) {
          clumps.push({ x: left + i * PIXEL + rand(-2, 2), y: base - y, vx: rand(-38, 38), vy: rand(-75, 5), life: 1.8 });
        }
      };
      if (board) { drop(roof, board.x, board.y); drop(ground, 0, height); }
      roof.fill(0); ground.fill(0);
    }
    // Notices a new viewer size, and any movement of the board.
    function look() {
      const w = host.clientWidth, h = host.clientHeight, density = window.devicePixelRatio || 1;
      if (w !== width || h !== height || density !== ratio) {
        const first = !board;
        if (!first) shake();
        width = w; height = h; ratio = density;
        canvas.width = Math.round(w * density); canvas.height = Math.round(h * density);
        ground = new Float32Array(Math.ceil(w / PIXEL) + 1);
        const wanted = Math.min(MOST_FLAKES, Math.round(w * h / AREA_PER_FLAKE));
        flakes.length = Math.min(flakes.length, wanted);
        while (flakes.length < wanted) flakes.push(newFlake(true));
      }
      const now = boardNow(), seen = [now.x.toFixed(1), now.y.toFixed(1), now.w.toFixed(1), side].join();
      if (seen === key) return;
      if (key) shake();
      key = seen; board = now;
      // A board zoomed far in is wider than anything that can settle on it.
      roof = new Float32Array(zoomedOut() ? Math.floor(board.w / PIXEL) + 1 : 1);
    }

    function settle(pile, at, size, deepest) {
      const middle = at / PIXEL, reach = 12 + size * 4.5, amount = size * size * 2 * speed / PIXEL;
      const from = Math.max(0, Math.floor(middle - reach)), to = Math.min(pile.length - 1, Math.ceil(middle + reach));
      const part = i => Math.max(0, 1 - Math.abs(i - middle) / reach);
      let total = 0;
      for (let i = from; i <= to; i++) total += part(i);
      if (total) for (let i = from; i <= to; i++) pile[i] = Math.min(deepest, pile[i] + amount * part(i) / total * (1 - pile[i] / deepest * .7));
    }
    // Steep snow slides sideways, and off the ends of the board.
    function slide(pile, open) {
      const steep = .25;
      for (let i = 1; i < pile.length; i++) {
        const d = pile[i] - pile[i - 1];
        if (Math.abs(d) > steep) { const move = (Math.abs(d) - steep) * .25 * Math.sign(d); pile[i] -= move; pile[i - 1] += move; }
      }
      if (open) for (const end of [0, pile.length - 1]) pile[end] = Math.min(pile[end], 2);
    }
    const depthAt = (pile, x) => pile[Math.max(0, Math.min(pile.length - 1, Math.floor(x / PIXEL)))];
    function step(seconds) {
      time += seconds;
      const wind = Math.sin(time * .13) * 9 + Math.sin(time * .31 + 2) * 5, settles = zoomedOut();
      flakes.forEach((f, i) => {
        const before = f.y;
        f.y += f.fall * seconds;
        f.x += (wind * (.4 + f.size * .25) + Math.cos(time * f.rate + f.phase) * f.sway) * seconds;
        if (f.x < -35) f.x += width + 70; else if (f.x > width + 35) f.x -= width + 70;
        const across = f.x - board.x;
        // Some flakes pass behind the board. The others land on its top edge.
        if (!f.behind && board.y > 4 && across >= 0 && across <= board.w && before <= board.y && f.y >= board.y - depthAt(roof, across)) {
          if (settles) settle(roof, across, f.size, Math.min(DEEPEST, board.y * .6));
          flakes[i] = newFlake(false);
        } else if (f.y >= height - depthAt(ground, f.x)) {
          if (settles) settle(ground, f.x, f.size, DEEPEST);
          flakes[i] = newFlake(false);
        }
      });
      for (const p of clumps) { p.vy += 330 * seconds; p.x += p.vx * seconds; p.y += p.vy * seconds; p.life -= seconds; }
      clumps = clumps.filter(p => p.life > 0 && p.y < height + 10);
      for (let i = 0; i < 3; i++) { slide(roof, true); slide(ground, false); }
    }

    const clear = () => c.clearRect(0, 0, canvas.width, canvas.height);
    // Drawn in the screen's own pixels, to stay sharp. `size` is a snow pixel, a whole number of them.
    function draw() {
      clear();
      if (!hasBlank()) return;
      const size = Math.max(1, Math.round(PIXEL * ratio));
      const x = Math.floor(board.x * ratio), y = Math.floor(board.y * ratio);
      const right = Math.ceil((board.x + board.w) * ratio), bottom = Math.ceil((board.y + board.h) * ratio);
      const pixel = p => c.fillRect(Math.floor(p.x * ratio / size) * size, Math.floor(p.y * ratio / size) * size, size, size);
      const drawPile = (pile, left, base) => pile.forEach((depth, i) => {
        const h = Math.round(depth * ratio / size) * size, from = Math.round((left + i * PIXEL) * ratio);
        if (h > 0) c.fillRect(from, base - h, Math.round((left + (i + 1) * PIXEL) * ratio) - from, h);
      });
      c.save();
      c.beginPath(); c.rect(0, 0, canvas.width, canvas.height); c.rect(x, y, right - x, bottom - y); c.clip('evenodd');
      for (const f of flakes) { c.fillStyle = f.colour; pixel(f); }
      c.fillStyle = '#ffffff';
      drawPile(roof, board.x, y); drawPile(ground, 0, canvas.height);
      clumps.forEach(pixel);
      c.restore();
    }

    const tick = guard(now => {
      // The renderer is replaced by null if Canvas drawing fails later on.
      if (renderer !== drawing || stillness.matches) { stop(); return; }
      frame = requestAnimationFrame(tick);
      if (skip) { skip = false; return; }
      look();
      const seconds = Math.min(.05, (now - last) / 1000);
      last = now;
      if (hasBlank()) step(seconds);
      draw();
    });
    // The cut-out must move with the board. While it is moved, the renderer moves its picture at once. After a
    // jump, such as Fit, it draws the board in the next frame, so the snow waits for that.
    const follow = guard(() => {
      look();
      if (svg.classList.contains('viewport-moving')) draw(); else { clear(); skip = true; }
    });
    look();
    drawing.viewChanged = (...args) => { const result = viewChanged(...args); if (canvas.isConnected) follow(); return result; };
    frame = requestAnimationFrame(tick);
  }

  // js/loupe.js clears or replaces the text of #status when it has started, and by then has chosen how to
  // draw the board. If the application fails to start there is no #pcbSvg, and no snow.
  const status = document.getElementById('status');
  if (!status) return;
  const started = () => document.getElementById('pcbSvg') && status.textContent !== 'Loading board data…';
  const run = () => { try { start(); } catch (error) { console.warn('The snow could not start.', error); document.getElementById('snow')?.remove(); } };
  if (started()) { run(); return; }
  const observer = new MutationObserver(() => { if (started()) { observer.disconnect(); run(); } });
  observer.observe(status, { childList: true, characterData: true, subtree: true });
})();
