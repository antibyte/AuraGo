// make.mjs - pipeline: data -> assemble -> hex modules (gamebin*.bas of the Glowdigger gallery demo).
// Usage: node make.mjs           regenerate internal/wasbas/examples/glowdigger/gamebin*.bas
//        node make.mjs --check   regenerate into a temp dir and compare; exit 1 on a difference
// Generated intermediates (config.inc, data.inc, tables.inc, game.bin, game.sym) live in a temp dir only.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const demoDir = path.join(root, '..', '..', '..', 'internal', 'wasbas', 'examples', 'glowdigger');
const node = process.execPath;
const run = (args) => execFileSync(node, args, { stdio: 'inherit' });
const check = process.argv.includes('--check');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'glowdigger-'));
let failed = false;
try {
  const asmDir = path.join(tmp, 'asm');
  fs.cpSync(path.join(root, 'asm'), asmDir, { recursive: true });
  fs.writeFileSync(path.join(asmDir, 'config.inc'), 'START_LEVEL equ 0\nDEBUG_OPEN equ 0\nDEBUG_PIPX equ 0\nDEBUG_PIPY equ 0\n');
  run([path.join(here, 'build.mjs'), asmDir]);
  const bin = path.join(tmp, 'game.bin');
  const symFile = path.join(tmp, 'game.sym');
  run([path.join(here, 'z80asm.mjs'), path.join(asmDir, 'game.asm'), '-o', bin, '--sym', symFile]);
  const org = parseInt(/^CODE_ORG = \$([0-9A-F]+)/m.exec(fs.readFileSync(symFile, 'utf8'))[1], 16);
  const outDir = check ? path.join(tmp, 'out') : demoDir;
  fs.mkdirSync(outDir, { recursive: true });
  run([path.join(here, 'mkbas.mjs'), bin, String(org), String(org), outDir]);
  if (check) {
    const gen = fs.readdirSync(outDir).filter((f) => /^gamebin\d*\.bas$/.test(f)).sort();
    const have = fs.readdirSync(demoDir).filter((f) => /^gamebin\d*\.bas$/.test(f)).sort();
    if (gen.join() !== have.join()) { console.error(`make --check: files differ: generated [${gen}] committed [${have}]`); failed = true; }
    for (const f of gen) {
      if (!have.includes(f)) continue;
      // Compare with line endings normalised: autocrlf checkouts hold CRLF, mkbas writes LF.
      const lf = (p) => fs.readFileSync(p, 'latin1').replace(/\r\n/g, '\n');
      if (lf(path.join(outDir, f)) !== lf(path.join(demoDir, f))) { console.error(`make --check: ${f} differs from the committed file`); failed = true; }
    }
    if (!failed) console.log('make --check: ok');
  } else {
    console.log('make: ok');
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
