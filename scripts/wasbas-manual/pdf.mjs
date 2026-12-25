// PDF stage of the handbook build (Part 0 §5.3, §9.4, H-7, H-8). renderPdf builds the print HTML (print-html.mjs),
// serves it with serve.mjs, prepares it in headless Chrome (pagePrepare) and runs the page pass:
//   1. print with the document outline;
//   2. read the outline, the named destinations and the link annotations back with pdf.js;
//   3. zip the outline with the HTML headings and plan the blank pages (Contents, part pages, chapter openers and
//      the index on right-hand pages, an even last page) and the page numbers of the contents, the openers and
//      the index;
//   4. apply the plan in the page (pageApply) and print again.
// It stops when a print confirms the plan it was made with (at most three prints) and fails otherwise. The final
// PDF is packed losslessly and checked: outline present, 1-2000 pages, every font embedded, metadata title = toc.json title. Page
// numbers are the viewer's page numbers from the cover on (H-8).
import {isDeepStrictEqual} from 'node:util';
import {PDFDocument, ParseSpeeds} from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {launchChrome} from './chrome.mjs';
import {formatLocators, pageShifter, planPages, zipOutline} from './pages.mjs';
import {LAST_KEY, PRINT_PATH, VIEW_HEIGHT_PX, VIEW_WIDTH_PX, buildPrintHtml, inPageCall, pageApply, pagePrepare} from './print-html.mjs';
import {startServer} from './serve.mjs';

const MAX_PRINTS = 3;
const MAX_PAGES = 2000;
const PREPARE_TIMEOUT_MS = 180000;
const APPLY_TIMEOUT_MS = 60000;
const FONT_TIMEOUT_MS = 20000;

function openPdf(bytes) {
  return pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    fontExtraProperties: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
}

// destPage returns the 1-based page of a destination (a name or an explicit array), or 0.
async function destPage(doc, dest) {
  const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
  if (!Array.isArray(explicit) || explicit[0] === null || explicit[0] === undefined) return 0;
  if (Number.isInteger(explicit[0])) return explicit[0] + 1;
  return (await doc.getPageIndex(explicit[0])) + 1;
}

// measure reads a print back. It returns:
//   - numPages;
//   - the outline flattened in document order ({title, page});
//   - the page of every named destination among anchors;
//   - every link annotation to a named destination ({page, anchor});
//   - all named destinations and tagging flags for comparison after compression.
async function measure(bytes, anchors) {
  const doc = await openPdf(bytes);
  try {
    const outline = [];
    const walk = async (items) => {
      for (const item of items || []) {
        outline.push({title: String(item.title || ''), page: await destPage(doc, item.dest)});
        await walk(item.items);
      }
    };
    await walk(await doc.getOutline());
    const named = (await doc.getDestinations()) || {};
    const dests = new Map();
    for (const anchor of anchors) {
      if (!Object.prototype.hasOwnProperty.call(named, anchor)) continue;
      const page = await destPage(doc, named[anchor]);
      if (page > 0) dests.set(anchor, page);
    }
    const links = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      for (const annotation of await page.getAnnotations()) {
        if (annotation.subtype === 'Link' && typeof annotation.dest === 'string') links.push({page: n, anchor: annotation.dest});
      }
      page.cleanup();
    }
    return {numPages: doc.numPages, outline, dests, links, named, markInfo: await doc.getMarkInfo()};
  } finally {
    await doc.loadingTask.destroy();
  }
}

