// WasBas Handbook build (handbook Part 0 section 5):
//
//   node scripts/wasbas-manual/build.mjs [--html-only] [--check]
//   node scripts/wasbas-manual/build.mjs --no-pdf
//
// Renders documentation/wasbas-manual into the HTML fragments and JSON files of
// ui/wasbas-manual in memory, runs the screenshot and PDF stages (M3) in a full
// build, records hashes in build.json and writes everything at the end.
// --html-only skips the M3 stages; --no-pdf runs the screenshots but not the PDF
// and keeps the pdf entry of build.json (M4b B1); --check compares instead of
// writing. While manual.json says "coverage": "partial", --check only warns about
// a stale PDF and an unresolved [[target]] renders as its text (M4b B1, B2).
// Errors print as "wasbas-manual: <file>:<line>: <message>" or
// "wasbas-manual: <area>: <message>" and exit 1 without writing anything.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { crlfToLf, sha256Hex, sourceHash } from './hash.mjs';
import { loadDevData } from './reference.mjs';
import { jsonText, lineOf, pngSize, readFileOrNull, renderHtml } from './render-html.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..').split(path.sep).join('/');
const MANUAL_FILE = 'documentation/wasbas-manual/manual.json';
const PDF_NAME = 'wasbas-handbook.pdf';
const STALE_HINT = 'run npm run build:wasbas-manual';
const PART_IDS = ['start', 'language', 'media', 'advanced', '3d', 'web', 'reference', 'appendix'];
const CHAPTER_PATH_RE = /^(?:[0-9]{2}-[a-z0-9-]+|ref\/[a-z]|appendix\/[a-f]-[a-z0-9-]+)$/;
const TEXT_OUTPUT_RE = /\.(?:json|html|svg)$/;
const SHOT_FILE_RE = /^ex-[0-9a-f]{16}\.png$/;
const SHOT_TAG = '<img class="wbm-shot" ';
const SIZE_RE = / width="[0-9]+" height="[0-9]+">/;

class BuildFailure extends Error {
  constructor(problems) {
    super(`${problems.length} build error(s)`);
    this.problems = problems;
  }
}

function formatProblem(p) {
  return p.file ? `wasbas-manual: ${p.file}:${p.line}: ${p.message}` : `wasbas-manual: ${p.message}`;
}

function readSourceText(file) {
  const data = readFileOrNull(file);
  if (!data) return null;
  let text = data.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text.replace(/\r\n/g, '\n');
}

function readJsonOrNull(file) {
  const data = readFileOrNull(file);
  if (!data) return null;
  try {
    return JSON.parse(data.toString('utf8'));
  } catch {
    return null;
  }
}

function validateManual(manual, text) {
  const problems = [];
  const fail = (needle, message) => problems.push({ file: MANUAL_FILE, line: lineOf(text, needle), message });
  if (!manual || typeof manual !== 'object' || Array.isArray(manual)) {
    fail('{', 'manual.json must hold an object');
    return problems;
  }
  for (const key of ['title', 'subtitle', 'edition', 'language']) {
    if (typeof manual[key] !== 'string' || !manual[key]) fail(`"${key}"`, `"${key}" must be a non-empty string`);
  }
  if (manual.coverage !== 'partial' && manual.coverage !== 'complete') fail('"coverage"', '"coverage" must be "partial" or "complete"');
  if (!Array.isArray(manual.parts)) {
    fail('"parts"', '"parts" must be a list');
    return problems;
  }
  const seen = new Set();
  for (const part of manual.parts) {
    const id = part && part.id;
    if (!PART_IDS.includes(id)) {
      fail(`"${id}"`, `unknown part id ${JSON.stringify(id)}; use ${PART_IDS.join(', ')}`);
      continue;
    }
    if (seen.has(id)) fail(`"${id}"`, `part ${id} is listed twice`);
    seen.add(id);
    for (const key of ['numeral', 'title', 'color']) {
      if (typeof part[key] !== 'string') fail(`"${id}"`, `part ${id}: "${key}" must be a string`);
    }
    if (!Array.isArray(part.chapters)) {
      fail(`"${id}"`, `part ${id}: "chapters" must be a list`);
      continue;
    }
    for (const chapter of part.chapters) {
      if (typeof chapter !== 'string' || !CHAPTER_PATH_RE.test(chapter)) {
        fail(`"${chapter}"`, `part ${id}: chapter ${JSON.stringify(chapter)} must be NN-slug, ref/<letter> or appendix/<a-f>-slug`);
      }
    }
  }
  return problems;
}

