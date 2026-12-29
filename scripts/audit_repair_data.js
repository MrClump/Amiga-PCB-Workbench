'use strict';
// Measures what each board's data can support for repair projects and continuity tests, and writes
// docs/audits/repair-data/RESULTS.md (issue #281) and js/board-fingerprints.js, which the app loads (issue #282).
// It reads the board packages and changes no board data.
//   node scripts/audit_repair_data.js            every board; a few seconds
//   node scripts/audit_repair_data.js --check    fails if a board breaks the rules, or if either file is out of date
//   node scripts/audit_repair_data.js --json ID  one board, as JSON
//   node scripts/audit_repair_data.js --releases compares component, pad and copper IDs with every release tag. Needs the tags.
const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');
const { loadBoard, readShapes, analyseNet, judge, certainRoute, wholeNet, netsOf } = require('./copper_paths.js');
const { netFingerprint, boardFingerprint } = require('./net_fingerprint.js');
const { partsOf } = require('./app_script.js')('scripts/component_outlines.js', require('./app_script.js')('js/copper-paths.js')).PCBComponentParts;

const root = path.join(__dirname, '..');
// Power, ground and shared nets by their source label, or with more pads than anyone tests one by one.
const SUPPLY = /^(A?GND|D?GND|GROUND|VCC|VDD|VSS|VEE|VIDEO|AUDIO|[+-][A-Z0-9_.]+)$/i, MANY_PADS = 40;
// Component IDs that a source gives to two parts. The parts are told apart by their pads (issue #284). Do not add to this
// for a new board without the owner's agreement: a record of one part must never be shown on the other.
const REPEATED = { 'a2000-rev6a': ['CN203', 'RP603', 'RP604', 'RP900'] };
const VERDICTS = ['certain', 'loop', 'area', 'not drawn'];

// What a test record relies on. These are the parts of the board-data contract in docs/architecture/ARCHITECTURE.md that a
// script can check; each entry says what is wrong and where.
function problems(board) {
  const found = [], say = (what, items) => { if (items.length) found.push(`${what}: ${items.slice(0, 5).join(', ')}${items.length > 5 ? ` and ${items.length - 5} more` : ''}`); };
  const { shapes } = readShapes(board.svg), lines = Object.keys(board.traces), seen = new Set(), twice = [], nets = new Map();
  for (const p of board.pads) { if (seen.has(p.id)) twice.push(p.id); seen.add(p.id); }
  say('Pads with no ID', board.pads.filter(p => typeof p.id !== 'string' || !p.id).map(p => `${p.name} ${p.pinInfo}`));
  say('Pad IDs used more than once', twice);
  say('Pads on a layer that the manifest does not list', board.pads.filter(p => !Object.hasOwn(board.manifest.layerToSide, p.layer)).map(p => `${p.id} (${p.layer})`));
  for (const line of lines) { const net = board.canonicalTraceId(line); if (!nets.has(net)) nets.set(net, new Set()); nets.get(net).add(line); }
  say('Pads whose net has no entry in traces, and that isUnconnectedTrace does not cover', board.pads.filter(p => !p.traceId || !(nets.has(board.canonicalTraceId(p.traceId)) || (board.isUnconnectedTrace && board.isUnconnectedTrace(board.canonicalTraceId(p.traceId))))).map(p => p.id));
  say('Nets whose canonicalTraceId changes when it is asked for again', [...nets.keys()].filter(net => board.canonicalTraceId(net) !== net));
  say('Nets whose relatedTraceIds are not the lines that canonicalTraceId joins', [...nets].filter(([net, own]) => { const related = new Set(board.relatedTraceIds(net)); return related.size !== own.size || [...own].some(l => !related.has(l)); }).map(([net]) => net));
  say('Copper that is listed on a net but is not in the artwork', lines.flatMap(l => board.manifest.geometryFields.filter(f => /Copper|Flash|PadOverlay/.test(f)).flatMap(f => (board.traces[l][f] || []).filter(e => !shapes.has(e)).map(e => `${e} (${l})`))));
  const parts = partsOf(board, shapes), labels = parts.map(p => p.label), known = REPEATED[board.manifest.id] || [];
  say('Components with no ID', board.components.filter(c => typeof c.id !== 'string' || !c.id).map(c => String(c.value || c.type)));
  say('Component IDs used more than once', [...new Set(parts.filter(p => p.repeated && !known.includes(p.id)).map(p => p.id))]);
  say('Components with the same ID whose pads cannot be told apart', parts.filter(p => p.repeated && !p.apart).map(p => p.label));
  say('Component names that are not unique', labels.filter((l, i) => labels.indexOf(l) !== i));
  return found;
}

