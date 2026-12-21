// Generate or check the saved-model block pins offline. Only the exact reviewed GGUF is accepted.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';

const file = process.env.WASBAS_GGUF_TEST_MODEL;
if (!file) throw new Error('Set WASBAS_GGUF_TEST_MODEL to the pinned LFM3-1.7B-Q4_K_M.gguf');
const target = new URL('../../ui/js/wasbas/gguf-blocks.json', import.meta.url);
const blockSize = 16 * 1024 * 1024;
const expected = '3793e1e6e2266919d6e015287221b41100175a98eddaba92e111aed3b05c93c4';
const hash = createHash('sha256');
const blocks = [];
let size = 0;
for await (const bytes of createReadStream(file, { highWaterMark: blockSize })) {
  if (size % blockSize) throw new Error('Short read before the final block');
  size += bytes.length;
  hash.update(bytes);
  blocks.push(createHash('sha256').update(bytes).digest('hex'));
}
if (size !== 1099627808 || hash.digest('hex') !== expected) throw new Error('Unexpected GGUF size or SHA-256');
const pins = JSON.stringify({ size, digest: expected, blockSize, blocks }, null, 2) + '\n';
if (process.argv.includes('--write')) await writeFile(target, pins);
else if ((await readFile(target, 'utf8')).replaceAll('\r\n', '\n') !== pins) throw new Error('GGUF block pins differ');
console.log('Verified the full GGUF and ' + blocks.length + ' block hashes.');