function loadSources(ctx) {
  const manualText = readSourceText(path.join(ctx.srcDir, 'manual.json'));
  if (manualText === null) throw new BuildFailure([{ file: MANUAL_FILE, line: 1, message: 'manual.json is missing' }]);
  let manual;
  try {
    manual = JSON.parse(manualText);
  } catch (err) {
    throw new BuildFailure([{ file: MANUAL_FILE, line: 1, message: `invalid JSON: ${err.message}` }]);
  }
  const problems = validateManual(manual, manualText);
  if (problems.length) throw new BuildFailure(problems);
  ctx.manual = manual;
  ctx.manualText = manualText;
  ctx.sources = new Map();
  for (const part of manual.parts) {
    for (const chapter of part.chapters) {
      const text = readSourceText(path.join(ctx.srcDir, 'en', `${chapter}.md`));
      if (text === null) problems.push({ file: MANUAL_FILE, line: lineOf(manualText, `"${chapter}"`), message: `chapter file en/${chapter}.md does not exist` });
      else ctx.sources.set(chapter, { file: `en/${chapter}.md`, text });
    }
  }
  if (problems.length) throw new BuildFailure(problems);
  const dev = loadDevData(ctx.root, ctx.tmpDir);
  ctx.wasbasDev = dev.exe;
  ctx.reference = dev.reference;
  ctx.diagnostics = dev.diagnostics;
  ctx.sourceHash = sourceHash(ctx.root, dev.referenceRaw, dev.diagnosticsRaw);
}

// refreshShotSizes sets width and height of img.wbm-shot from the PNGs the
// screenshot stage put into ctx.outputs in this build (CR-M1-7).
function refreshShotSizes(ctx) {
  for (const ex of ctx.examples.examples) {
    if (!ex.image || !ctx.outputs.has(ex.image)) continue;
    const size = pngSize(ctx.outputs.get(ex.image));
    const rel = `chapters/${ex.chapter}.html`;
    const html = ctx.outputs.get(rel);
    if (!size || typeof html !== 'string') continue;
    const src = `src="/wasbas-manual/${ex.image}"`;
    const pieces = html.split(SHOT_TAG).map((piece) => (piece.startsWith(src) ? piece.replace(SIZE_RE, ` width="${size.width}" height="${size.height}">`) : piece));
    ctx.outputs.set(rel, pieces.join(SHOT_TAG));
  }
}

// pdfInputHash is the build.json pdf.inputHash: SHA-256 over the sourceHash line and one
// "<path> <sha256 of the LF-normalized bytes>" line for every text output except build.json,
// sorted by path, each line ending in LF. Screenshots are not in it (their names come from
// examples.json). internal/wasbas/manual/fresh_test.go recomputes it from the files on disk.
function pdfInputHash(ctx) {
  const lines = [ctx.sourceHash];
  const rels = [...ctx.outputs.keys()].filter((rel) => rel !== 'build.json' && TEXT_OUTPUT_RE.test(rel)).sort();
  for (const rel of rels) {
    const data = ctx.outputs.get(rel);
    lines.push(`${rel} ${sha256Hex(crlfToLf(typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data)))}`);
  }
  return sha256Hex(Buffer.from(lines.map((line) => line + String.fromCharCode(10)).join(''), 'utf8'));
}

