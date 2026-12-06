// mkbas.mjs - write a binary as WasBas hex modules (gamebin.bas, gamebin2.bas, ...)
// Usage: node mkbas.mjs <game.bin> <org> <start> <out-dir>
import fs from 'node:fs';
import path from 'node:path';

const [binPath, orgArg, startArg, outDir] = process.argv.slice(2);
if (!outDir) { console.error('usage: node mkbas.mjs <game.bin> <org> <start> <out-dir>'); process.exit(2); }
const bin = fs.readFileSync(binPath);
const org = Number(orgArg), start = Number(startArg);
const LINES_PER_FILE = 270;
const total = Math.ceil(bin.length / 64);
const files = Math.max(1, Math.ceil(total / LINES_PER_FILE));
const hex = (b) => [...b].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('');

for (let f = 0; f < files; f++) {
  const name = f === 0 ? 'gamebin' : `gamebin${f + 1}`;
  const sub = f === 0 ? 'LoadGame' : `LoadGame${f + 1}`;
  const helper = f === 0 ? 'GbHex' : `GbHex${f + 1}`;
  const L = [];
  L.push(`' ${name}.bas - the GLOWDIGGER game binary as hex text (part ${f + 1} of ${files})`);
  L.push(`' GENERATED from scripts/wasbas/glowdigger/asm by scripts/wasbas/glowdigger/tools/mkbas.mjs - do not edit by hand. ${bin.length} bytes at address ${org}.`);
  if (f + 1 < files) L.push(`Import Gamebin${f + 2}`);
  L.push('');
  if (f === 0) {
    L.push(`Public Const GAME_ORG = ${org}`);
    L.push(`Public Const GAME_START = ${start}`);
    L.push('');
  }
  L.push(`' ${sub} copies this part of the game into mem.`);
  L.push(`Public Sub ${sub}(mem() As Integer)`);
  for (let i = f * LINES_PER_FILE; i < Math.min(total, (f + 1) * LINES_PER_FILE); i++) {
    const chunk = Buffer.alloc(64);
    bin.copy(chunk, 0, i * 64, Math.min(bin.length, i * 64 + 64));
    L.push(`    ${helper} mem, ${org + i * 64}, "${hex(chunk)}"`);
  }
  if (f + 1 < files) L.push(`    LoadGame${f + 2} mem`);
  L.push('End Sub');
  L.push('');
  L.push(`' ${helper} decodes one line of 64 hex byte pairs into mem from address at.`);
  L.push(`Sub ${helper}(mem() As Integer, at As Integer, text As String)`);
  L.push('    Dim i As Integer, hi As Integer, lo As Integer');
  L.push('    For i = 0 To 63');
  L.push('        hi = Asc(Mid(text, i * 2 + 1, 1)) - 48');
  L.push('        lo = Asc(Mid(text, i * 2 + 2, 1)) - 48');
  L.push('        If hi > 9 Then hi = hi - 7');
  L.push('        If lo > 9 Then lo = lo - 7');
  L.push('        mem(at + i) = hi * 16 + lo');
  L.push('    Next');
  L.push('End Sub');
  fs.writeFileSync(path.join(outDir, name + '.bas'), L.join('\n') + '\n');
}
console.log(`mkbas: ${bin.length} bytes -> ${files} file(s)`);
