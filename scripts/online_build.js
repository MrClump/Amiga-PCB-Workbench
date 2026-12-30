'use strict';
// The rules shared by the offline ZIP and the online build (issue #149): the online-only slot in
// index.html, which files go into each distribution, and the checks an output must pass.
// Used by scripts/build_online.js, scripts/build_release_zip.js and the distribution tests.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { LIST_FILE, parseList, selectFiles, trackedFiles } = require('./package_contents');
const { unreleased, unreleasedHtml } = require('./unreleased');

// The one line in the repository's index.html that the online build replaces, in its own copy only.
const SLOT = '<!-- online-only scripts: added by the online build -->';
const LOADER = 'online-only/online-loader.js';
const LOADER_TAG = `<script src="${LOADER}"></script>`;
// The page a host shows for an address that does not exist. The online build puts it at the top level.
// Without one, Cloudflare Pages answers every such address with index.html, as if it had been found.
const NOT_FOUND_SOURCE = 'online-only/404.html';
const NOT_FOUND = '404.html';
// Files the online build copies to the top level of its output: the not-found page, and the response
// headers that keep the pages.dev copy out of search results (issue #182).
const TOP_LEVEL = { [NOT_FOUND_SOURCE]: NOT_FOUND, 'online-only/_headers': '_headers' };
// What search engines are told about the public website (issue #182): its main address, or null for
// none, and the home page's description.
const SEARCH = 'online-only/search.json';
const SITEMAP = 'sitemap.xml';
const NO_INDEX_TAG = '<meta name="robots" content="noindex">';
// The website's landing page, and an address for each board (issue #268). If online-only/ has the landing
// page, the build publishes it as the top-level index.html, fills its slot with a link to each board in the
// registry, and makes the viewer a page of its own for each board, board/<id>/index.html. Without it, the
// viewer stays at the top level. Every address is relative, so the site also works in a subfolder.
const LANDING = 'online-only/landing.html';
const BOARDS_SLOT = '<!-- boards: added by the online build -->';
const REGISTRY = 'js/board-registry.js';
// The pictures of the boards, a folder for each PCB colour. They are part of the application, for its
// board menu (#293); the landing page shows the first colour.
const BOARD_PICTURES = 'assets/boards/';
const PICTURE_COLOURS = Object.freeze(['green', 'black', 'white']);
const boardPage = id => `board/${id}/index.html`;
// The "Projects tour" tile, first among the boards: a temporary way in to the walkthrough. A commit dated after
// its last day is built without the tile and its picture; online-only/online-landing.js hides it in a site that
// is already published.
const TOUR_LAST_DAY = '2027-03-31';
const TOUR_PICTURE = 'online-only/projects-tour.jpg';
// What a development build was made from (issue #206). online-only/online-development-notice.js shows it.
const SOURCE_NAME = 'development-source';
// The development site's page of what is not yet in a release, made from CHANGELOG.md. A development build
// publishes it at the top level, and tells the notice how many changes it lists.
const UNRELEASED = 'online-only/unreleased.html';
const UNRELEASED_PAGE = 'unreleased.html';
const UNRELEASED_SLOT = '<!-- unreleased: added by the online build -->';
const UNRELEASED_NAME = 'development-unreleased';
const CHANGELOG = 'CHANGELOG.md';
// The content security policy in every page, and what the online build changes it to, in its own copies:
// the same, plus Cloudflare Web Analytics, which the public website's host adds (issue #151), and where the
// feedback form sends (issue #323). The owner approved both. The offline application keeps the first.
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'";
const ONLINE_POLICY = POLICY.replace("script-src 'self'", "script-src 'self' https://static.cloudflareinsights.com")
  .replace("media-src 'self'", "media-src 'self'; connect-src 'self' https://cloudflareinsights.com https://api.amigapcbworkbench.app");
// The walkthrough, Take the tour (issues #335 and #353). It is on the website and in the second offline ZIP;
// the first ZIP, the default download, leaves it out, and the app then hides its button.
const WALKTHROUGH = 'tour-slides/';
const zipName = (version, walkthrough = false) => `Amiga_PCB_Workbench_${version}${walkthrough ? '_with_walkthrough' : ''}.zip`;
const hasWalkthrough = (root, commit) => trackedFiles(root, commit).some(file => file.startsWith(WALKTHROUGH));
// Cloudflare Pages refuses a file larger than 25 MiB.
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const count = (text, part) => text.split(part).length - 1;

