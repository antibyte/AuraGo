// An opaque Desktop sandbox can load signed sibling scripts, but cannot fetch
// their bytes or start a module worker at the parent origin. Keep the work
// inside a local blob worker. Only load the engine on the first OpenSCAD job.
import { gzipSync } from 'node:zlib';

function replaceBlock(text, start, end, replacement) {
  const from = text.indexOf(start), to = text.indexOf(end, from + start.length);
  if (from < 0 || to < 0 || text.lastIndexOf(start) !== from) throw Error('OpenSCAD adapter drift: ' + start);
  return text.slice(0, from) + replacement + text.slice(to);
}

function localScript(name, key) {
  if (window[key]) return Promise.resolve(window[key]);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(name, document.baseURI).href;
    script.onload = () => window[key] ? resolve(window[key]) : reject(Error('Invalid ' + name));
    script.onerror = () => reject(Error('Cannot load ' + name));
    document.head.appendChild(script);
  });
}

function workerBytes(encoded) {
  if (!encoded) throw Error('OpenSCAD companion unavailable');
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const bytes = atob(encoded), result = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) result[i] = bytes.charCodeAt(i);
  return result;
}

export function buildOpenSCAD(read, outputs, patch) {
  // A classic blob worker inherits the opaque frame's policy. Module workers
  // would need a separate cross-origin module fetch even for the blob URL.
  let glue = patch(read('openscad.js').toString('utf8'), 'export default OpenSCAD;', '');
  glue = patch(glue, 'import.meta.url', 'self.location.href');
  const wasm = gzipSync(read('openscad.wasm'), {level: 9});
  wasm[9] = 255; // Platform-independent gzip OS field.
  const archives = {};
  for (const suffix of ['fonts', 'lib-MCAD', 'lib-BOSL', 'lib-BOSL2', 'lib-NopSCADlib']) {
    const name = 'openscad-' + suffix + '.zip';
    archives[name] = read(name).toString('base64');
  }
  let worker = read('nasscad-openscad-worker.js').toString('utf8');
  worker = patch(worker, "import OpenSCAD from './openscad.js?v=2026.07.26-rounding2';", glue);
  worker = replaceBlock(worker, "  const url = new URL('openscad.wasm", '  return wasmMod;', [
    '  const stream = new Blob([workerBytes(packedWasm)]).stream().pipeThrough(new DecompressionStream("gzip"));',
    '  wasmMod = await WebAssembly.compile(await new Response(stream).arrayBuffer());',
    ''
  ].join('\n'));
  worker = replaceBlock(worker, "  let g = '';", '  const pick =', '  const g = OpenSCAD.toString();\n');
  worker = replaceBlock(worker, '      const res = await fetch(new URL(name', '    })().catch', '      return readZip(workerBytes(packedFiles[name]).buffer);\n');
  worker = patch(worker, 'locateFile: f => new URL(f, import.meta.url).toString()', 'locateFile: f => f');
  // Keep the upstream module and worker readable in the delivered source.
  const source = [workerBytes.toString().replaceAll('\r\n', '\n'), 'const packedFiles = ' + JSON.stringify(archives) + ';',
    'const packedWasm = "' + wasm.toString('base64') + '";', worker].join('\n');
  outputs.set('nasscad-openscad-worker.js', Buffer.from(
    '// NASSCAD OpenSCAD worker. The original notices and build recipe accompany this file.\n' +
    'window.auragoOpenSCADWorker = function () {\n' +
    '  const url = URL.createObjectURL(new Blob([' + JSON.stringify(source) + '], {type:"text/javascript"}));\n' +
    '  try { return new Worker(url); } finally { URL.revokeObjectURL(url); }\n};\n'));
  const examples = JSON.parse(read('openscad-examples.json'));
  if (!examples.examples?.Basics?.['CSG.scad']?.t) throw Error('OpenSCAD examples missing');
  outputs.set('nasscad-openscad-examples.js', Buffer.from('window.auragoOpenSCADExamples = ' + JSON.stringify(examples.examples) + ';\n'));

  let ui = read('nasscad-openscad.js').toString('utf8');
  ui = patch(ui, '  var officialData = null;', '  ' + localScript.toString().replaceAll('\r\n', '\n') + '\n  var workerFactory = null, officialData = null;');
  ui = replaceBlock(ui, '    var p = officialData ||', '    p.catch(', "    var p = officialData || (officialData = localScript('nasscad-openscad-examples.js', 'auragoOpenSCADExamples'));\n");
  ui = patch(ui, "new Worker('nasscad-openscad-worker.js?v=20261123-rounding2', { type: 'module' })", 'window.auragoOpenSCADWorker()');
  ui = replaceBlock(ui, '      try { getWorker().postMessage(job); }', '    });\n  }', [
    "      if (!workerFactory) workerFactory = localScript('nasscad-openscad-worker.js', 'auragoOpenSCADWorker').catch(function (err) { workerFactory = null; throw err; });",
    '      workerFactory.then(function () { if (pending.has(id)) getWorker().postMessage(job); })',
    '        .catch(function (error) { pending.delete(id); resolve({ done: true, error: error.message }); });',
    ''
  ].join('\n'));
  outputs.set('nasscad-openscad.js', Buffer.from(ui));
}
