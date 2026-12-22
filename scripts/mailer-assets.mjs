// The Mailer's script and style URLs, read from the desktop module loader so the
// browser checks follow the app when its files change.
import {readFile} from 'node:fs/promises';

const loader = await readFile(new URL('../ui/js/desktop/core/module-loader.js', import.meta.url), 'utf8');
const start = loader.indexOf("'mailer': {");
if (start < 0) throw new Error('mailer entry not found in module-loader.js');
const entry = loader.slice(start, loader.indexOf('},', start));

export const mailerScripts = [...entry.matchAll(/'(\/js\/[^']+\.js)'/g)].map(match => match[1]);
export const mailerStyles = [...entry.matchAll(/'(\/css\/[^']+\.css)'/g)].map(match => match[1]);
if (!mailerScripts.length || !mailerStyles.length) throw new Error('mailer entry in module-loader.js lists no files');