// How each board's components can be outlined, and which ICs have a name that does not start with U.
function components(board, shapes) {
  const parts = partsOf(board, shapes), withPads = parts.filter(p => p.box), row = new Map(board.components.map(c => [c.id, c]));
  const isIC = p => { const c = row.get(p.id), text = [c.type, c.value]; return text.some(t => /^(IC|PAL)\b|^74[A-Z]*\d|^(16|20|22)[LRV]\d/i.test(t)) || (/^XU\d/.test(p.id) && p.pins >= 8); };
  return { count: parts.length, printed: withPads.filter(p => p.printed).length, padsOnly: withPads.filter(p => !p.printed).length, noPads: parts.filter(p => !p.box).map(p => p.id),
    tooLarge: parts.filter(p => p.tooLarge).map(p => p.label), repeated: parts.filter(p => p.repeated).map(p => ({ label: p.label, pads: p.pads.length, apart: p.apart })),
    ics: parts.filter(p => /^U/.test(p.id) && p.box).length, otherICs: parts.filter(p => !/^U/.test(p.id) && isIC(p)).map(p => `${p.id} (${p.detail && p.detail !== 'null' ? p.detail : p.pins + ' pins'})`) };
}

const lengthOf = links => links.reduce((sum, l) => sum + (l.s ? l.length : 0), 0);
function measure(id) {
  const board = loadBoard(id), prints = [], left = { nets: 0, length: 0, of: 0 }, signal = { nets: 0, allCertain: 0, pairs: 0, partial: 0, certain: 0, loop: 0, area: 0, 'not drawn': 0 }, supply = { nets: 0 };
  const undrawn = [], faults = new Set(), { shapes } = readShapes(board.svg);
  for (const net of netsOf(board)) {
    for (const f of net.faults) faults.add(f);
    const pins = new Set(net.terminals.map(t => t.key)), label = board.signalName(net.terminals[0].pad);
    prints.push(netFingerprint(net));
    if (net.ground || pins.size > MANY_PADS || SUPPLY.test(label)) { supply.nets++; continue; }
    const graph = analyseNet(net), all0 = lengthOf(graph.graph), shown = lengthOf(wholeNet(graph).links);
    left.of += all0; if (all0 - shown > 1) { left.nets++; left.length += all0 - shown; }
    const keys = [...pins], groups = new Set(keys.map(k => graph.any(graph.pins.get(k))));
    let all = true; signal.nets++;
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const verdict = judge(graph, keys[i], keys[j]); signal.pairs++; signal[verdict]++;
      if (verdict !== 'certain') all = false; else if (certainRoute(graph, keys[i], keys[j]).partial) signal.partial++;
    }
    if (all) signal.allCertain++;
    if (groups.size > 1) undrawn.push({ net: net.id, label, pads: keys.length, pieces: groups.size });
  }
  return { id, name: board.manifest.name + ' ' + board.manifest.revision, signal, supply, undrawn, left, faults: [...faults].sort(), components: components(board, shapes),
    problems: problems(board), pads: board.pads.length, noArtwork: board.pads.filter(p => !shapes.has(p.id)).length, nets: prints.length, fingerprint: boardFingerprint(prints) };
}

function compareReleases(ids) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const describe = board => {
    const pads = new Map(), copper = new Set(), place = new Map();
    for (const [, text] of board.svg.matchAll(/<(?:circle|rect)\b([^>]*)>/g)) {
      const n = name => (new RegExp('(?:^|\\s)' + name + '="([^"]*)"').exec(text) || [])[1];
      if (n('id')) place.set(n('id'), [n('cx') || n('x'), n('cy') || n('y')].map(v => Number(v).toFixed(1)).join());
    }
    for (const p of board.pads) pads.set(p.id, { pin: p.name + '|' + p.pinInfo, net: board.canonicalTraceId(p.traceId), at: place.get(p.id) });
    for (const row of Object.values(board.traces)) for (const f of board.manifest.geometryFields) if (/Copper/.test(f)) for (const e of row[f] || []) copper.add(e);
    const print = new Map(); for (const net of netsOf(board)) { const f = netFingerprint(net); for (const pad of net.padIds) print.set(pad, f); }
    const parts = new Map(); for (const p of board.pads) if (p.name) { if (!parts.has(p.name)) parts.set(p.name, new Set()); parts.get(p.name).add(p.id); }
    return { pads, copper, print, ids: new Set(board.components.map(c => c.id)), parts };
  };
  for (const id of ids) {
    const now = describe(loadBoard(id)), seen = new Set();
    for (const tag of git('tag', '--sort=v:refname').trim().split('\n')) {
      let tree; try { tree = git('rev-parse', `${tag}:data/${id}`).trim(); } catch { continue; }
      if (seen.has(tree)) continue; seen.add(tree);
      let old; try { old = describe(loadBoard(id, file => git('show', `${tag}:data/${id}/${file}`))); } catch { console.log(`${id} ${tag}: an older package format, not compared`); continue; }
      const count = { gone: 0, renamed: 0, moved: 0, otherNet: 0 };
      for (const [pad, was] of old.pads) { const is = now.pads.get(pad); if (!is) { count.gone++; continue; } if (is.pin !== was.pin) count.renamed++; if (is.at !== was.at) count.moved++; if (is.net !== was.net) count.otherNet++; }
      const lost = [...old.ids].filter(c => !now.ids.has(c)), reused = [...old.ids].filter(c => now.ids.has(c) && old.parts.has(c) && now.parts.has(c) && ![...old.parts.get(c)].some(p => now.parts.get(c).has(p)));
      const copperGone = [...old.copper].filter(e => !now.copper.has(e)).length;
      console.log(`${id} ${tag}: ${old.ids.size} component IDs, ${lost.length} gone${lost.length ? ` (${lost.slice(0, 5).join(', ')})` : ''}, ${reused.length} on other pads; ${old.pads.size} pads, ${count.gone} gone, ${count.renamed} renamed, ${count.moved} moved, ${count.otherNet} on a net with another ID; ${old.copper.size} copper shapes, ${copperGone} gone, ${now.copper.size} now; ${new Set([...old.print].filter(([pad, f]) => now.print.get(pad) !== f).map(([, f]) => f)).size} of ${new Set(old.print.values()).size} nets with another fingerprint`);
    }
  }
}