// writeBuildInfo adds build.json to ctx.outputs (CR-M1-6, CR-M3-2, CR-M3-4). A full build records the screenshots
// and the new PDF. --no-pdf records the screenshots and keeps the old pdf entry (M4b B1). --html-only and --check
// keep both as committed.
async function writeBuildInfo(ctx) {
  const previous = readJsonOrNull(path.join(ctx.outDir, 'build.json'));
  let images = previous && previous.images && typeof previous.images === 'object' ? previous.images : {};
  let pdf = previous && previous.pdf ? previous.pdf : null;
  if (!ctx.options.htmlOnly && !ctx.options.check) {
    const problems = [];
    const sums = {};
    for (const ex of ctx.examples.examples) {
      if (!ex.image || sums[ex.image]) continue;
      const data = ctx.outputs.get(ex.image) || readFileOrNull(path.join(ctx.outDir, ex.image));
      if (data) sums[ex.image] = sha256Hex(data);
      else problems.push({ file: `documentation/wasbas-manual/${ex.source}`, line: ex.line, message: `screenshot ${ex.image} is missing` });
    }
    const pdfData = ctx.outputs.get(PDF_NAME);
    if (!ctx.options.noPdf && (!pdfData || !ctx.pdfInfo)) problems.push({ file: '', line: 0, message: `build: the full build has no ${PDF_NAME}; the M3 stages are not installed yet, use --html-only` });
    if (problems.length) throw new BuildFailure(problems);
    images = Object.fromEntries(Object.keys(sums).sort().map((key) => [key, sums[key]]));
    if (!ctx.options.noPdf) {
      pdf = { sha256: sha256Hex(pdfData), pages: ctx.pdfInfo.pages, inputHash: pdfInputHash(ctx) };
    } else if (!pdf || pdf.inputHash !== pdfInputHash(ctx)) {
      ctx.log(`--no-pdf keeps the old ${PDF_NAME}, which is now stale; ${STALE_HINT} at the end of the part`);
    }
  } else if (ctx.options.htmlOnly) {
    ctx.log(`--html-only keeps the old screenshots and PDF; use --no-pdf for a new graphics example, and ${STALE_HINT} for a fresh PDF`);
  }
  ctx.outputs.set('build.json', jsonText({ version: 1, sourceHash: ctx.sourceHash, images, pdf }));
}

async function runStages(ctx) {
  loadSources(ctx);
  const problems = renderHtml(ctx);
  if (problems.length) throw new BuildFailure(problems);
  if (!ctx.options.htmlOnly && !ctx.options.check) {
    // M3 stages (Part 0 §5.3), loaded only when they run: --html-only and --check never start Chrome, and
    // --no-pdf (M4b B1) renders the missing screenshots but never loads pdf.js.
    const {renderScreenshots} = await import('./screenshots.mjs');
    const shots = await renderScreenshots(ctx);
    ctx.log(`screenshots: ${shots.rendered} rendered, ${shots.kept} kept`);
    if (!ctx.options.noPdf) {
      const {renderPdf} = await import('./pdf.mjs');
      ctx.pdfInfo = await renderPdf(ctx);
      ctx.log(`pdf: ${ctx.pdfInfo.pages} pages, ${ctx.pdfInfo.bytes} bytes`);
    }
  }
  refreshShotSizes(ctx);
  await writeBuildInfo(ctx);
}

function listFiles(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  } catch {
    return [];
  }
}

// staleFiles lists generated files on disk that this build no longer produces:
// chapter fragments and figures always, screenshots only after a full build.
function staleFiles(ctx, includeShots) {
  const stale = [];
  for (const name of listFiles(path.join(ctx.outDir, 'chapters'))) {
    if (!ctx.outputs.has(`chapters/${name}`)) stale.push(`chapters/${name}`);
  }
  const shots = new Set(ctx.examples.examples.map((ex) => ex.image).filter(Boolean));
  for (const name of listFiles(path.join(ctx.outDir, 'img'))) {
    const rel = `img/${name}`;
    if (name.endsWith('.svg') && !ctx.outputs.has(rel)) stale.push(rel);
    else if (includeShots && SHOT_FILE_RE.test(name) && !shots.has(rel)) stale.push(rel);
  }
  return stale;
}

