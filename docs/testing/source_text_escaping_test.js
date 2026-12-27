'use strict';
// Issue #129: source-derived text is escaped before it is inserted into the page as HTML.
// Covers the board adapters' traceWarnings (F1) and the data-quality reports (F2). Simulated DOM,
// no browser: board packages run in a Node VM and the generated HTML is scanned for tags.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(process.argv[2] || '.');
const BOARDS = ['a600-rev2a', 'a1200-rev1d1', 'a1200-rev2b', 'cd32-rev3', 'cd32-rev4-1', 'a500-rev8a', 'a2000-rev6a', 'a2000-eatx-r31', 'a4000d-rev2', 'a4000t-rev4', 'reamiga-4000cr'];
const PACKAGE_FILES = ['board.js', 'pads.js', 'traces.js', 'components.js', 'qa.js', 'adapter.js'];
let checks = 0;
function assert(ok, message) { checks++; if (!ok) throw new Error(message); }

// Markup in a source value. No single quote, so the payload can replace a token inside either a
// JSON string or a single-quoted JavaScript string.
const payload = field => `<img src=x onerror=alert(1) data-field="${field}">&`;
const escaped = field => `&lt;img src=x onerror=alert(1) data-field=&quot;${field}&quot;&gt;&amp;`;
const inJson = field => JSON.stringify(payload(field));
const inString = field => JSON.stringify(payload(field)).slice(1, -1);
const tagsIn = html => new Set(Array.from(String(html).matchAll(/<\s*\/?\s*([a-zA-Z][\w:-]*)/g), m => m[1].toLowerCase()));

function readPackage(id) {
  return Object.fromEntries(PACKAGE_FILES.map(f => [f, fs.readFileSync(path.join(root, 'data', id, f), 'utf8')]));
}
function loadBoard(id, sources) {
  const context = vm.createContext({ window: {} });
  for (const f of PACKAGE_FILES) vm.runInContext(sources[f], context, { filename: `data/${id}/${f}` });
  return context.window.PCB_BOARD;
}
// Every trace the viewer can select: canonical traces, pad traces and the pads' source lines.
function allWarnings(board) {
  const ids = new Set([...Object.keys(board.traces), ...board.pads.map(p => p.traceId), ...board.pads.map(p => p.sourceTraceId).filter(Boolean)]);
  return [...ids].flatMap(id => board.traceWarnings(id, board.relatedTraceIds(id)).map(html => ({ id, html })));
}
function assertWarningMarkup(boardId, warnings) {
  for (const { id, html } of warnings) {
    assert(/^<li>[\s\S]*<\/li>$/.test(html), `${boardId} ${id}: warning is not one <li> item`);
    const extra = [...tagsIn(html)].filter(t => t !== 'li' && t !== 'strong');
    assert(!extra.length, `${boardId} ${id}: warning contains unexpected markup <${extra.join('>, <')}>`);
  }
}
// Applies a substitution to a package file and fails if it matches nothing, so a data change
// cannot quietly turn the mutation test into a test of nothing.
function inject(sources, file, pattern, replacement, field) {
  const before = sources[file];
  sources[file] = before.replace(pattern, replacement);
  assert(sources[file] !== before, `Injection for ${field} found nothing in ${file}; update this test for the new data`);
}
function renameEverywhere(sources, lineId, field) {
  const token = new RegExp(`\\b${lineId}\\b`, 'g');
  let hits = 0;
  for (const f of ['pads.js', 'traces.js', 'qa.js', 'adapter.js']) {
    sources[f] = sources[f].replace(token, () => { hits++; return inString(field); });
  }
  assert(hits > 0, `Line ${lineId} for ${field} was not found; update this test for the new data`);
}

// 1. With the shipped data every warning is an <li> holding only <strong> markup.
for (const id of BOARDS) {
  const warnings = allWarnings(loadBoard(id, readPackage(id)));
  assert(warnings.length > 0, `${id}: no warnings were produced`);
  assertWarningMarkup(id, warnings);
}

