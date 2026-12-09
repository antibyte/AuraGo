// Print book of the WasBas Handbook (Part 0 §9.1–§9.3). buildPrintHtml(ctx) builds one HTML document for Chrome
// from ctx.toc, the chapter fragments (ctx.outputs 'chapters/<id>.html', else the committed files) and ctx.index.
// The document holds, in order: cover, blank, half title, colophon and contents; then per part a part page,
// followed by each chapter's opener page and body; then the index and a last page.
// Every page sequence has a named page: print.css, plus the generated <style> with the running head, folio and
// part tab of every chapter. The chapter fragments are trusted build output (H-12); every other text is escaped
// here. pagePrepare and pageApply run inside the page: pdf.mjs sends their source through inPageCall, so they use
// nothing from this module.
import fs from 'node:fs';
import path from 'node:path';

export const LAST_KEY = 'wbm-last';
export const PRINT_PATH = '/__book/print.html';
const MM_PX = 96 / 25.4;
// pagePrepare measures the screen layout at the width of the print text column (170 mm).
export const VIEW_WIDTH_PX = Math.round(170 * MM_PX);
export const VIEW_HEIGHT_PX = Math.round(255 * MM_PX);
const LONG_FIGURE_PX = Math.round(0.45 * 255 * MM_PX);
const MID = ' ' + String.fromCodePoint(0x00b7) + ' ';
const COPYRIGHT = String.fromCodePoint(0x00a9);
const MARGIN = {top: 20, bottom: 22, inner: 22, outer: 18};
const TAB = {width: 6, height: 16, first: 8, step: 20};
const HEAD_COLOR = '#565c66';
const FOLIO_COLOR = '#1b1d21';
// The static print family of print.css (M4b B4); the variable Inter would print as Type 3 glyphs.
const BOX_FONT = "'Inter Print', system-ui, sans-serif";
const NON_TUTORIAL_PARTS = new Set(['reference', 'appendix']);
const MINI_TOC_ONE_COLUMN = 14;
const MINI_TOC_TWO_COLUMNS = 40;
const PART_LIST_ONE_COLUMN = 12;
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MARK_SRC = '/img/desktop-icons/wasbas.svg';
const COVER_CODE = [
  "' Eight circles, each further right, larger and warmer",
  'Screen 640, 360',
  'Cls RGB(20, 24, 40)',
  'Dim i As Integer',
  'For i = 1 To 8',
  '    Circle i * 72 - 4, 180, 6 + i * 3, RGB(60 + i * 24, 140, 255 - i * 20)',
  'Next',
  'Flip',
].join('\n');

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
}