// Throws unless the page has the slot exactly once and loads nothing from online-only/.
function checkEmptySlot(html) {
  if (/<script\b[^>]*online-only\//i.test(html)) throw new Error('index.html already loads an online-only script; only the online build may add one, in its own copy');
  const found = count(html, SLOT);
  if (found !== 1) throw new Error(`index.html must have the online-only slot exactly once, but has it ${found} times: ${SLOT}`);
}

function fillSlot(html) {
  checkEmptySlot(html);
  return html.replace(SLOT, () => LOADER_TAG);
}

// Reads online-only/search.json. Throws unless both values can go into a page or the sitemap as they are.
function parseSearch(text) {
  const { publicAddress, description, boardDescription } = JSON.parse(text);
  if (publicAddress !== null && !/^https:\/\/[a-z0-9.-]+(:\d+)?\/([\w.~-]+\/)*$/.test(publicAddress)) throw new Error(`${SEARCH}: publicAddress must be null or an https address ending in /`);
  const isText = value => typeof value === 'string' && value.trim() && !/[<>&"\r\n]/.test(value);
  if (!isText(description)) throw new Error(`${SEARCH}: description must be one line of text without < > & or "`);
  if (boardDescription === undefined) return { publicAddress, description };
  if (!isText(boardDescription) || count(boardDescription, '{board}') !== 1) throw new Error(`${SEARCH}: boardDescription must be one line of text without < > & or ", with {board} in it once`);
  return { publicAddress, description, boardDescription };
}

// The tags for one page: its description and its main address.
function searchTags({ publicAddress, description }) {
  return `\n<meta name="description" content="${description}">` + (publicAddress ? `\n<link rel="canonical" href="${publicAddress}">` : '');
}

// The tag that says what a development build was made from. A branch name may contain almost anything.
function sourceTag(source, commit) {
  if (typeof source !== 'string' || !source.trim() || source.length > 300 || /[\u0000-\u001f\u007f]/.test(source)) throw new Error('the development source must be one line of up to 300 characters');
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return `<meta name="${SOURCE_NAME}" content="${source.replace(/[&<>"]/g, character => entities[character])}, commit ${commit.slice(0, 7)}">`;
}

// The home page, and the page of each board that has one.
function sitemap(publicAddress, boards = []) {
  const addresses = [publicAddress, ...boards.map(({ id }) => `${publicAddress}board/${id}/`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.map(address => `  <url><loc>${address}</loc></url>\n`).join('')}</urlset>\n`;
}

// The boards in js/board-registry.js, as { id, label }. The file is read as text and never run: the
// development site is built from branches, whose code must not run in the workflow (issue #206). So each
// board must be on a line of its own, written as the others are; anything else stops the build.
function parseRegistry(text) {
  const list = text.match(/PCB_BOARD_REGISTRY = Object\.freeze\(\[\r?\n([\s\S]*?)\r?\n\s*\]\);/);
  if (!list) throw new Error(`${REGISTRY}: cannot find the list of boards`);
  const boards = list[1].split(/\r?\n/).map(line => {
    const board = line.match(/^\s*\{ id: '([a-z0-9]+(?:-[a-z0-9]+)*)', label: '([^'\\<>&"]+)' \},?$/);
    if (!board) throw new Error(`${REGISTRY}: cannot read this line as a board: ${line.trim()}`);
    return { id: board[1], label: board[2] };
  });
  if (new Set(boards.map(({ id }) => id)).size !== boards.length) throw new Error(`${REGISTRY}: a board is listed twice`);
  return boards;
}

// 'Amiga 600 — Rev 2A' as a page title says it.
const plainLabel = label => label.replace(' — ', ' ');

// The landing page with a link to each board. They are ordinary links, so they work without scripts.
function fillBoards(html, boards, { tour = false } = {}) {
  const found = count(html, BOARDS_SLOT);
  if (found !== 1) throw new Error(`${LANDING} must have the slot for the boards exactly once, but has it ${found} times: ${BOARDS_SLOT}`);
  const links = boards.map(({ id, label }) => {
    const [name, ...revision] = label.split(' — ');
    const words = revision.length ? `${name} <span class="revision">— ${revision.join(' — ')}</span>` : name;
    return `<a class="board" href="board/${id}/"><span class="picture"><img src="${BOARD_PICTURES}${PICTURE_COLOURS[0]}/${id}.jpg" alt=""></span><span class="name">${words}</span></a>`;
  });
  // Hidden until online-landing.js shows it: the walkthrough needs scripts, and is not offered on phones.
  if (tour) links.unshift(`<a id="projectsTour" class="tour-tile" href="board/${boards[0].id}/?tour" hidden><span class="picture"><img src="${TOUR_PICTURE}" alt=""><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30"/><path d="M25 18l22 14-22 14z"/></svg></span><span class="name">Projects tour</span></a>`);
  return html.replace(BOARDS_SLOT, () => links.join('\n'));
}

// The viewer's page for one board, from index.html: its title, its board, where the site's top level is, and
// where the other boards are. js/bootstrap.js, js/board-loader.js and js/loupe.js read the last two.
function boardViewer(html, { id, label }) {
  const change = (text, pattern, replacement) => {
    const found = (text.match(new RegExp(pattern, 'g')) || []).length;
    if (found !== 1) throw new Error(`index.html must match ${pattern} exactly once, but does so ${found} times`);
    return text.replace(pattern, () => replacement);
  };
  let page = change(html, /<title>[^<]*<\/title>/, `<title>${plainLabel(label)} | Amiga PCB Workbench</title>`);
  page = change(page, /<body data-pcb-board="[^"]*">/, `<body data-pcb-board="${id}" data-app-root="../../" data-board-address="../{board}/">`);
  return page.replace(/(\s(?:src|href)=")(?![a-z][a-z0-9+.-]*:|[/#])/gi, '$1../../');
}

// Returns the page with the online policy in place of the offline one, and any extra tags after it.
function extendPolicy(file, html, tags = '') {
  const found = count(html, `content="${POLICY}"`);
  if (found !== 1) throw new Error(`${file} must have the approved content security policy exactly once, but has it ${found} times`);
  const changed = html.replace(`content="${POLICY}"`, () => `content="${ONLINE_POLICY}"`);
  const end = changed.indexOf('>', changed.indexOf(`content="${ONLINE_POLICY}"`)) + 1;
  return changed.slice(0, end) + tags + changed.slice(end);
}

// Website-only files: anything in online-only/, and any script named like one wherever it is.
function isOnlineOnly(file) {
  return file.startsWith('online-only/') || /(^|\/)online-[^/]*\.js$/i.test(file);
}

function git(root, args, options = {}) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) {
    throw new Error('git ' + args.join(' ') + ' failed: ' + String(result.stderr || (result.error && result.error.message) || '').trim());
  }
  return result.stdout;
}

function resolveCommit(root, reference) {
  return git(root, ['rev-parse', '--verify', '--end-of-options', (reference || 'HEAD') + '^{commit}']).trim();
}

// Returns a Map of path -> committed bytes, whatever the platform's line-ending settings.
function readCommitted(root, commit, files) {
  const output = git(root, ['cat-file', '--batch'], { encoding: 'buffer', input: Buffer.from(files.map(file => `${commit}:${file}\n`).join('')) });
  const contents = new Map();
  let position = 0;
  for (const file of files) {
    const lineEnd = output.indexOf(10, position);
    const header = output.toString('utf8', position, lineEnd).match(/^[0-9a-f]+ blob (\d+)$/);
    if (!header) throw new Error(`cannot read ${file} at ${commit}`);
    const start = lineEnd + 1, end = start + Number(header[1]);
    contents.set(file, output.subarray(start, end));
    position = end + 1;
  }
  return contents;
}

// The files of an offline ZIP at a commit, as a Map of path -> bytes: without the walkthrough unless asked for. Throws if the list is wrong,
// if it selects anything website-only, or if the slot in index.html is not empty.
function offlineContents(root, commit, { walkthrough = false } = {}) {
  const entries = parseList(git(root, ['show', `${commit}:${LIST_FILE}`]));
  const { included, unmatchedEntries } = selectFiles(entries, trackedFiles(root, commit));
  if (unmatchedEntries.length) throw new Error(`${LIST_FILE} entries match no file at ${commit}: ${unmatchedEntries.join(', ')}`);
  if (!included.includes('index.html')) throw new Error('index.html is not in the package');
  const wrong = included.filter(isOnlineOnly);
  if (wrong.length) throw new Error(`online-only files would be packaged offline: ${wrong.join(', ')}`);
  const contents = readCommitted(root, commit, walkthrough ? included : included.filter(file => !file.startsWith(WALKTHROUGH)));
  checkEmptySlot(contents.get('index.html').toString('utf8'));
  return contents;
}

// The files of the online output at a commit: the offline files, with the walkthrough, plus the files in online-only/, with
// the slot filled, the online policy in every page, the TOP_LEVEL files, the landing page and a page for each
// board if there is a landing page, and the search tags and sitemap. With `noIndex`, for a copy that search
// engines should leave out, every page says so instead, and there is no canonical address or sitemap;
// `developmentSource` then says what the copy was made from, and there is a page of what is not yet in a
// release: `main` is the commit that counts as merged, by default the one being built. Someone hosting their own copy may have deleted
// online-only/; the slot then stays empty and the output is the offline application.
function onlineContents(root, commit, { noIndex = false, developmentSource, main = commit } = {}) {
  if (developmentSource !== undefined && !noIndex) throw new Error('--development-source needs --noindex; it is not for the public website');
  const contents = offlineContents(root, commit, { walkthrough: true });
  const tracked = trackedFiles(root, commit);
  const readText = file => readCommitted(root, commit, [file]).get(file).toString('utf8');
  if (!tracked.some(file => file.startsWith('online-only/') && file.endsWith('.js'))) {
    if (noIndex) throw new Error('--noindex needs the online-only/ folder');
    return contents;
  }
  if (!tracked.includes(LOADER)) throw new Error(`online-only/ has scripts but no ${LOADER}`);
  // The build itself uses the others: they are not files of the website under their own names.
  // The commit's own date, so that a commit always builds to the same files.
  const tour = tracked.includes(TOUR_PICTURE) && git(root, ['show', '-s', '--format=%cs', commit]).trim() <= TOUR_LAST_DAY;
  const published = tracked.filter(file => /^online-only\/.+\.(?:js|css|jpg|png|svg)$/.test(file) && (tour || file !== TOUR_PICTURE));
  for (const [file, bytes] of readCommitted(root, commit, published)) contents.set(file, bytes);
  for (const [source, target] of Object.entries(TOP_LEVEL)) {
    if (tracked.includes(source)) contents.set(target, readCommitted(root, commit, [source]).get(source));
  }

  const pages = new Map([['index.html', fillSlot(contents.get('index.html').toString('utf8'))]]);
  const boards = tracked.includes(LANDING) ? parseRegistry(contents.get(REGISTRY).toString('utf8')) : [];
  if (boards.length) {
    const missing = boards.flatMap(({ id }) => PICTURE_COLOURS.map(colour => `${BOARD_PICTURES}${colour}/${id}.jpg`)).filter(file => !contents.has(file));
    if (missing.length) throw new Error(`no picture of a board: ${missing.join(', ')}`);
    for (const board of boards) pages.set(boardPage(board.id), boardViewer(pages.get('index.html'), board));
    pages.set('index.html', fillBoards(fillSlot(readText(LANDING)), boards, { tour }));
  }

  const search = tracked.includes(SEARCH) ? parseSearch(readText(SEARCH)) : null;
  if (search && noIndex) search.publicAddress = null;
  if (search && search.publicAddress) contents.set(SITEMAP, Buffer.from(sitemap(search.publicAddress, boards), 'utf8'));
  let sourceLine = developmentSource === undefined ? '' : '\n' + sourceTag(developmentSource, commit);
  if (developmentSource !== undefined && tracked.includes(UNRELEASED) && tracked.includes(CHANGELOG)) {
    const waiting = unreleased(readCommitted(root, main, [CHANGELOG]).get(CHANGELOG).toString('utf8'), readText(CHANGELOG));
    const page = readText(UNRELEASED), found = count(page, UNRELEASED_SLOT);
    if (found !== 1) throw new Error(`${UNRELEASED} must have its slot exactly once, but has it ${found} times: ${UNRELEASED_SLOT}`);
    contents.set(UNRELEASED_PAGE, Buffer.from(page.replace(UNRELEASED_SLOT, () => unreleasedHtml(waiting)), 'utf8'));
    sourceLine += `\n<meta name="${UNRELEASED_NAME}" content="${waiting.merged.length + waiting.unmerged.length}">`;
  }
  const tagsFor = file => {
    if (!pages.has(file)) return '';
    const board = boards.find(({ id }) => boardPage(id) === file);
    if (!search || !board) return sourceLine + (search ? searchTags(search) : '');
    return sourceLine + searchTags({
      publicAddress: search.publicAddress && `${search.publicAddress}board/${board.id}/`,
      description: (search.boardDescription || search.description).replace('{board}', () => plainLabel(board.label))
    });
  };
  for (const [file, html] of pages) contents.set(file, Buffer.from(html, 'utf8'));
  for (const file of [...contents.keys()].filter(name => name.endsWith('.html'))) {
    const tags = (noIndex ? '\n' + NO_INDEX_TAG : '') + tagsFor(file);
    contents.set(file, Buffer.from(extendPolicy(file, contents.get(file).toString('utf8'), tags), 'utf8'));
  }
  return contents;
}

function listFolder(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => !entry.isDirectory())
    .map(entry => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

// Throws unless `actual` (path -> bytes) is exactly `expected`.
function checkSameFiles(actual, expected, label) {
  const missing = [...expected.keys()].filter(file => !actual.has(file));
  const extra = [...actual.keys()].filter(file => !expected.has(file));
  if (missing.length || extra.length) throw new Error(`${label} has the wrong files; missing: ${missing.join(', ') || 'none'}; unexpected: ${extra.join(', ') || 'none'}`);
  for (const [file, bytes] of expected) if (!bytes.equals(actual.get(file))) throw new Error(`${label}: ${file} differs from the commit`);
}

function checkSizes(contents, limit = MAX_FILE_BYTES) {
  const large = [...contents].filter(([, bytes]) => bytes.length > limit).map(([file, bytes]) => `${file} (${bytes.length} bytes)`);
  if (large.length) throw new Error(`larger than the limit of ${limit} bytes a file: ${large.join(', ')}`);
}

// One SHA-256 over the sorted paths, sizes and contents.
function contentsHash(contents) {
  const hash = crypto.createHash('sha256');
  for (const file of [...contents.keys()].sort()) hash.update(`${file}\0${contents.get(file).length}\0`).update(contents.get(file));
  return hash.digest('hex');
}

// Reads a ZIP into a Map of path -> bytes, checking each file's stored checksum.
function readZip(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  // The end record finishes with a comment, in which git archive puts the commit.
  if (end < 0 || zip.length < end + 22 || zip.length !== end + 22 + zip.readUInt16LE(end + 20)) throw new Error('the ZIP is incomplete');
  const contents = new Map();
  let entry = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    if (zip.readUInt32LE(entry) !== 0x02014b50) throw new Error('the ZIP directory is damaged');
    const method = zip.readUInt16LE(entry + 10), checksum = zip.readUInt32LE(entry + 16), size = zip.readUInt32LE(entry + 20);
    const nameLength = zip.readUInt16LE(entry + 28), local = zip.readUInt32LE(entry + 42);
    const name = zip.toString('utf8', entry + 46, entry + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (!name.endsWith('/')) {
      const stored = zip.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new Error(`${name}: unknown ZIP compression method ${method}`);
      const bytes = method === 8 ? zlib.inflateRawSync(stored) : stored;
      if (zlib.crc32 && zlib.crc32(bytes) !== checksum) throw new Error(`${name}: the ZIP copy is damaged`);
      if (contents.has(name)) throw new Error(`${name} is in the ZIP twice`);
      contents.set(name, bytes);
    }
    entry += 46 + nameLength + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  return contents;
}

// Writes the contents to a new folder. The work is done in a temporary folder beside it, which is
// checked and then renamed, so the output name only ever holds a complete, valid output.
function writeOutput(out, contents, { limit = MAX_FILE_BYTES } = {}) {
  if (fs.existsSync(out)) throw new Error(out + ' already exists; move it or choose another --out');
  checkSizes(contents, limit);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const partial = fs.mkdtempSync(out + '.partial-');
  try {
    for (const [file, bytes] of contents) {
      const target = path.join(partial, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
    const written = new Map(listFolder(partial).map(file => [file, fs.readFileSync(path.join(partial, file))]));
    checkSameFiles(written, contents, 'the online output');
    checkSizes(written, limit);
    fs.chmodSync(partial, 0o755); // mkdtemp makes a private folder, which a web server could not read.
    fs.renameSync(partial, out);
  } catch (error) {
    fs.rmSync(partial, { recursive: true, force: true });
    throw error;
  }
}

module.exports = {
  SLOT, LOADER, LOADER_TAG, NOT_FOUND_SOURCE, NOT_FOUND, TOP_LEVEL, SEARCH, SITEMAP, LANDING, BOARDS_SLOT, REGISTRY, BOARD_PICTURES, PICTURE_COLOURS, boardPage, parseRegistry, plainLabel, fillBoards, boardViewer, NO_INDEX_TAG, SOURCE_NAME, sourceTag, UNRELEASED, UNRELEASED_PAGE, UNRELEASED_NAME, TOUR_LAST_DAY, TOUR_PICTURE, parseSearch, searchTags, sitemap, POLICY, ONLINE_POLICY, MAX_FILE_BYTES, checkEmptySlot, fillSlot, isOnlineOnly, git, resolveCommit,
  offlineContents, onlineContents, WALKTHROUGH, zipName, hasWalkthrough, listFolder, checkSameFiles, checkSizes, contentsHash, readZip, writeOutput
};