const percent = (n, of) => of ? (n === of ? '100%' : Math.min(99.9, 100 * n / of).toFixed(1) + '%') : '—';
const number = n => n.toLocaleString('en-GB');
function report(results) {
  const text = `# Copper paths on each board: results

Generated by \`scripts/audit_repair_data.js\` for issue [#281](https://github.com/MrClump/Amiga-PCB-Workbench/issues/281). Do not edit by hand: re-run the script. What the results mean, and the rule they lead to, is in the [audit](README.md).

> These results describe the drawn copper in the board data. They are not proof of physical continuity or of a fault.

## Signal nets

Every pair of component pads on the same net, leaving out power, ground, audio and video ground, and nets of more than ${MANY_PADS} pads.

| Board | Signal nets | Nets where every pair is certain | Pairs | Certain | Loop | Not drawn | Certain, but using part of a track |
| --- | --- | --- | --- | --- | --- | --- | --- |
${results.map(({ name, signal: s }) => `| ${name} | ${number(s.nets)} | ${percent(s.allCertain, s.nets)} | ${number(s.pairs)} | ${percent(s.certain, s.pairs)} | ${percent(s.loop, s.pairs) } | ${percent(s['not drawn'], s.pairs)} | ${percent(s.partial, s.certain)} |`).join('\n')}

- **Certain:** the drawn copper joins the two pads by one route, with no other.
- **Loop:** it joins them by two or more routes.
- **Not drawn:** some of the way has no copper in the data.
- A filled copper area is a fourth case. ${results.every(r => !r.signal.area) ? 'No signal net on any board depends on one.' : results.filter(r => r.signal.area).map(r => `${r.name}: ${r.signal.area} pairs`).join('; ') + '.'}
- The last column is the share of certain routes that use only part of at least one track, because the track carries on past the pad or the branch.

## Signal nets with a gap in the drawn copper

${results.map(r => `**${r.name}:** ${r.undrawn.length ? r.undrawn.length + ' — ' + r.undrawn.slice(0, 12).map(u => `${u.net} (\`${u.label}\`, ${u.pads} pads in ${u.pieces} pieces)`).join(', ') + (r.undrawn.length > 12 ? `, and ${r.undrawn.length - 12} more` : '') : 'none'}.`).join('\n\n')}

## Copper that a whole net leaves out

When a whole net is recorded as tested, only copper that reaches one of its pads turns green. This is how much of the drawn track on signal nets does not, by length. It comes from shapes that the source lists on more than one net.

| Board | Nets | Share of track left out |
| --- | --- | --- |
${results.map(({ name, left }) => `| ${name} | ${number(left.nets)} | ${left.nets ? percent(left.length, left.of) : 'none'} |`).join('\n')}

## Fingerprints

If a board's fingerprint differs from the last release, some of its nets have changed, and users' tests on those nets will ask to be done again. \`node scripts/audit_repair_data.js --releases ID\` says how many.

| Board | Pad records | Without artwork | Nets with 2 or more pads | Fingerprint |
| --- | --- | --- | --- | --- |
${results.map(r => `| ${r.name} | ${number(r.pads)} | ${r.noArtwork || 'none'} | ${number(r.nets)} | \`${r.fingerprint}\` |`).join('\n')}