function cssString(value) {
  // < > & become CSS hex escapes, so a title cannot close the <style> block that holds this string.
  return '"' + String(value).replace(/[\\"]/g, (c) => '\\' + c).replace(/[\r\n\f]/g, ' ')
    .replace(/[<>&]/g, (c) => '\\' + c.charCodeAt(0).toString(16) + ' ') + '"';
}

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortKey = (term) => String(term).toLowerCase().replace(/^[^a-z0-9]+/, '');
const termKey = (term) => String(term).toLowerCase().replace(/\$$/, '');
const byTerm = (a, b) => compare(sortKey(a.term), sortKey(b.term)) || compare(a.term, b.term);

// ---- Model ------------------------------------------------------------------------------------------------------

function chapterModel(part, chapter) {
  const id = String(chapter.id);
  if (!ID_RE.test(id)) throw new Error('print: bad chapter id ' + JSON.stringify(chapter.id));
  const label = String(chapter.label || '');
  const title = String(chapter.title || '');
  const numeric = /^\d+$/.test(label);
  const space = label.lastIndexOf(' ');
  const plain = !label || title.toLowerCase().startsWith(label.toLowerCase());
  return {
    id,
    label,
    title,
    summary: String(chapter.summary || ''),
    file: String(chapter.file || ''),
    // "Chapter" + "7", "Reference" + "F", "Appendix" + "A".
    kind: numeric ? 'Chapter' : space < 0 ? label : label.slice(0, space),
    glyph: numeric || space < 0 ? label : label.slice(space + 1),
    // The running head; the hidden prefix makes the outline entry read "Chapter 7 · Repeating things".
    head: numeric || !plain ? label + MID + title : title,
    prefix: numeric ? 'Chapter ' + label + MID : plain ? '' : label + MID,
    sections: (Array.isArray(chapter.sections) ? chapter.sections : []).filter((s) => s && s.level === 2 && ID_RE.test(String(s.id))),
    part,
  };
}

function bookModel(ctx) {
  const toc = ctx.toc;
  if (!toc || !Array.isArray(toc.parts)) throw new Error('print: ctx.toc is not set');
  const parts = [];
  toc.parts.forEach((part, partIndex) => {
    const chapters = Array.isArray(part.chapters) ? part.chapters : [];
    if (chapters.length === 0) return;
    if (!ID_RE.test(String(part.id))) throw new Error('print: bad part id ' + JSON.stringify(part.id));
    if (!COLOR_RE.test(String(part.color))) throw new Error('print: part ' + part.id + ' has a bad color ' + JSON.stringify(part.color));
    const label = part.numeral ? 'Part ' + part.numeral : '';
    const title = String(part.title || '');
    const model = {
      id: part.id,
      key: 'wbm-part-' + part.id,
      label,
      title,
      line: label ? label + MID + title : title,
      color: part.color,
      partIndex,
      tutorial: !NON_TUTORIAL_PARTS.has(part.id),
      chapters: [],
    };
    for (const chapter of chapters) model.chapters.push(chapterModel(model, chapter));
    parts.push(model);
  });
  if (parts.length === 0) throw new Error('print: the manual has no chapters');
  return parts;
}

function canonicalNames(reference) {
  const names = new Map();
  const add = (name) => {
    if (typeof name === 'string' && name !== '' && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  };
  if (reference && typeof reference === 'object') {
    for (const keyword of reference.keywords || []) add(keyword);
    for (const type of reference.types || []) add(type);
    for (const builtin of reference.builtins || []) {
      add(builtin.name);
      for (const alias of builtin.aliases || []) add(alias);
    }
  }
  return names;
}

// indexModel builds the book index from index.json:
//   - ref- anchors become entries (the entry title, set in code), cls-<class> anchors become entries with their
//     members (cls-<class>-<member>) as subentries;
//   - names that point to a ref- entry under another word ("Each" → "For … Next") become "see" entries;
//   - the groups "Compile errors" (wb-) and "Runtime errors" (rt-) close the index.
function indexModel(ctx) {
  const index = ctx.index && typeof ctx.index === 'object' ? ctx.index : {};
  const anchors = index.anchors && typeof index.anchors === 'object' ? index.anchors : {};
  const names = index.names && typeof index.names === 'object' ? index.names : {};
  const titleOf = (anchor) => String((anchors[anchor] && anchors[anchor].title) || anchor);
  const main = [];
  const classes = new Map();
  const compileErrors = [];
  const runtimeErrors = [];
  const keys = Object.keys(anchors).sort();
  for (const anchor of keys) {
    let m;
    // Automatic anchors inside an entry (ref-for--example, wb-1020--fix; Part 0 4.5) are not index entries.
    if (anchor.includes('--')) continue;
    if (anchor.startsWith('ref-')) {
      main.push({term: titleOf(anchor), code: true, anchor, subs: []});
    } else if ((m = /^wb-(\d+)$/.exec(anchor))) {
      compileErrors.push({term: titleOf(anchor), code: true, anchor, n: Number(m[1])});
    } else if ((m = /^rt-(\d+)$/.exec(anchor))) {
      runtimeErrors.push({term: titleOf(anchor), code: false, anchor, n: Number(m[1])});
    } else if ((m = /^cls-([^-]+)$/.exec(anchor))) {
      const entry = {term: titleOf(anchor), code: true, anchor, subs: []};
      main.push(entry);
      classes.set(m[1], entry);
    }
  }
  for (const anchor of keys) {
    if (anchor.includes('--')) continue;
    const m = /^cls-([^-]+)-(.+)$/.exec(anchor);
    if (!m) continue;
    const title = titleOf(anchor);
    const parent = classes.get(m[1]);
    if (parent) parent.subs.push({term: title.slice(title.lastIndexOf('.') + 1), code: true, anchor});
    else main.push({term: title, code: true, anchor, subs: []});
  }
  const canon = canonicalNames(ctx.reference);
  const taken = new Set(main.map((entry) => termKey(entry.term)));
  for (const name of Object.keys(names).sort()) {
    const anchor = names[name];
    if (typeof anchor !== 'string' || !anchor.startsWith('ref-') || !own(anchors, anchor)) continue;
    const title = titleOf(anchor);
    const display = canon.get(name) || name.charAt(0).toUpperCase() + name.slice(1);
    const key = termKey(display);
    if (key === termKey(title.split(/[\s,(]/)[0]) || taken.has(key)) continue;
    taken.add(key);
    main.push({term: display, code: true, see: title});
  }
  main.sort(byTerm);
  for (const entry of main) if (entry.subs) entry.subs.sort(byTerm);
  const groups = [];
  for (const entry of main) {
    const first = sortKey(entry.term).charAt(0).toUpperCase();
    const title = first >= 'A' && first <= 'Z' ? first : 'Symbols';
    if (!groups.length || groups[groups.length - 1].title !== title) groups.push({title, entries: []});
    groups[groups.length - 1].entries.push(entry);
  }
  compileErrors.sort((a, b) => a.n - b.n);
  runtimeErrors.sort((a, b) => a.n - b.n);
  if (compileErrors.length) groups.push({title: 'Compile errors', entries: compileErrors});
  if (runtimeErrors.length) groups.push({title: 'Runtime errors', entries: runtimeErrors});
  const used = [];
  for (const group of groups) {
    for (const entry of group.entries) {
      if (entry.anchor) used.push(entry.anchor);
      for (const sub of entry.subs || []) used.push(sub.anchor);
    }
  }
  return {groups, anchors: used};
}

// ---- HTML -------------------------------------------------------------------------------------------------------

function tocLink(id, num, title, pn) {
  pn.add(id);
  return '<a href="#' + esc(id) + '">'
    + (num === null ? '' : '<span class="wbm-toc-num">' + esc(num) + '</span>')
    + '<span class="wbm-toc-title">' + esc(title) + '</span>'
    + '<span class="wbm-toc-leader"></span>'
    + '<span class="wbm-pn" data-pn="' + esc(id) + '">0</span></a>';
}

function stripes(className, colors) {
  return '<div class="' + className + '" aria-hidden="true">'
    + colors.map((color) => '<span style="background: ' + color + '"></span>').join('') + '</div>';
}

function coverHtml(toc, colors) {
  const words = String(toc.title || '').split(' ');
  const first = words.shift();
  const rest = words.join(' ');
  return '<section class="wbm-cover" style="page: wbm-cover">'
    + stripes('wbm-cover-stripes', colors)
    + '<img class="wbm-cover-mark" src="' + MARK_SRC + '" alt="">'
    + '<p class="wbm-cover-kicker">BASIC for the AuraGo desktop</p>'
    + '<p class="wbm-cover-title">' + esc(first) + (rest ? '<br><span>' + esc(rest) + '</span>' : '') + '</p>'
    + '<div class="wbm-cover-rule"></div>'
    + '<p class="wbm-cover-subtitle">' + esc(toc.subtitle || '') + '</p>'
    + '<pre class="wbm-cover-code" aria-hidden="true">' + esc(COVER_CODE) + '</pre>'
    + '<p class="wbm-cover-foot"><span>' + esc(toc.edition || '') + '</span><span>AuraGo</span></p>'
    + '</section>\n'
    + '<div class="wbm-blank" aria-hidden="true" style="page: wbm-blank"></div>\n';
}

function halfTitleHtml(toc) {
  return '<section class="wbm-halftitle" style="page: wbm-plain"><p class="wbm-halftitle-title">' + esc(toc.title || '')
    + '</p><div class="wbm-halftitle-rule"></div></section>\n';
}

function colophonHtml(toc) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    ['wbm-colophon-title', toc.title || ''],
    ['', toc.subtitle || ''],
    ['', (toc.edition || '') + '. Describes the language version ' + (toc.language || '') + '.'],
    ['', 'Built on ' + date + ' from the Markdown sources in documentation/wasbas-manual.'],
    ['', 'Every example in this book was compiled and run by the build and its tests. The screenshots come from the WasBas runtime itself.'],
    ['', 'Set in Inter and JetBrains Mono, both under the SIL Open Font License 1.1.'],
    ['', COPYRIGHT + ' ' + date.slice(0, 4) + ' AuraGo'],
  ];
  return '<section class="wbm-colophon" style="page: wbm-plain">'
    + lines.map(([cls, text]) => '<p' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</p>').join('')
    + '</section>\n';
}

function tocHtml(parts, hasIndex, pn) {
  let html = '<section class="wbm-toc" data-blank="wbm-contents" style="page: wbm-toc">\n'
    + '<h1 id="wbm-contents">Contents</h1>\n<div class="wbm-title-rule"></div>\n';
  for (const part of parts) {
    html += '<div class="wbm-toc-part" style="--wbm-part: ' + part.color + '">\n'
      + '<p class="wbm-toc-row wbm-toc-partrow">' + tocLink(part.key, part.label || null, part.title, pn) + '</p>\n';
    for (const ch of part.chapters) {
      html += '<div class="wbm-toc-chapter"><p class="wbm-toc-row wbm-toc-chrow">' + tocLink(ch.id, ch.glyph, ch.title, pn) + '</p>';
      if (ch.summary) html += '<p class="wbm-toc-summary">' + esc(ch.summary) + '</p>';
      if (part.tutorial) {
        for (const s of ch.sections) html += '<p class="wbm-toc-row wbm-toc-secrow">' + tocLink(s.id, null, s.title, pn) + '</p>';
      }
      html += '</div>\n';
    }
    html += '</div>\n';
  }
  if (hasIndex) html += '<p class="wbm-toc-row wbm-toc-chrow wbm-toc-indexrow">' + tocLink('wbm-index', '', 'Index', pn) + '</p>\n';
  return html + '</section>\n';
}

function partHtml(part) {
  const listClass = part.chapters.length > PART_LIST_ONE_COLUMN ? 'wbm-part-chapters wbm-part-chapters-2col' : 'wbm-part-chapters';
  return '<section class="wbm-part" data-blank="' + part.key + '" style="page: wbm-part; --wbm-part: ' + part.color + '">\n'
    + '<div class="wbm-part-inner">'
    + (part.label ? '<p class="wbm-part-numeral">' + esc(part.label) + '</p>' : '')
    + '<h1 id="' + part.key + '">' + (part.label ? '<span class="wbm-vh">' + esc(part.label + MID) + '</span>' : '') + esc(part.title) + '</h1>'
    + '<ol class="' + listClass + '">'
    + part.chapters.map((ch) => '<li><span class="wbm-part-ch-num">' + esc(ch.glyph) + '</span><span>' + esc(ch.title) + '</span></li>').join('')
    + '</ol></div>\n</section>\n';
}

function miniToc(ch, pn) {
  const rows = ch.sections;
  if (rows.length === 0 || rows.length > MINI_TOC_TWO_COLUMNS) return '';
  const listClass = rows.length > MINI_TOC_ONE_COLUMN ? 'wbm-mini-toc wbm-mini-toc-2col' : 'wbm-mini-toc';
  return '<div class="wbm-opener-toc"><p class="wbm-opener-toc-title">In this chapter</p><ol class="' + listClass + '">'
    + rows.map((s) => '<li>' + tocLink(s.id, null, s.title, pn) + '</li>').join('') + '</ol></div>';
}

function openerHtml(ch, pn) {
  return '<section class="wbm-opener" data-blank="' + ch.id + '" style="page: ch-' + ch.id + '-open; --wbm-part: ' + ch.part.color + '">\n'
    + '<div class="wbm-opener-band"><p class="wbm-opener-kind">' + esc(ch.kind) + '</p>'
    + '<p class="wbm-opener-part">' + esc(ch.part.line) + '</p>'
    + '<p class="wbm-opener-glyph">' + esc(ch.glyph) + '</p></div>\n'
    + '<div class="wbm-opener-body"><h1 id="' + ch.id + '">' + (ch.prefix ? '<span class="wbm-vh">' + esc(ch.prefix) + '</span>' : '') + esc(ch.title) + '</h1>'
    + '<div class="wbm-opener-rule"></div>'
    + (ch.summary ? '<p class="wbm-opener-summary">' + esc(ch.summary) + '</p>' : '')
    + miniToc(ch, pn)
    + '</div>\n</section>\n';
}

// chapterFragment returns a chapter fragment without its header (the opener page shows label, title and
// summary, and keeps the chapter id), with h4-h6 turned into p[data-h] so the PDF outline holds h1-h3 only.
// markdown-it runs with html: false, so a literal "<h4" never occurs in fragment text.
function chapterFragment(ctx, ch) {
  if (!/^chapters\/[a-z0-9][a-z0-9-]*\.html$/.test(ch.file)) {
    throw new Error('print: chapter ' + ch.id + ' has a bad file ' + JSON.stringify(ch.file));
  }
  let html = ctx.outputs instanceof Map && ctx.outputs.has(ch.file)
    ? ctx.outputs.get(ch.file)
    : fs.readFileSync(path.join(ctx.outDir, ch.file), 'utf8');
  if (Buffer.isBuffer(html)) html = html.toString('utf8');
  const head = /<header class="wbm-chapter-head">[\s\S]*?<\/header>\n?/;
  if (!head.test(html)) throw new Error('print: ' + ch.file + ' has no header.wbm-chapter-head');
  return String(html).replace(head, '').replace(/<h([4-6])(?=[\s>])/g, '<p data-h="$1"').replace(/<\/h[4-6]>/g, '</p>');
}

function bodyHtml(ctx, ch) {
  return '<div class="wbm-chapter-body" data-chapter="' + ch.id + '" style="page: ch-' + ch.id + '; --wbm-part: ' + ch.part.color + '">\n'
    + chapterFragment(ctx, ch) + '\n</div>\n';
}

function indexEntryHtml(entry, sub) {
  const term = entry.code ? '<code>' + esc(entry.term) + '</code>' : esc(entry.term);
  let html = '<p class="wbm-ix-entry' + (sub ? ' wbm-ix-sub' : '') + '"><span class="wbm-ix-term">' + term + '</span>, ';
  if (entry.see) {
    html += '<span class="wbm-ix-see">see</span> <code>' + esc(entry.see) + '</code>';
  } else {
    // The placeholder link already makes Chrome emit a named destination for the anchor in the first print.
    html += '<span class="wbm-ix-locs" data-loc="' + esc(entry.anchor) + '"><a class="wbm-ix-primary" href="#' + esc(entry.anchor) + '">0</a></span>';
  }
  return html + '</p>';
}

function indexHtml(model) {
  let html = '<section class="wbm-index" data-blank="wbm-index" style="page: wbm-index">\n'
    + '<h1 id="wbm-index">Index</h1>\n<div class="wbm-title-rule"></div>\n<div class="wbm-ix-cols">\n';
  for (const group of model.groups) {
    html += '<div class="wbm-ix-group"><p class="wbm-ix-letter">' + esc(group.title) + '</p>';
    for (const entry of group.entries) {
      html += indexEntryHtml(entry, false);
      for (const sub of entry.subs || []) html += indexEntryHtml(sub, true);
    }
    html += '</div>\n';
  }
  return html + '</div>\n</section>\n';
}

function lastHtml(toc, colors) {
  return '<section class="wbm-last" data-blank="' + LAST_KEY + '" style="page: wbm-last">'
    + stripes('wbm-last-stripes', colors)
    + '<div class="wbm-last-inner"><img class="wbm-last-mark" src="' + MARK_SRC + '" alt="">'
    + '<p class="wbm-last-title">' + esc(toc.title || '') + '</p>'
    + '<p class="wbm-last-line">' + esc(toc.subtitle || '') + '</p>'
    + '<p class="wbm-last-line">' + esc([toc.edition, toc.language].filter(Boolean).join(MID)) + '</p>'
    + '</div></section>\n';
}

// pageCss writes the named pages of §9.3 for every chapter, as self-contained rules, because Chrome accepts one page
// name plus one pseudo-class per selector:
//   - ch-<id>:right and ch-<id>:left carry mirrored margins, the running head in the outer top box, the folio in
//     the outer bottom box, and the part tab in the outer margin (one vertical slot per part);
//   - ch-<id>-open has no margins and no boxes.
function pageCss(parts) {
  const rules = [];
  for (const part of parts) {
    const tabTop = TAB.first + part.partIndex * TAB.step;
    for (const ch of part.chapters) {
      const name = 'ch-' + ch.id;
      for (const side of ['right', 'left']) {
        const margin = side === 'right'
          ? MARGIN.top + 'mm ' + MARGIN.outer + 'mm ' + MARGIN.bottom + 'mm ' + MARGIN.inner + 'mm'
          : MARGIN.top + 'mm ' + MARGIN.inner + 'mm ' + MARGIN.bottom + 'mm ' + MARGIN.outer + 'mm';
        const inward = side === 'right' ? 'margin-left' : 'margin-right';
        rules.push('@page ' + name + ':' + side + ' {\n'
          + '  margin: ' + margin + ';\n'
          + '  @top-' + side + ' { content: ' + cssString(ch.head) + '; font: 500 7.5pt/1.2 ' + BOX_FONT + '; color: ' + HEAD_COLOR
          + '; letter-spacing: 0.02em; text-align: ' + side + '; vertical-align: bottom; padding-bottom: 7mm; }\n'
          + '  @bottom-' + side + ' { content: counter(page); font: 600 8.5pt/1 ' + BOX_FONT + '; color: ' + FOLIO_COLOR
          + '; font-variant-numeric: tabular-nums; text-align: ' + side + '; vertical-align: top; padding-top: 8mm; }\n'
          + '  @' + side + '-top { content: ' + cssString(ch.glyph) + '; background: ' + part.color + '; color: #ffffff; font: 600 7.5pt/1 ' + BOX_FONT
          + '; text-align: center; vertical-align: middle; height: ' + TAB.height + 'mm; margin-top: ' + tabTop + 'mm; '
          + inward + ': ' + (MARGIN.outer - TAB.width) + 'mm; }\n'
          + '}');
      }
      rules.push('@page ' + name + '-open {\n  margin: 0;\n}');
    }
  }
  return rules.join('\n') + '\n';
}

// buildPrintHtml(ctx) → {html, title, parity, pnAnchors, indexAnchors, tutorialChapterIds, prepareData}.
//   - parity: the keys (heading ids) whose page must be odd. The last page (LAST_KEY) must be even; pdf.mjs adds it.
//   - pnAnchors: every id whose page number the contents or an opener shows.
//   - indexAnchors: every anchor with index locators.
//   - prepareData: the argument of pagePrepare.
export function buildPrintHtml(ctx) {
  const toc = ctx.toc || {};
  const title = String(toc.title || '');
  const parts = bookModel(ctx);
  const index = indexModel(ctx);
  const hasIndex = index.anchors.length > 0;
  const colors = (Array.isArray(toc.parts) ? toc.parts : []).map((p) => String(p.color)).filter((c) => COLOR_RE.test(c));
  const pn = new Set();
  const parity = {'wbm-contents': 'odd'};
  const tutorialChapterIds = [];
  let body = coverHtml(toc, colors) + halfTitleHtml(toc) + colophonHtml(toc) + tocHtml(parts, hasIndex, pn);
  for (const part of parts) {
    parity[part.key] = 'odd';
    body += partHtml(part);
    for (const ch of part.chapters) {
      parity[ch.id] = 'odd';
      if (part.tutorial) tutorialChapterIds.push(ch.id);
      body += openerHtml(ch, pn) + bodyHtml(ctx, ch);
    }
  }
  if (hasIndex) {
    parity['wbm-index'] = 'odd';
    body += indexHtml(index);
  }
  body += lastHtml(toc, colors);
  const html = '<!doctype html>\n<html lang="en" class="wbm-print">\n<head>\n<meta charset="utf-8">\n'
    + '<title>' + esc(title) + '</title>\n'
    + '<link rel="stylesheet" href="/fonts/fonts.css">\n'
    + '<link rel="stylesheet" href="/fonts/jetbrains-mono.css">\n'
    + '<style>@import url("/css/wasbas-manual-content.css") layer(content);</style>\n'
    + '<link rel="stylesheet" href="/__wbm/print.css">\n'
    + '<style>\n' + pageCss(parts) + '</style>\n'
    + '</head>\n<body class="wbm-root" data-scheme="light">\n' + body + '</body>\n</html>\n';
  const anchors = ctx.index && ctx.index.anchors && typeof ctx.index.anchors === 'object' ? ctx.index.anchors : {};
  const names = {};
  for (const [name, anchor] of Object.entries(ctx.index && ctx.index.names ? ctx.index.names : {})) {
    if (typeof anchor === 'string' && own(anchors, anchor)) names[name] = anchor;
  }
  return {
    html,
    title,
    parity,
    pnAnchors: [...pn],
    indexAnchors: index.anchors,
    tutorialChapterIds,
    prepareData: {names, indexAnchors: index.anchors, longFigurePx: LONG_FIGURE_PX},
  };
}

// inPageCall returns the expression that calls an in-page function (pagePrepare, pageApply) with arg as JSON.
export function inPageCall(fn, arg) {
  return '(' + fn.toString() + ')(' + JSON.stringify(arg) + ')';
}

// ---- In-page functions (run in Chrome, self-contained) ------------------------------------------------------------

// pagePrepare runs in the print page before the first print. It:
//   - waits for the print fonts: the static "Inter Print" of print.css (M4b B4) and JetBrains Mono;
//   - links inline code that names an indexed element (index.json names) to that element, so the PDF has a
//     link annotation wherever a term is used;
//   - loads every image and sizes screenshots for print (640 px = 110 mm);
//   - marks boxes taller than 45 % of the text area, so they may break across pages;
//   - checks that ids are unique.
// It returns the h1-h3 headings in document order, the nearest heading before every index anchor, and counts.
export async function pagePrepare(data) {
  const fail = (message) => {
    throw new Error('print: ' + message);
  };
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const faces = ['400 10pt "Inter Print"', '500 10pt "Inter Print"', '600 10pt "Inter Print"', '400 10pt "JetBrains Mono"', '600 10pt "JetBrains Mono"'];
  for (const face of faces) {
    const loaded = await document.fonts.load(face, 'AaBb09');
    if (!loaded || loaded.length === 0) fail('the font ' + face + ' did not load');
  }
  await document.fonts.ready;
  const names = data.names || {};
  const skip = 'pre, a, h1, h2, h3, [data-h], figcaption, .wbm-sig, .wbm-diag, .wbm-rt';
  let irefs = 0;
  for (const code of Array.from(document.querySelectorAll('.wbm-chapter-body code'))) {
    if (code.closest(skip)) continue;
    const key = code.textContent.trim().toLowerCase();
    if (!has(names, key)) continue;
    const anchor = names[key];
    if (!document.getElementById(anchor)) continue;
    const owner = code.closest('[data-anchor]');
    if (owner && owner.getAttribute('data-anchor') === anchor) continue;
    const link = document.createElement('a');
    link.className = 'wbm-iref';
    link.setAttribute('href', '#' + anchor);
    code.replaceWith(link);
    link.appendChild(code);
    irefs++;
  }
  const images = Array.from(document.images);
  for (const img of images) img.loading = 'eager';
  for (const img of images) {
    try {
      await img.decode();
    } catch (err) {
      fail('the image ' + img.getAttribute('src') + ' did not load');
    }
    if (img.classList.contains('wbm-shot')) {
      img.style.width = Math.min(110, (img.naturalWidth * 110) / 640).toFixed(2) + 'mm';
      img.style.height = 'auto';
    }
  }
  let long = 0;
  for (const box of document.querySelectorAll('.wbm-chapter-body figure.wbm-example, .wbm-chapter-body .wbm-table-wrap, .wbm-chapter-body pre.wbm-syntax')) {
    if (box.getBoundingClientRect().height > data.longFigurePx) {
      box.classList.add('wbm-long');
      long++;
    }
  }
  const ids = new Set();
  for (const el of document.querySelectorAll('[id]')) {
    if (ids.has(el.id)) fail('the id ' + el.id + ' occurs twice');
    ids.add(el.id);
  }
  const wanted = new Set(data.indexAnchors || []);
  const headings = [];
  const anchorHeadings = {};
  let last = '';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    if (el.tagName === 'H1' || el.tagName === 'H2' || el.tagName === 'H3') {
      if (!el.id) fail('a heading has no id: ' + el.textContent.trim().slice(0, 80));
      headings.push({id: el.id, text: el.textContent, level: Number(el.tagName.charAt(1))});
      last = el.id;
    }
    if (el.id && wanted.has(el.id)) anchorHeadings[el.id] = last;
  }
  for (const anchor of wanted) {
    if (!has(anchorHeadings, anchor)) fail('the index anchor ' + anchor + ' is not in the book');
  }
  return {headings, anchorHeadings, irefs, long};
}

// pageApply runs in the print page before every later print. plan is {blanks, numbers, locators} from pdf.mjs.
// It moves the inserted blank pages: a blank goes right before the element whose data-blank is a key of
// plan.blanks. It writes the page numbers of [data-pn], and the locators of [data-loc] (tokens {text, primary};
// the primary page as a bold link to the entry).
export function pageApply(plan) {
  const fail = (message) => {
    throw new Error('print: ' + message);
  };
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  for (const el of Array.from(document.querySelectorAll('.wbm-blank[data-inserted]'))) el.remove();
  const targets = new Map();
  for (const el of document.querySelectorAll('[data-blank]')) targets.set(el.getAttribute('data-blank'), el);
  for (const key of plan.blanks) {
    const target = targets.get(key);
    if (!target) fail('there is no page start for ' + key);
    const blank = document.createElement('div');
    blank.className = 'wbm-blank';
    blank.setAttribute('data-inserted', '');
    blank.setAttribute('aria-hidden', 'true');
    target.before(blank);
  }
  for (const el of document.querySelectorAll('[data-pn]')) {
    const key = el.getAttribute('data-pn');
    if (!has(plan.numbers, key)) fail('there is no page number for ' + key);
    el.textContent = plan.numbers[key];
  }
  for (const el of document.querySelectorAll('[data-loc]')) {
    const key = el.getAttribute('data-loc');
    if (!has(plan.locators, key)) fail('there are no index pages for ' + key);
    el.textContent = '';
    plan.locators[key].forEach((token, i) => {
      if (i > 0) el.appendChild(document.createTextNode(', '));
      if (token.primary) {
        const link = document.createElement('a');
        link.className = 'wbm-ix-primary';
        link.setAttribute('href', '#' + key);
        link.textContent = token.text;
        el.appendChild(link);
      } else {
        el.appendChild(document.createTextNode(token.text));
      }
    });
  }
  return {blanks: plan.blanks.length};
}