// 2. Markup injected into each source field reaches the warning text escaped, never as elements.
const mutations = {
  'cd32-rev3': s => {
    inject(s, 'adapter.js', '"labels":["VCC"]', `"labels":[${inJson('label')}]`, 'label');
    inject(s, 'adapter.js', '{"LINE185":[{"padId"', `{${inJson('strayLine')}:[{"padId"`, 'strayLine');
    inject(s, 'adapter.js', '"component":"CN4","pin":"3 (SHIELD)","locator2Net":"AUDIO (31)"', `"component":${inJson('component')},"pin":${inJson('pin')},"locator2Net":${inJson('locator2Net')}`, 'component');
    return ['label', 'strayLine', 'component', 'pin', 'locator2Net'];
  },
  'cd32-rev4-1': s => {
    inject(s, 'adapter.js', '"labels":["VCC"]', `"labels":[${inJson('label')}]`, 'label');
    inject(s, 'adapter.js', '{"LINE445":[{"padId"', `{${inJson('strayLine')}:[{"padId"`, 'strayLine');
    inject(s, 'adapter.js', '{"padId":"click_BOT_10597","component":"Via","pin":"","locator2Net":"AUDIO (549)"', `{"padId":"click_BOT_10597","component":${inJson('component')},"pin":${inJson('pin')},"locator2Net":${inJson('locator2Net')}`, 'component');
    return ['label', 'strayLine', 'component', 'pin', 'locator2Net'];
  },
  'a1200-rev1d1': s => {
    inject(s, 'adapter.js', '"labels":["VCC"]', `"labels":[${inJson('label')}]`, 'label');
    inject(s, 'adapter.js', '"unlabelledLinesFromLocator2":["LINE157"]', `"unlabelledLinesFromLocator2":[${inJson('filledLine')}]`, 'filledLine');
    inject(s, 'adapter.js', 'const LABEL_CONFLICTS={"LINE510":"VCC"', `const LABEL_CONFLICTS={"LINE510":${inJson('labelConflict')}`, 'labelConflict');
    // The source catch-all line names the joined vias, the isolated endpoints and the GROUND note.
    renameEverywhere(s, 'LINE1345', 'catchAll');
    return ['label', 'filledLine', 'labelConflict', 'catchAll'];
  },
  'a1200-rev2b': s => {
    inject(s, 'qa.js', '"title":"R205 pin 1 (LINE903) joins GROUND."', `"title":${inJson('noteTitle')}`, 'noteTitle');
    inject(s, 'qa.js', /"net":"LINE768","title":"([^"]*)","text":"[^"]*"/, `"net":"LINE768","title":"$1","text":${inJson('noteText')}`, 'noteText');
    return ['noteTitle', 'noteText'];
  },
  'a4000d-rev2': s => {
    inject(s, 'qa.js', /"title":"This single pad has no track\."/, `"title":${inJson('noteTitle')}`, 'noteTitle');
    inject(s, 'qa.js', /("net":"PLANE:AUDIO","title":"[^"]*","text":)"[^"]*"/, `$1${inJson('noteText')}`, 'noteText');
    inject(s, 'qa.js', '"sourceSignal":"_ECS"', `"sourceSignal":${inJson('sourceSignal')}`, 'sourceSignal');
    return ['noteTitle', 'noteText', 'sourceSignal'];
  },
  'a4000t-rev4': s => {
    inject(s, 'qa.js', /("net":"LINE1126","title":)"[^"]*"/, `$1${inJson('noteTitle')}`, 'noteTitle');
    inject(s, 'qa.js', /("net":"LINE1540","title":"[^"]*","text":)"[^"]*"/, `$1${inJson('noteText')}`, 'noteText');
    return ['noteTitle', 'noteText'];
  },
  'a600-rev2a': s => {
    renameEverywhere(s, 'LINE659', 'conflictLine');
    return ['conflictLine'];
  },
  'a2000-eatx-r31': s => {
    inject(s, 'qa.js', '"component":"J900","layer"', `"component":${inJson('jumper')},"layer"`, 'jumper');
    inject(s, 'qa.js', '"net":"Net-(J900-B)"}]', `"net":${inJson('joinedNet')}}]`, 'joinedNet');
    return ['jumper', 'joinedNet'];
  },
  'reamiga-4000cr': s => {
    inject(s, 'qa.js', /("others":\[\{"label":)"[^"]*"/, `$1${inJson('padLabel')}`, 'padLabel');
    inject(s, 'qa.js', /("sharedNames":\[\{"name":)"[^"]*"/, `$1${inJson('sharedName')}`, 'sharedName');
    return ['padLabel', 'sharedName'];
  }
};
for (const [id, mutate] of Object.entries(mutations)) {
  const sources = readPackage(id), fields = mutate(sources);
  const warnings = allWarnings(loadBoard(id, sources));
  assertWarningMarkup(id, warnings);
  const all = warnings.map(w => w.html).join('\n');
  assert(!/<img/i.test(all), `${id}: an injected <img> element reached the warning HTML`);
  for (const field of fields) assert(all.includes(escaped(field)), `${id}: injected ${field} does not appear escaped in any warning`);
}

// 3. The data-quality reports produce only their own elements when the report data carries markup.
const PAGES = {
  'a600 report': ['a600-rev2a', 'data-quality-a600-rev2a.js'],
  'a1200 report': ['a1200-rev1d1', 'data-quality-a1200-rev1d1.js'],
  'a1200-rev2b report': ['a1200-rev2b', 'data-quality-a1200-rev2b.js'],
  'a4000d-rev2 report': ['a4000d-rev2', 'data-quality-a4000d-rev2.js'],
  'a4000t-rev4 report': ['a4000t-rev4', 'data-quality-a4000t-rev4.js'],
  'cd32-rev3 report': ['cd32-rev3', 'data-quality-cd32-rev3.js'],
  'cd32-rev4-1 report': ['cd32-rev4-1', 'data-quality-cd32-rev4-1.js'],
  'a2000 report': ['a2000-rev6a', 'data-quality-a2000-rev6a.js'],
  'a2000-eatx report': ['a2000-eatx-r31', 'data-quality-a2000-eatx-r31.js'],
  'reamiga report': ['reamiga-4000cr', 'data-quality-reamiga-4000cr.js']
};
function renderPage(boardId, script, mutateSource) {
  const report = { innerHTML: '' };
  const context = vm.createContext({ window: {}, document: { getElementById: x => (x === 'report' ? report : null) } });
  vm.runInContext(fs.readFileSync(path.join(root, 'data', boardId, 'qa.js'), 'utf8'), context);
  if (mutateSource) vm.runInContext(mutateSource, context);
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'data-quality', script), 'utf8'), context, { filename: 'js/data-quality/' + script });
  return report.innerHTML;
}
// Appends markup to every string in QA_DATA and to every key that is a data ID (a line, plane,
// pad or component ID) rather than a field name (camelCase, a word such as TOP, or IN1 and IN2). The same suffix everywhere keeps
// cross-references between keys and values intact.
const appendEverywhere = `(function(){
  const tail=${JSON.stringify(payload('any'))},field=/^([a-z][a-zA-Z0-9]*|[A-Z]+|IN[12])$/;
  const walk=v=>Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[field.test(k)?k:k+tail,walk(x)])):typeof v==='string'?v+tail:v;
  const counts=QA_DATA.counts;
  for(const k of Object.keys(QA_DATA)){const v=QA_DATA[k];delete QA_DATA[k];QA_DATA[k]=walk(v);}
  QA_DATA.counts=counts;
})();`;
// The specific values the audit found unescaped, including numbers, set to markup.
const targeted = {
  'a1200-rev2b report': `QA_DATA.pinWithoutRecord.pin=${inJson('missingPin')};for(const x of QA_DATA.locator2.split)x.pieces=${inJson('pieces')};for(const x of QA_DATA.componentSupplements)x.padRecords=${inJson('padRecords')};`,
  'a4000d-rev2 report': `for(const x of QA_DATA.locator2.split)x.pieces=${inJson('pieces')};for(const x of QA_DATA.componentSupplements)x.padRecords=${inJson('padRecords')};QA_DATA.locator2.furthestMatchMm=${inJson('distance')};`,
  'a4000t-rev4 report': `for(const x of QA_DATA.locator2.split)x.pieces=${inJson('pieces')};for(const x of QA_DATA.componentSupplements)x.padRecords=${inJson('padRecords')};QA_DATA.locator2.furthestMatchMm=${inJson('distance')};`,
  'a1200 report': `for(const p of Object.values(QA_DATA.planeNets.planes))p.locator2Net=${inJson('locator2Net')};QA_DATA.locator2Evidence.groundNet=${inJson('groundNet')};`,
  'cd32-rev3 report': `for(const p of Object.values(QA_DATA.planeNets.planes))p.locator2Net=${inJson('locator2Net')};`,
  'cd32-rev4-1 report': `for(const p of Object.values(QA_DATA.planeNets.planes))p.locator2Net=${inJson('locator2Net')};`,
  'a2000 report': `for(const d of QA_DATA.duplicateComponents)for(const r of d.records)r.padRecords=${inJson('padRecords')};
    for(const k of Object.keys(QA_DATA.sharedGeometryConflictsByLine))QA_DATA.sharedGeometryConflictsByLine[k]={length:${inJson('sharedIds')}};
    for(const x of QA_DATA.connectors){x.padsTop=${inJson('padsTop')};x.padsBottom=${inJson('padsBottom')};x.padsWithoutLine=${inJson('padsWithoutLine')};}`
};
const targetedFields = {
  'a1200-rev2b report': ['missingPin', 'pieces', 'padRecords'],
  'a4000d-rev2 report': ['pieces', 'padRecords', 'distance'],
  'a4000t-rev4 report': ['pieces', 'padRecords', 'distance'],
  'a1200 report': ['locator2Net', 'groundNet'],
  'cd32-rev3 report': ['locator2Net'],
  'cd32-rev4-1 report': ['locator2Net'],
  'a2000 report': ['padRecords', 'sharedIds', 'padsTop', 'padsBottom', 'padsWithoutLine']
};
for (const [page, [boardId, script]] of Object.entries(PAGES)) {
  const expectedTags = tagsIn(renderPage(boardId, script));
  assert(expectedTags.size > 0, `${page}: the report rendered no markup`);
  const runs = [['every string and key', appendEverywhere, ['any']]];
  if (targeted[page]) runs.push(['audit findings', targeted[page], targetedFields[page]]);
  for (const [label, source, fields] of runs) {
    const html = renderPage(boardId, script, source);
    const extra = [...tagsIn(html)].filter(t => !expectedTags.has(t));
    assert(!extra.length, `${page} (${label}): injected markup produced <${extra.join('>, <')}>`);
    assert(!/<img/i.test(html), `${page} (${label}): an injected <img> element reached the report HTML`);
    for (const field of fields) assert(html.includes(escaped(field)), `${page} (${label}): injected ${field} does not appear escaped`);
  }
}

console.log(`PASS source-text escaping (issue #129): ${checks} checks`);
