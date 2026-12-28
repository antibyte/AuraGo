import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { adaptLoadingChipCss } from './adapt-loading-chip-visibility.mjs';

const root = path.resolve(process.argv[2] || '/app');
const stylePath = path.join(root, 'style.css');
await writeFile(stylePath, adaptLoadingChipCss(await readFile(stylePath, 'utf8')));