function writeOutputs(ctx) {
  for (const [rel, data] of ctx.outputs) {
    const file = path.join(ctx.outDir, rel);
    const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const current = readFileOrNull(file);
    if (current && current.equals(bytes)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  }
  for (const rel of staleFiles(ctx, !ctx.options.htmlOnly)) fs.rmSync(path.join(ctx.outDir, rel), { force: true });
}

// checkPdfAndImages reports the freshness gaps an --html-only or --no-pdf build leaves, as {errors, warnings}:
//   - a screenshot that examples.json names but build.json or the disk lacks: an error;
//   - no pdf entry in build.json: an error;
//   - a PDF built from other text outputs (pdf.inputHash differs, F1): a warning while manual.json says
//     "coverage": "partial", an error when it says "complete" (M4b B1).
function checkPdfAndImages(ctx) {
  const errors = [];
  const warnings = [];
  const info = readJsonOrNull(path.join(ctx.outDir, 'build.json')) || {};
  const recorded = info.images && typeof info.images === 'object' ? info.images : {};
  for (const image of new Set(ctx.examples.examples.map((ex) => ex.image).filter(Boolean))) {
    if (!Object.prototype.hasOwnProperty.call(recorded, image)) errors.push(`screenshot ui/wasbas-manual/${image} is not in build.json images; the screenshots are stale (--no-pdf renders them)`);
    else if (!readFileOrNull(path.join(ctx.outDir, image))) errors.push(`screenshot ui/wasbas-manual/${image} is missing on disk; the screenshots are stale (--no-pdf renders them)`);
  }
  if (!info.pdf || typeof info.pdf !== 'object') {
    errors.push('build.json has no pdf entry; the PDF is stale');
  } else if (info.pdf.inputHash !== pdfInputHash(ctx)) {
    const message = `${PDF_NAME} was built from other text outputs (pdf.inputHash differs); the PDF is stale`;
    if (ctx.manual.coverage === 'complete') errors.push(message);
    else warnings.push(message);
  }
  return { errors, warnings };
}

function checkOutputs(ctx) {
  const differing = [];
  for (const [rel, data] of ctx.outputs) {
    const current = readFileOrNull(path.join(ctx.outDir, rel));
    const wanted = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const same = Boolean(current) && (TEXT_OUTPUT_RE.test(rel) ? crlfToLf(current).equals(crlfToLf(wanted)) : current.equals(wanted));
    if (!same) differing.push(rel);
  }
  differing.push(...staleFiles(ctx, false));
  const { errors, warnings } = checkPdfAndImages(ctx);
  for (const message of warnings) ctx.log(`warning: ${message}; coverage is partial, so the full build at the end of the part refreshes it`);
  if (!differing.length && !errors.length) {
    ctx.log(warnings.length ? 'up to date, except the PDF' : 'up to date');
    return 0;
  }
  for (const rel of differing.sort()) console.error(`wasbas-manual: ui/wasbas-manual/${rel} is stale`);
  for (const message of errors) console.error(`wasbas-manual: ${message}`);
  console.error(`wasbas-manual: ${differing.length + errors.length} problem(s): ${STALE_HINT}`);
  return 1;
}

function removeTmp(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // A locked temporary file must not fail the build; the OS cleans its temp folder.
  }
}

async function main(argv) {
  const options = { htmlOnly: false, noPdf: false, check: false };
  for (const arg of argv) {
    if (arg === '--html-only') options.htmlOnly = true;
    else if (arg === '--no-pdf') options.noPdf = true;
    else if (arg === '--check') options.check = true;
    else {
      console.error(`wasbas-manual: build: unknown option ${arg}; use --html-only, --no-pdf or --check`);
      return 1;
    }
  }
  if (options.noPdf && (options.htmlOnly || options.check)) {
    console.error('wasbas-manual: build: --no-pdf cannot be combined with --html-only or --check');
    return 1;
  }
  const ctx = {
    root: ROOT,
    srcDir: `${ROOT}/documentation/wasbas-manual`,
    outDir: `${ROOT}/ui/wasbas-manual`,
    manual: null,
    reference: null,
    diagnostics: null,
    outputs: new Map(),
    toc: null,
    index: null,
    examples: null,
    search: null,
    options,
    tmpDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wasbas-manual-')).split(path.sep).join('/'),
    wasbasDev: '',
    pdfInfo: null,
    log: (message) => console.log(`wasbas-manual: ${message}`),
  };
  try {
    await runStages(ctx);
    if (options.check) return checkOutputs(ctx);
    writeOutputs(ctx);
    ctx.log(`wrote ui/wasbas-manual (${ctx.outputs.size} files, ${ctx.examples.examples.length} examples)`);
    return 0;
  } catch (err) {
    if (err instanceof BuildFailure) {
      for (const p of err.problems) console.error(formatProblem(p));
    } else {
      console.error(`wasbas-manual: ${err && err.message ? err.message : String(err)}`);
    }
    return 1;
  } finally {
    removeTmp(ctx.tmpDir);
  }
}

process.exitCode = await main(process.argv.slice(2));
