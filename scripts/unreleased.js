'use strict';
// The development site's short list of what is not yet in a release, read from CHANGELOG.md: the first
// sentence of each entry under "Unreleased". The text is only read, escaped and put into a page.

const ISSUE = /\[#(\d+)\]\((https:\/\/github\.com\/[\w./-]+\/(?:issues|pull)\/\d+)\)/g;

// The sections of a changelog, as { title, entries: [{ group, text }] }, in its order.
function parseChangelog(text) {
  const sections = [];
  let group = '';
  for (const line of text.split(/\r?\n/)) {
    const heading = line.match(/^(##|###) +(.+?) *$/);
    if (heading && heading[1] === '##') { sections.push({ title: heading[2], entries: [] }); group = ''; }
    else if (heading) group = heading[2];
    else if (line.startsWith('- ') && sections.length) sections[sections.length - 1].entries.push({ group, text: line.slice(2).trim() });
  }
  return sections;
}

function firstSentence(text) {
  const match = text.match(/^.*?[.!?](?=\s+[A-Z*`[(]|\s*$)/);
  return match ? match[0] : text;
}

// What is waiting for a release: `merged` is on main; `unmerged` is only in the commit shown.
// A known issue is not something a release would deliver.
function unreleased(mainText, shownText) {
  const main = parseChangelog(mainText);
  const waiting = sections => sections.filter(section => section.title === 'Unreleased')
    .flatMap(section => section.entries).filter(entry => entry.group !== 'Known issues');
  // All of main's changelog: a branch from before a release still lists that release's entries as unreleased.
  const onMain = new Set(main.flatMap(section => section.entries).map(entry => firstSentence(entry.text)));
  const release = main.map(section => section.title.match(/^v[\d.]+/)).find(Boolean);
  return {
    release: release ? release[0] : null,
    merged: waiting(main),
    unmerged: waiting(parseChangelog(shownText)).filter(entry => !onMain.has(firstSentence(entry.text)))
  };
}

const escape = text => text.replace(/[&<>"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);

// One entry as a list item: its first sentence, then links to its issues.
function item({ text }) {
  const sentence = firstSentence(text);
  const issues = [...sentence.matchAll(ISSUE)].map(([, number, address]) => `<a href="${address}">#${number}</a>`);
  const words = escape(sentence
    .replace(new RegExp(` ?\\((?:${ISSUE.source}(?:, )?)+\\)`, 'g'), '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  return `<li>${words}${issues.length ? ' ' + issues.join(' ') : ''}</li>`;
}

function list(entries) {
  const groups = [...new Set(entries.map(entry => entry.group))];
  return groups.map(group => `${group ? `<h3>${escape(group)}</h3>\n` : ''}<ul>\n${entries.filter(entry => entry.group === group).map(item).join('\n')}\n</ul>`).join('\n');
}

// The body of the page.
function unreleasedHtml({ release, merged, unmerged }) {
  const since = release ? ` since ${escape(release)}` : '';
  const parts = [`<h2>Merged, waiting for a release</h2>`, merged.length ? list(merged) : `<p>Nothing${since}.</p>`];
  if (merged.length && release) parts.splice(1, 0, `<p>${merged.length === 1 ? '1 change' : merged.length + ' changes'}${since}.</p>`);
  if (unmerged.length) parts.push('<h2>Being tested here, not merged yet</h2>', list(unmerged));
  return parts.join('\n');
}

module.exports = { parseChangelog, firstSentence, unreleased, unreleasedHtml };
