// WasBas feature probes (Part 0 §10): one tiny module per engine feature, checked with
// WebAssembly.validate. Modes: table (default), --json, --markdown, --require LIST,
// --forbid LIST, --check-html, --check-doc FILE, --chrome EXE [--chrome-no-sandbox].
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROBES_FILE = path.join(HERE, 'feature-probes.json');
export const PROBES_HTML = path.join(HERE, 'feature-probe.html');

export function loadProbes() {
  return JSON.parse(readFileSync(PROBES_FILE, 'utf8'));
}

export function hexToBytes(hex) {
  if (!/^(?:[0-9a-f]{2})+$/.test(hex)) throw new Error('bad probe hex: ' + hex);
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

export function runProbes(probes) {
  return probes.map((p) => ({ name: p.name, ok: WebAssembly.validate(hexToBytes(p.hex)) }));
}

export function engineLabel() {
  return 'Node ' + process.versions.node;
}

export function markdownRow(engine, results) {
  return '| ' + engine + ' | ' + results.map((r) => (r.ok ? 'yes' : 'no')).join(' | ') + ' |';
}

export function embeddedProbes(html) {
  const m = /<script type="application\/json" id="wb-probes">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('feature-probe.html has no wb-probes JSON script');
  return JSON.parse(m[1]);
}

function cells(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

function checkHtml(probes) {
  const embedded = embeddedProbes(readFileSync(PROBES_HTML, 'utf8'));
  if (JSON.stringify(embedded) !== JSON.stringify(probes)) {
    console.error('feature-probe.html: embedded probes differ from feature-probes.json');
    return 1;
  }
  console.log(`feature-probe.html: embedded probes match feature-probes.json (${probes.length} probes)`);
  return 0;
}

// checkDoc verifies the probe table header of FILE and the row of this Node major version.
function checkDoc(file, results) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const header = lines.find((l) => l.startsWith('| Engine |'));
  if (!header) {
    console.error(`${file}: no probe table header starting with "| Engine |"`);
    return 1;
  }
  const names = cells(header).slice(1);
  if (names.join(',') !== results.map((r) => r.name).join(',')) {
    console.error(`${file}: probe table columns ${names.join(', ')} differ from feature-probes.json`);
    return 1;
  }
  const major = process.versions.node.split('.')[0];
  const row = lines.find((l) => l.startsWith(`| Node ${major}.`));
  if (!row) {
    console.log(`${file}: no row for Node ${major}; skipped`);
    return 0;
  }
  const got = cells(row).slice(1).map((c) => c.split(/\s+/)[0]);
  const wrong = results.filter((r, i) => got[i] !== (r.ok ? 'yes' : 'no')).map((r) => r.name);
  if (wrong.length > 0) {
    console.error(`${file}: Node ${major} row disagrees with this engine for: ${wrong.join(', ')}`);
    return 1;
  }
  console.log(`${file}: Node ${major} row matches this engine`);
  return 0;
}

// runChrome opens feature-probe.html headless with --dump-dom and parses the results block.
function runChrome(exe, noSandbox) {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'wasbas-chrome-'));
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + profile];
  if (noSandbox) args.push('--no-sandbox');
  args.push('--dump-dom', pathToFileURL(PROBES_HTML).href);
  try {
    const dom = execFileSync(exe, args, { encoding: 'utf8', timeout: 60000, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
    const m = /<pre id="wb-results">([\s\S]*?)<\/pre>/.exec(dom);
    if (!m) throw new Error('Chrome output has no wb-results block');
    const text = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    return JSON.parse(text);
  } finally {
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // Chrome can hold profile files for a moment; the temp directory is then left behind.
    }
  }
}

function printTable(report, probes) {
  console.log(`WasBas feature probes on ${report.engine}${report.v8 ? ' (V8 ' + report.v8 + ')' : ''}`);
  const width = Math.max(...probes.map((p) => p.name.length));
  report.results.forEach((r, i) => {
    console.log(`  ${r.name.padEnd(width)}  ${r.ok ? 'yes' : 'no '}  ${probes[i] ? probes[i].meaning : ''}`);
  });
}

function checkRequirements(results, required, forbidden) {
  const ok = new Map(results.map((r) => [r.name, r.ok]));
  const problems = [];
  for (const name of [...required, ...forbidden]) if (!ok.has(name)) problems.push(`unknown probe ${name}`);
  for (const name of required) if (ok.get(name) === false) problems.push(`${name} is required but not supported`);
  for (const name of forbidden) if (ok.get(name) === true) problems.push(`${name} is supported but expected to be unsupported`);
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    return 1;
  }
  if (required.length > 0 || forbidden.length > 0) console.log('feature-probe: requirements met');
  return 0;
}

export function main(argv) {
  const opts = { json: false, markdown: false, checkHtml: false, checkDoc: null, chrome: null, noSandbox: false, require: [], forbid: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '--json') opts.json = true;
    else if (arg === '--markdown') opts.markdown = true;
    else if (arg === '--check-html') opts.checkHtml = true;
    else if (arg === '--check-doc') opts.checkDoc = value();
    else if (arg === '--chrome') opts.chrome = value();
    else if (arg === '--chrome-no-sandbox') opts.noSandbox = true;
    else if (arg === '--require') opts.require = value().split(',').filter(Boolean);
    else if (arg === '--forbid') opts.forbid = value().split(',').filter(Boolean);
    else throw new Error(`unknown argument ${arg}`);
  }
  const probes = loadProbes();
  if (opts.checkHtml) return checkHtml(probes);
  let report = { engine: engineLabel(), v8: process.versions.v8, results: runProbes(probes) };
  if (opts.chrome) report = runChrome(opts.chrome, opts.noSandbox);
  if (opts.checkDoc) return checkDoc(opts.checkDoc, report.results);
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else if (opts.markdown) console.log(markdownRow(report.engine, report.results));
  else printTable(report, probes);
  return checkRequirements(report.results, opts.require, opts.forbid);
}

const self = fileURLToPath(import.meta.url);
const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
const direct = process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
if (direct) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error('feature-probe: ' + (err && err.message ? err.message : String(err)));
    process.exitCode = 2;
  }
}
