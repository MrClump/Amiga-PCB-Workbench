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

// The one line in the repository's index.html that the online build replaces, in its own copy only.
const SLOT = '<!-- online-only scripts: added by the online build -->';
const LOADER = 'online-only/online-loader.js';
const LOADER_TAG = `<script src="${LOADER}"></script>`;
// The page a host shows for an address that does not exist. The online build puts it at the top level.
// Without one, Cloudflare Pages answers every such address with index.html, as if it had been found.
const NOT_FOUND_SOURCE = 'online-only/404.html';
const NOT_FOUND = '404.html';
// The content security policy in every page, and what the online build changes it to, in its own copies:
// the same, plus Cloudflare Web Analytics, which the public website's host adds (issue #151).
// The owner approved both. The offline application keeps the first.
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'";
const ONLINE_POLICY = POLICY.replace("script-src 'self'", "script-src 'self' https://static.cloudflareinsights.com")
  .replace("img-src 'self'", "img-src 'self'; connect-src 'self' https://cloudflareinsights.com");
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

// Returns the page with the online policy in place of the offline one.
function extendPolicy(file, html) {
  const found = count(html, `content="${POLICY}"`);
  if (found !== 1) throw new Error(`${file} must have the approved content security policy exactly once, but has it ${found} times`);
  return html.replace(`content="${POLICY}"`, () => `content="${ONLINE_POLICY}"`);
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

// The files of the offline ZIP at a commit, as a Map of path -> bytes. Throws if the list is wrong,
// if it selects anything website-only, or if the slot in index.html is not empty.
function offlineContents(root, commit) {
  const entries = parseList(git(root, ['show', `${commit}:${LIST_FILE}`]));
  const { included, unmatchedEntries } = selectFiles(entries, trackedFiles(root, commit));
  if (unmatchedEntries.length) throw new Error(`${LIST_FILE} entries match no file at ${commit}: ${unmatchedEntries.join(', ')}`);
  if (!included.includes('index.html')) throw new Error('index.html is not in the package');
  const wrong = included.filter(isOnlineOnly);
  if (wrong.length) throw new Error(`online-only files would be packaged offline: ${wrong.join(', ')}`);
  const contents = readCommitted(root, commit, included);
  checkEmptySlot(contents.get('index.html').toString('utf8'));
  return contents;
}

// The files of the online output at a commit: the offline files plus the scripts in online-only/, with
// the slot filled, the online policy in every page and the not-found page at the top level. Someone hosting their own copy may have deleted online-only/; the slot then
// stays empty and the output is the offline application.
function onlineContents(root, commit) {
  const contents = offlineContents(root, commit);
  const tracked = trackedFiles(root, commit);
  const scripts = tracked.filter(file => file.startsWith('online-only/') && file.endsWith('.js'));
  if (!scripts.length) return contents;
  if (!scripts.includes(LOADER)) throw new Error(`online-only/ has scripts but no ${LOADER}`);
  for (const [file, bytes] of readCommitted(root, commit, scripts)) contents.set(file, bytes);
  contents.set('index.html', Buffer.from(fillSlot(contents.get('index.html').toString('utf8')), 'utf8'));
  if (tracked.includes(NOT_FOUND_SOURCE)) contents.set(NOT_FOUND, readCommitted(root, commit, [NOT_FOUND_SOURCE]).get(NOT_FOUND_SOURCE));
  for (const file of [...contents.keys()].filter(name => name.endsWith('.html'))) {
    contents.set(file, Buffer.from(extendPolicy(file, contents.get(file).toString('utf8')), 'utf8'));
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
  SLOT, LOADER, LOADER_TAG, NOT_FOUND_SOURCE, NOT_FOUND, POLICY, ONLINE_POLICY, MAX_FILE_BYTES, checkEmptySlot, fillSlot, isOnlineOnly, git, resolveCommit,
  offlineContents, onlineContents, listFolder, checkSameFiles, checkSizes, contentsHash, readZip, writeOutput
};