## Components

The area to outline for a component is the one that its pads cover, widened to the outline printed on the board where one goes round that component and no other (issue [#284](https://github.com/MrClump/Amiga-PCB-Workbench/issues/284)). The others use their pads alone, which is reported, not failed. On most of them, the print lies between the pads.

| Board | Components | With a printed outline | Pads alone | No pads | ICs |
| --- | --- | --- | --- | --- | --- |
${results.map(({ name, components: c }) => `| ${name} | ${number(c.count)} | ${number(c.printed)} (${percent(c.printed, c.count)}) | ${number(c.padsOnly)} | ${c.noPads.length || 'none'} | ${c.ics} |`).join('\n')}

ICs are the components with pads whose names start with U. Boards use a few of these names for other parts, such as clock oscillators.

**No pads,** so they cannot be outlined: ${results.filter(r => r.components.noPads.length).map(r => `${r.name}: ${r.components.noPads.map(p => '`' + p + '`').join(', ')}`).join('; ')}.

**Print set aside,** because it is far larger than the component's pads: ${results.filter(r => r.components.tooLarge.length).map(r => `${r.name}: ${r.components.tooLarge.join(', ')}`).join('; ') || 'none'}.

**ICs with a name that does not start with U:** ${results.filter(r => r.components.otherICs.length).map(r => `${r.name}: ${r.components.otherICs.join(', ')}`).join('; ') || 'none'}.

**IDs that the source gives to two components:**

${results.flatMap(r => r.components.repeated.map(p => `- ${r.name}: ${p.label}, ${p.pads} pad records, told apart by ${p.apart === 'value' ? 'the value that each pad gives' : p.apart === 'place' ? 'where the pads are, because both have the same value' : 'nothing in the data'}.`)).join('\n') || 'None.'}

## Paths that are malformed in the source

${results.filter(r => r.faults.length).map(r => `**${r.name}:** ${r.faults.map(f => '`' + f + '`').join(', ')}. A browser draws nothing for them.`).join('\n\n') || 'None.'}
`;
  return text;
}

const fingerprints = results => `// A short text that stands for each board's pads, nets and copper. A repair project keeps that of its board, so that a
// later version of the app can tell whether the board's data has changed since (issue #282).
// Generated by scripts/audit_repair_data.js. Do not edit by hand: re-run the script. The core tests check it.
window.PCB_BOARD_FINGERPRINTS = Object.freeze({
${results.map(r => `  '${r.id}': '${r.fingerprint}'`).join(',\n')}
});
`;

const boards = () => { const c = { window: {} }; require('vm').runInNewContext(fs.readFileSync(path.join(root, 'js/board-registry.js'), 'utf8'), c); return c.window.PCB_BOARD_REGISTRY.map(b => b.id); };
if (require.main === module) {
  const [option, id] = process.argv.slice(2);
  if (option === '--json') process.stdout.write(JSON.stringify(measure(id)));
  else if (option === '--releases') compareReleases(id ? [id] : boards());
  else {
    // One process for each board, at most four at a time.
    const ids = boards(), results = new Map(), waiting = [...ids];
    const finish = () => {
      const all = ids.map(i => results.get(i)), broken = all.flatMap(r => r.problems.map(p => `${r.id}: ${p}`));
      const files = { 'docs/audits/repair-data/RESULTS.md': report(all), 'js/board-fingerprints.js': fingerprints(all) };
      for (const line of broken) console.error('FAIL ' + line);
      if (broken.length) { console.error('Repair records cannot rely on this data. See "Repair data checks" in docs/development/ADDING_A_BOARD.md.'); process.exitCode = 1; }
      for (const [name, text] of Object.entries(files)) {
        const file = path.join(root, name);
        if (option !== '--check') { fs.writeFileSync(file, text); console.log('Wrote ' + name); continue; }
        if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) { console.error(`FAIL ${name} is out of date. If the board data was meant to change, run node scripts/audit_repair_data.js and look at what differs: users' tests on nets that changed will ask to be done again.`); process.exitCode = 1; }
      }
      if (option === '--check' && !process.exitCode) console.log(`PASS ${ids.length} boards: components, pads, nets and copper fit the rules for repair records, and RESULTS.md and js/board-fingerprints.js are up to date`);
    };
    const next = () => { const b = waiting.shift(); if (!b) return; execFile(process.execPath, [__filename, '--json', b], { maxBuffer: 1 << 26 }, (error, out) => { if (error) { console.error(error.message); process.exit(1); } results.set(b, JSON.parse(out)); if (results.size === ids.length) finish(); next(); }); };
    for (let i = 0; i < 4; i++) next();
  }
}
module.exports = { measure, problems };