// planBook turns a measured print into the plan for the next print: {blanks, numbers, locators}. applied is the
// plan the measured print was made with.
//   - An index entry's primary page is its heading's page, else its named destination, else the page of the
//     nearest heading before it.
//   - Its secondary pages are the links to it from the body pages of Part I-IV chapters.
function planBook(book, prepared, measured, applied) {
  const headingPages = zipOutline(measured.outline, prepared.headings);
  const before = new Set(applied.blanks);
  const items = prepared.headings.map((h) => ({key: h.id, page: headingPages.get(h.id), parity: book.parity[h.id] || '', blank: before.has(h.id)}));
  items.push({key: LAST_KEY, page: measured.numPages, parity: 'even', blank: before.has(LAST_KEY)});
  const plan = planPages(items);
  const shift = pageShifter(items, plan);
  const numbers = {};
  for (const id of book.pnAnchors) {
    const page = plan.pages.get(id);
    if (!page) throw new Error('pdf: there is no page for #' + id);
    numbers[id] = String(page);
  }
  const starts = items.filter((it) => it.parity === 'odd');
  const tutorial = new Set(book.tutorialChapterIds);
  const indexed = new Set(book.indexAnchors);
  const mentions = new Map();
  for (const link of measured.links) {
    if (!indexed.has(link.anchor)) continue;
    let start = null;
    for (const s of starts) {
      if (s.page > link.page) break;
      start = s;
    }
    if (!start || !tutorial.has(start.key) || link.page === start.page) continue;
    if (!mentions.has(link.anchor)) mentions.set(link.anchor, []);
    mentions.get(link.anchor).push(shift(link.page));
  }
  const locators = {};
  for (const anchor of book.indexAnchors) {
    let primary = plan.pages.get(anchor);
    if (!primary && measured.dests.has(anchor)) primary = shift(measured.dests.get(anchor));
    if (!primary) primary = plan.pages.get(prepared.anchorHeadings[anchor]);
    if (!primary) throw new Error('pdf: there is no page for the index entry #' + anchor);
    locators[anchor] = formatLocators(primary, mentions.get(anchor) || []);
  }
  return {blanks: [...plan.blanks].sort(), numbers, locators};
}

function planText(plan) {
  return JSON.stringify({blanks: plan.blanks, numbers: plan.numbers, locators: plan.locators});
}

function planDiff(a, b) {
  const out = [];
  if (JSON.stringify(a.blanks) !== JSON.stringify(b.blanks)) out.push('blank pages before [' + a.blanks.join(', ') + '] then [' + b.blanks.join(', ') + ']');
  for (const key of Object.keys(b.numbers)) {
    if (a.numbers[key] !== b.numbers[key]) out.push('#' + key + ' ' + a.numbers[key] + ' then ' + b.numbers[key]);
  }
  for (const key of Object.keys(b.locators)) {
    if (JSON.stringify(a.locators[key]) !== JSON.stringify(b.locators[key])) out.push('index #' + key);
  }
  return out.slice(0, 8).join('; ');
}

function fontObject(page, id) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('pdf: the font ' + id + ' did not load')), FONT_TIMEOUT_MS);
    page.commonObjs.get(id, (font) => {
      clearTimeout(timer);
      resolve(font);
    });
  });
}

// verify is §9.4 step 5. A font counts as embedded when pdf.js found its font file, or when it is a Type 3 font
// (glyph outlines in the PDF itself). A failed font load reaches commonObjs as an error string.
async function verify(bytes, title) {
  const doc = await openPdf(bytes);
  try {
    const outline = await doc.getOutline();
    if (!Array.isArray(outline) || outline.length === 0) throw new Error('pdf: the PDF has no outline');
    if (doc.numPages < 1 || doc.numPages > MAX_PAGES) throw new Error('pdf: ' + doc.numPages + ' pages is outside 1 to ' + MAX_PAGES);
    const meta = await doc.getMetadata();
    const got = meta && meta.info ? meta.info.Title : undefined;
    if (got !== title) throw new Error('pdf: the metadata title is ' + JSON.stringify(got) + ', expected ' + JSON.stringify(title));
    const fonts = new Map();
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const ops = await page.getOperatorList();
      for (let i = 0; i < ops.fnArray.length; i++) {
        if (ops.fnArray[i] !== pdfjs.OPS.setFont) continue;
        const id = ops.argsArray[i][0];
        if (!fonts.has(id)) fonts.set(id, await fontObject(page, id));
      }
      page.cleanup();
    }
    if (fonts.size === 0) throw new Error('pdf: the PDF uses no fonts');
    const missing = [...fonts]
      .filter(([, font]) => !font || typeof font !== 'object' || !(font.isType3Font || !font.missingFile))
      .map(([id]) => id);
    if (missing.length) throw new Error('pdf: fonts not embedded: ' + missing.join(', '));
    return {fonts: fonts.size, type3: [...fonts.values()].filter((font) => font.isType3Font).length};
  } finally {
    await doc.loadingTask.destroy();
  }
}

