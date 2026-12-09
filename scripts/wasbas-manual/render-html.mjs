// Assembles the WasBas Handbook outputs (Part 0 section 6) from the chapters
// that manual.json lists: chapter fragments, toc.json, index.json,
// examples.json, search.json and the copied figures. buildManual is pure (all
// input passed in, outputs returned as a Map); renderHtml is the build stage.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { normalizeContent } from './hash.mjs';
import { createHighlighter, escapeHtml } from './highlight.mjs';
import { clipText, createLookups, createMarkdown, namesForAnchor, namesForName, parseFrontMatter } from './markdown.mjs';

const SRC_PREFIX = 'documentation/wasbas-manual/';
const MANUAL_FILE = `${SRC_PREFIX}manual.json`;
const DEFAULT_SHOT = { width: 640, height: 360 };
const SCREEN_RE = /^[ \t]*Screen[ \t]+([0-9]+)[ \t]*,[ \t]*([0-9]+)[ \t]*(?:'.*)?$/im;

/** lineOf returns the 1-based line of the first occurrence of needle, or 1. */
export function lineOf(text, needle) {
  const s = String(text);
  const at = s.indexOf(needle);
  return at < 0 ? 1 : s.slice(0, at).split('\n').length;
}

/** jsonText is two-space JSON with a final newline (Part 0 section 6). */
export function jsonText(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function readFileOrNull(file) {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

/** pngSize reads width and height from a PNG header, or returns null. */
export function pngSize(data) {
  if (!data || data.length < 24) return null;
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (buf.readUInt32BE(0) !== 0x89504e47 || buf.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** guessShotSize: the committed PNG, else a literal "Screen w, h", else 640x360 (CR-M1-7). */
export function guessShotSize(outDir, example) {
  const fromPng = pngSize(readFileOrNull(path.join(outDir, example.image)));
  if (fromPng) return fromPng;
  for (const f of example.files) {
    const m = SCREEN_RE.exec(f.text);
    if (m) return { width: Number(m[1]), height: Number(m[2]) };
  }
  return { ...DEFAULT_SHOT };
}

/**
 * chapterLabels returns {label, head, caption, id} for a chapter path in a
 * part: label for toc.json ("7", "Reference F", "Appendix A"), head for the
 * chapter head ("Chapter 7", ...), caption key for "Example <key>.<n>"
 * (CR-M1-8) and the required front matter id ('' when free). null when the
 * path does not fit the part.
 */
export function chapterLabels(partId, chapterPath) {
  if (partId === 'reference') {
    const m = /^ref\/([a-z])$/.exec(chapterPath);
    if (!m) return null;
    const letter = m[1].toUpperCase();
    return { label: `Reference ${letter}`, head: `Reference ${letter}`, caption: letter, id: `reference-${m[1]}` };
  }
  if (partId === 'appendix') {
    const m = /^appendix\/([a-f])-[a-z0-9-]+$/.exec(chapterPath);
    if (!m) return null;
    const letter = m[1].toUpperCase();
    return { label: `Appendix ${letter}`, head: `Appendix ${letter}`, caption: letter, id: '' };
  }
  const m = /^([0-9]{2})-[a-z0-9-]+$/.exec(chapterPath);
  if (!m) return null;
  const number = String(Number(m[1]));
  return { label: number, head: `Chapter ${number}`, caption: number, id: '' };
}

/**
 * assetsDigestOf hashes every file of the runtime assets directory (the one the screenshot harness serves
 * as /__assets/), sorted by relative path: name NUL bytes NUL, text files with LF line ends. '' when the
 * directory is missing or empty.
 */
export function assetsDigestOf(dir) {
  const files = [];
  const walk = (rel) => {
    let entries;
    try {
      entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) files.push(child);
    }
  };
  walk('');
  if (!files.length) return '';
  files.sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));
  const hash = createHash('sha256');
  for (const rel of files) {
    hash.update(Buffer.from(rel, 'utf8'));
    hash.update(Buffer.from([0]));
    hash.update(normalizeContent(rel, fs.readFileSync(path.join(dir, rel))));
    hash.update(Buffer.from([0]));
  }
  return hash.digest('hex');
}

function exampleJson(ex) {
  return {
    id: ex.id,
    chapter: ex.chapter,
    source: ex.source,
    line: ex.line,
    title: ex.title,
    files: ex.files.map((f) => ({ name: f.name, text: f.text })),
    mode: ex.mode,
    stdin: ex.stdin,
    keys: ex.keys,
    hold: ex.hold.map((p) => ({ frame: p.frame, key: p.key, hold: p.hold })),
    frames: ex.frames,
    output: ex.output,
    error: ex.error,
    runtimeError: ex.runtimeError,
    image: ex.image,
  };
}

/**
 * pendingLines turns the pending cross references of a partial manual into the build log lines of M4b B2,
 * "pending link <target> (<file>:<line>)": one per distinct target (case-insensitive, as names are), at its first
 * occurrence, in document order.
 */
function pendingLines(pending) {
  const seen = new Set();
  const lines = [];
  for (const p of pending) {
    const key = p.target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`pending link ${p.target} (${SRC_PREFIX}${p.file}:${p.line})`);
  }
  return lines;
}

/**
 * buildManual renders the whole manual in memory. sources maps a chapter path
 * ("07-loops") to {file: "en/07-loops.md", text}; readAsset(name) returns
 * the bytes of assets/<name> or null; shotSize(example) gives the screenshot
 * size. Returns {problems} or {problems: [], outputs, toc, index, examples, search, pending}.
 * While manual.coverage is "partial" an unresolved cross reference renders as its text and pending holds one log
 * line per distinct target; with "complete" it is a problem (M4b B2).
 */
export function buildManual({ manual, manualText, sources, reference, diagnostics, readAsset, shotSize, assetsDigest = '' }) {
  const problems = [];
  const pendingLinks = manual.coverage === 'partial';
  const pending = [];
  const atSource = (p) => ({ file: SRC_PREFIX + p.file, line: p.line, message: p.message });
  const lookups = createLookups(reference, diagnostics);
  const md = createMarkdown({ lookups, highlight: createHighlighter(reference), assetsDigest });

  const chapters = [];
  const ids = new Map();
  for (const part of manual.parts) {
    for (const chapterPath of part.chapters) {
      const where = { file: MANUAL_FILE, line: lineOf(manualText, `"${chapterPath}"`) };
      const labels = chapterLabels(part.id, chapterPath);
      if (!labels) {
        problems.push({ ...where, message: `chapter "${chapterPath}" does not fit part ${part.id}` });
        continue;
      }
      const source = sources.get(chapterPath);
      if (!source) {
        problems.push({ ...where, message: `chapter file en/${chapterPath}.md is missing` });
        continue;
      }
      const front = parseFrontMatter(source.text, source.file);
      if (front.errors.length) {
        problems.push(...front.errors.map(atSource));
        continue;
      }
      const file = SRC_PREFIX + source.file;
      if (labels.id && front.id !== labels.id) problems.push({ file, line: 2, message: `the id of ${chapterPath} must be ${labels.id}` });
      if (ids.has(front.id)) problems.push({ file, line: 2, message: `chapter id ${front.id} is already used by ${ids.get(front.id)}` });
      ids.set(front.id, file);
      const parsed = md.parseChapter({ file: source.file, chapterId: front.id, captionKey: labels.caption, body: front.body });
      problems.push(...parsed.errors.map(atSource));
      chapters.push({ part, labels, front, parsed, file });
    }
  }
  if (problems.length) return { problems };

  const anchors = new Map();
  for (const ch of chapters) {
    for (const a of [{ id: ch.front.id, title: ch.front.title, line: 2 }, ...ch.parsed.anchors]) {
      const prev = anchors.get(a.id);
      if (prev) problems.push({ file: ch.file, line: a.line, message: `anchor ${a.id} is already defined at ${prev.file}:${prev.line}` });
      else anchors.set(a.id, { chapter: ch.front.id, title: a.title, file: ch.file, line: a.line });
    }
  }
  const names = new Map();
  const addName = (name, anchor, file, line) => {
    const prev = names.get(name);
    if (!prev) names.set(name, { anchor, file, line });
    else if (prev.anchor !== anchor) problems.push({ file, line, message: `name '${name}' already points to ${prev.anchor} (${prev.file}:${prev.line})` });
  };
  for (const ch of chapters) {
    for (const a of ch.parsed.anchors) for (const name of namesForAnchor(a.id, lookups)) addName(name, a.id, ch.file, a.line);
    for (const n of ch.parsed.names) for (const name of namesForName(n.name, lookups)) addName(name, n.anchor, ch.file, n.line);
  }
  if (problems.length) return { problems };

  const resolve = (target) => {
    if (anchors.has(target)) return target;
    const hit = names.get(target.toLowerCase());
    return hit ? hit.anchor : null;
  };
  const hasAnchor = (id) => anchors.has(id);
  const outputs = new Map();
  const examples = [];
  const docs = [];
  const figures = new Map();
  for (const ch of chapters) {
    const rendered = md.renderChapter(ch.parsed, { resolve, hasAnchor, shotSize, pendingLinks });
    problems.push(...rendered.errors.map(atSource));
    pending.push(...rendered.pending);
    const id = escapeHtml(ch.front.id);
    const head = `<article class="wbm-chapter" data-chapter="${id}" data-part="${escapeHtml(ch.part.id)}">\n`
      + `<header class="wbm-chapter-head"><p class="wbm-chapter-label">${escapeHtml(ch.labels.head)}</p><h1 id="${id}">${escapeHtml(ch.front.title)}</h1><p class="wbm-chapter-summary">${escapeHtml(ch.front.summary)}</p></header>\n`;
    outputs.set(`chapters/${ch.front.id}.html`, `${head}${rendered.html}</article>\n`);
    for (const img of ch.parsed.images) if (!figures.has(img.name)) figures.set(img.name, { file: ch.file, line: img.line });
    for (const ex of ch.parsed.examples) examples.push(exampleJson(ex));
    docs.push({ id: ch.front.id, chapter: ch.front.id, kind: 'chapter', title: ch.front.title, text: clipText(ch.front.summary), words: '' });
    for (const d of ch.parsed.docs) docs.push({ id: d.id, chapter: d.chapter, kind: d.kind, title: d.title, text: d.text, words: d.words });
  }
  for (const [name, where] of figures) {
    const data = readAsset(name);
    if (data) outputs.set(`img/${name}`, data);
    else problems.push({ file: where.file, line: where.line, message: `figure assets/${name} does not exist` });
  }
  if (problems.length) return { problems };

  const toc = { version: 1, title: manual.title, subtitle: manual.subtitle, edition: manual.edition, language: manual.language, parts: [] };
  for (const part of manual.parts) {
    const list = chapters.filter((ch) => ch.part === part);
    if (!list.length) continue;
    toc.parts.push({
      id: part.id,
      numeral: part.numeral,
      title: part.title,
      color: part.color,
      chapters: list.map((ch) => ({
        id: ch.front.id,
        label: ch.labels.label,
        title: ch.front.title,
        summary: ch.front.summary,
        file: `chapters/${ch.front.id}.html`,
        sections: ch.parsed.sections.map((s) => ({ id: s.id, title: s.title, level: s.level })),
      })),
    });
  }
  const index = { version: 1, anchors: {}, names: {} };
  for (const [anchorId, a] of anchors) index.anchors[anchorId] = { chapter: a.chapter, title: a.title };
  for (const name of [...names.keys()].sort()) index.names[name] = names.get(name).anchor;
  const examplesDoc = { version: 1, examples };
  const search = { version: 1, docs };
  outputs.set('toc.json', jsonText(toc));
  outputs.set('index.json', jsonText(index));
  outputs.set('examples.json', jsonText(examplesDoc));
  outputs.set('search.json', jsonText(search));
  return { problems: [], outputs, toc, index, examples: examplesDoc, search, pending: pendingLines(pending) };
}

/** renderHtml is the HTML stage: fills ctx.outputs, ctx.toc, ctx.index, ctx.examples and ctx.search. */
export function renderHtml(ctx) {
  const result = buildManual({
    manual: ctx.manual,
    manualText: ctx.manualText,
    sources: ctx.sources,
    reference: ctx.reference,
    diagnostics: ctx.diagnostics,
    readAsset: (name) => readFileOrNull(path.join(ctx.srcDir, 'assets', name)),
    shotSize: (example) => guessShotSize(ctx.outDir, example),
    assetsDigest: assetsDigestOf(path.join(ctx.srcDir, 'assets')),
  });
  if (result.problems.length) return result.problems;
  for (const line of result.pending) ctx.log(line);
  for (const [rel, data] of result.outputs) ctx.outputs.set(rel, data);
  ctx.toc = result.toc;
  ctx.index = result.index;
  ctx.examples = result.examples;
  ctx.search = result.search;
  return [];
}
