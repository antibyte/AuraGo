import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { adaptLoadingChipCss } from './adapt-loading-chip-visibility.mjs';

const sourcePath = process.argv[2];
assert.ok(sourcePath, 'pass the pinned style.css path or - for stdin');
const source = sourcePath === '-'
    ? await new Promise((resolve, reject) => {
        const chunks = [];
        process.stdin.on('data', chunk => chunks.push(chunk));
        process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        process.stdin.on('error', reject);
    })
    : await readFile(sourcePath, 'utf8');

const adapted = adaptLoadingChipCss(source);
assert.match(adapted, /--text-secondary: rgba\(232, 234, 237, 0\.86\);/);
assert.match(adapted, /#command-dock \.location-toolbar-label \{[^}]*color: rgba\(206, 232, 239, 0\.86\);/);
assert.match(adapted, /#command-dock \.dock-label-icon \{[^}]*background: var\(--text-dim\);/);
assert.match(adapted, /--text-dim: rgba\(232, 234, 237, 0\.78\);/);
assert.match(adapted, /opacity: 0;\n  visibility: hidden;\n  pointer-events: none;/);
assert.match(adapted, /#traffic-sync-chip\.visible,[\s\S]*?opacity: 1;\n  visibility: visible;/);
assert.match(adapted, /visibility 0s linear 0\.22s/);
assert.match(adapted, /transition-delay: 0s;/);
assert.throws(() => adaptLoadingChipCss(source.replace('--text-dim:', '--text-muted:')), /Pinned upstream changed/);
console.log('Gods Eye HUD source adapter: high-contrast labels and hidden inactive status chips passed.');