// baseFontNames lists the BaseFont names in the PDF's font dictionaries, without subset prefix, for the log.
function baseFontNames(bytes) {
  const names = new Set();
  for (const m of bytes.toString('latin1').matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_.#-]+)/g)) names.add(m[1].replace(/^[A-Z]{6}\+/, ''));
  return [...names].sort();
}

// Chrome leaves hundreds of thousands of accessibility and navigation objects in
// plain text. Pack them into compressed PDF object streams without re-encoding
// page content, fonts or images. Keep the original if packing would not help.
export async function compressPdf(bytes) {
  const doc = await PDFDocument.load(bytes, {
    updateMetadata: false,
    throwOnInvalidObject: true,
    parseSpeed: ParseSpeeds.Fastest,
  });
  const packed = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    updateFieldAppearances: false,
    objectsPerTick: Infinity,
  });
  return packed.length < bytes.length ? Buffer.from(packed) : bytes;
}

// renderPdf(ctx) writes ctx.outputs 'wasbas-handbook.pdf' and returns {pages, bytes}.
export async function renderPdf(ctx) {
  const book = buildPrintHtml(ctx);
  const server = await startServer(ctx);
  let browser = null;
  try {
    server.setPage(PRINT_PATH, book.html);
    browser = await launchChrome({log: ctx.log});
    const page = await browser.newPage();
    await page.setViewport(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
    await page.navigate(server.origin + PRINT_PATH);
    const prepared = await page.evaluate(inPageCall(pagePrepare, book.prepareData), PREPARE_TIMEOUT_MS);
    let applied = {blanks: [], numbers: {}, locators: {}};
    let final = null;
    for (let print = 1; print <= MAX_PRINTS; print++) {
      if (print > 1) await page.evaluate(inPageCall(pageApply, applied), APPLY_TIMEOUT_MS);
      const bytes = await page.printPdf();
      const measured = await measure(bytes, book.indexAnchors);
      const next = planBook(book, prepared, measured, applied);
      ctx.log('pdf: print ' + print + ': ' + measured.numPages + ' pages, ' + next.blanks.length + ' blank pages planned');
      if (print > 1 && planText(next) === planText(applied)) {
        final = {bytes, measured};
        break;
      }
      if (print === MAX_PRINTS) {
        throw new Error('pdf: the page numbers did not settle after ' + MAX_PRINTS + ' prints: ' + planDiff(applied, next));
      }
      applied = next;
    }
    if (book.indexAnchors.length > 0 && final.measured.links.length === 0) {
      ctx.log('pdf: the PDF has no links to named destinations; the index lists the entry pages only');
    }
    const bytes = await compressPdf(final.bytes);
    ctx.log('pdf: lossless compression: ' + final.bytes.length + ' -> ' + bytes.length + ' bytes');
    if (bytes !== final.bytes && !isDeepStrictEqual(await measure(bytes, book.indexAnchors), final.measured)) {
      throw new Error('pdf: compression changed the page count, outline, destinations, links or tagging flags');
    }
    const checked = await verify(bytes, book.title);
    ctx.log('pdf: ' + checked.fonts + ' fonts embedded (' + checked.type3 + ' as Type 3): ' + (baseFontNames(final.bytes).join(', ') || 'no BaseFont names'));
    if (page.errors.length) throw new Error('pdf: the print page threw: ' + page.errors[0]);
    ctx.outputs.set('wasbas-handbook.pdf', bytes);
    return {pages: final.measured.numPages, bytes: bytes.length};
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
