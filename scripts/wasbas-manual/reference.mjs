// Builds wasbas-dev once into the build's temporary directory and loads the two
// documents the handbook build needs (Part 0 section 5.4). Exactly one trailing
// newline is removed from each output; the raw bytes are kept for the hash.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const MAX_BUFFER = 64 * 1024 * 1024;

export function buildWasbasDev(root, tmpDir) {
  const exe = path.join(tmpDir, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  const r = spawnSync('go', ['build', '-o', exe, './cmd/wasbas-dev'], { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER, windowsHide: true });
  if (r.error) throw new Error(`wasbas-dev: go build ./cmd/wasbas-dev: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`wasbas-dev: go build ./cmd/wasbas-dev failed:\n${r.stderr || r.stdout}`);
  return exe.split(path.sep).join('/');
}

export function runWasbasDev(exe, command) {
  const r = spawnSync(exe, [command], { maxBuffer: MAX_BUFFER, windowsHide: true });
  if (r.error) throw new Error(`wasbas-dev: ${command}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`wasbas-dev: ${command} exited with ${r.status}:\n${r.stderr.toString('utf8')}`);
  const out = r.stdout;
  return out.length && out[out.length - 1] === 0x0a ? out.subarray(0, out.length - 1) : out;
}

/** loadDevData returns {exe, referenceRaw, diagnosticsRaw, reference, diagnostics}. */
export function loadDevData(root, tmpDir) {
  const exe = buildWasbasDev(root, tmpDir);
  const referenceRaw = runWasbasDev(exe, 'reference');
  const diagnosticsRaw = runWasbasDev(exe, 'diagnostics');
  return {
    exe,
    referenceRaw,
    diagnosticsRaw,
    reference: JSON.parse(referenceRaw.toString('utf8')),
    diagnostics: JSON.parse(diagnosticsRaw.toString('utf8')),
  };
}
