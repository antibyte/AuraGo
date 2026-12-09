// Source hash of the WasBas Handbook (Part 0 section 10.2). The Go test
// internal/wasbas/manual/fresh_test.go computes the same value; both unit tests
// pin the hashed byte stream of one fixed input (CR-M1-1).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SOURCE_DIR = 'documentation/wasbas-manual';
const SCRIPT_DIR = 'scripts/wasbas-manual';
const CONTENT_CSS = 'ui/css/wasbas-manual-content.css';
const TEXT_EXTS = new Set(['.md', '.json', '.svg', '.mjs', '.css', '.html']);
const SCRIPT_EXTS = new Set(['.mjs', '.css', '.html']);

/** extOf returns the lower-case extension of the last path segment ('' without one). */
export function extOf(rel) {
  const base = rel.slice(rel.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : '';
}

/** crlfToLf turns every CR LF pair into LF, byte for byte. */
export function crlfToLf(data) {
  return Buffer.from(Buffer.from(data).toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
}

/** normalizeContent applies crlfToLf to text files (.md .json .svg .mjs .css .html). */
export function normalizeContent(rel, data) {
  return TEXT_EXTS.has(extOf(rel)) ? crlfToLf(data) : Buffer.from(data);
}

/** hashedPaths lists the hashed files as repo-relative paths with forward slashes. */
export function hashedPaths(root) {
  const out = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) out.push(child);
    }
  };
  if (fs.existsSync(path.join(root, SOURCE_DIR))) walk(SOURCE_DIR);
  for (const entry of fs.readdirSync(path.join(root, SCRIPT_DIR), { withFileTypes: true })) {
    if (entry.isFile() && SCRIPT_EXTS.has(extOf(entry.name))) out.push(`${SCRIPT_DIR}/${entry.name}`);
  }
  if (fs.existsSync(path.join(root, CONTENT_CSS))) out.push(CONTENT_CSS);
  return out;
}

/**
 * hashInput builds the hashed stream: for each file sorted by path bytes,
 * path NUL content NUL; then "reference" NUL reference NUL "diagnostics" NUL
 * diagnostics NUL.
 */
export function hashInput(files, referenceBytes, diagnosticsBytes) {
  const sorted = [...files].sort((a, b) => Buffer.compare(Buffer.from(a.path, 'utf8'), Buffer.from(b.path, 'utf8')));
  const nul = Buffer.from([0]);
  const parts = [];
  for (const f of sorted) parts.push(Buffer.from(f.path, 'utf8'), nul, normalizeContent(f.path, f.data), nul);
  parts.push(Buffer.from('reference', 'utf8'), nul, Buffer.from(referenceBytes), nul);
  parts.push(Buffer.from('diagnostics', 'utf8'), nul, Buffer.from(diagnosticsBytes), nul);
  return Buffer.concat(parts);
}

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

/** sourceHash is the build.json sourceHash of the tree under root. */
export function sourceHash(root, referenceBytes, diagnosticsBytes) {
  const files = hashedPaths(root).map((rel) => ({ path: rel, data: fs.readFileSync(path.join(root, rel)) }));
  return sha256Hex(hashInput(files, referenceBytes, diagnosticsBytes));
}
