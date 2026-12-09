// Page arithmetic of the handbook's PDF page pass (Part 0 §9.4). Pure functions: pdf.mjs feeds them what it reads
// back from each print, and pages.test.mjs pins them on fixed input.

const INVISIBLE = new Set([0x00ad, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]);
const EN_DASH = String.fromCodePoint(0x2013);
export const MAX_LOCATOR_TOKENS = 12;

// normalizeTitle makes an outline title and a heading text comparable: NFC, no whitespace, no soft hyphen or
// zero-width characters, lower case (Part 0 §16: the zip compares whitespace-normalized text).
export function normalizeTitle(text) {
  let out = '';
  for (const ch of String(text === null || text === undefined ? '' : text).normalize('NFC')) {
    if (INVISIBLE.has(ch.codePointAt(0)) || /\s/.test(ch)) continue;
    out += ch;
  }
  return out.toLowerCase();
}

// zipOutline pairs the flattened PDF outline ({title, page}, document order) with the HTML headings ({id, text},
// document order) and returns a Map id → page. A different count or a title mismatch throws. The message names
// the first entry that differs.
export function zipOutline(outline, headings) {
  const pages = new Map();
  const n = Math.max(outline.length, headings.length);
  for (let i = 0; i < n; i++) {
    const entry = outline[i];
    const heading = headings[i];
    if (!entry || !heading || normalizeTitle(entry.title) !== normalizeTitle(heading.text)) {
      throw new Error('pdf: outline entry ' + (i + 1) + ' does not match the HTML headings: PDF '
        + (entry ? JSON.stringify(entry.title) : 'none') + ', HTML '
        + (heading ? JSON.stringify(heading.text) + ' (#' + heading.id + ')' : 'none')
        + ' (' + outline.length + ' outline entries, ' + headings.length + ' headings)');
    }
    if (!Number.isInteger(entry.page) || entry.page < 1) {
      throw new Error('pdf: outline entry ' + JSON.stringify(entry.title) + ' has no page');
    }
    pages.set(heading.id, entry.page);
  }
  return pages;
}

// planPages decides the blank pages.
//   - items, in document order, are {key, page, parity, blank}. page was measured in a print that had a blank
//     page right before exactly the items with blank true. parity is 'odd', 'even' or ''.
//   - Every item with a parity must land on such a page. A blank page right before an item fixes a wrong one and
//     shifts every later page by one.
// Returns {pages: Map key → final page, blanks: Set of keys that get a blank page before them}.
export function planPages(items) {
  const pages = new Map();
  const blanks = new Set();
  let removed = 0;
  let shift = 0;
  let lastBase = 0;
  for (const item of items) {
    if (!Number.isInteger(item.page) || item.page < 1) throw new Error('pages: ' + item.key + ' has no page');
    if (item.blank) removed++;
    const base = item.page - removed;
    if (base < lastBase) throw new Error('pages: ' + item.key + ' starts before the item in front of it');
    lastBase = base;
    let page = base + shift;
    if ((item.parity === 'odd' && page % 2 === 0) || (item.parity === 'even' && page % 2 === 1)) {
      shift++;
      page++;
      blanks.add(item.key);
    }
    pages.set(item.key, page);
  }
  return {pages, blanks};
}

// pageShifter maps any page of the measured print to its final page. A page takes the shift of the last item that
// starts on or before it; pages before the first item keep their number.
export function pageShifter(items, plan) {
  const marks = items.map((item) => ({page: item.page, offset: plan.pages.get(item.key) - item.page}));
  return (page) => {
    let offset = 0;
    for (const mark of marks) {
      if (mark.page > page) break;
      offset = mark.offset;
    }
    return page + offset;
  };
}

// formatLocators turns an index entry's pages into tokens {text, primary}, in ascending order:
//   - runs of consecutive secondary pages become ranges ("12–14");
//   - the primary page (the entry itself) stays its own token with primary true;
//   - at most MAX_LOCATOR_TOKENS tokens, and the primary page always stays.
export function formatLocators(primary, pages) {
  const rest = [...new Set(pages)].filter((p) => Number.isInteger(p) && p > 0 && p !== primary).sort((a, b) => a - b);
  const runs = [];
  for (const page of rest) {
    const run = runs[runs.length - 1];
    if (run && page === run.to + 1) run.to = page;
    else runs.push({from: page, to: page});
  }
  const tokens = runs.slice(0, MAX_LOCATOR_TOKENS - 1).map((run) => ({
    at: run.from,
    text: run.from === run.to ? String(run.from) : run.from + EN_DASH + run.to,
    primary: false,
  }));
  tokens.push({at: primary, text: String(primary), primary: true});
  tokens.sort((a, b) => a.at - b.at);
  return tokens.map((token) => ({text: token.text, primary: token.primary}));
}
