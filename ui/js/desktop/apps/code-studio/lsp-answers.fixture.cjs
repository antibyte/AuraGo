// The recorded answers of the real language servers for the Node tests. Not a part of the bundle.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '../../../../testdata/code-studio-lsp');

// { language, path, text, capabilities, hintMethod, documentSymbol, references, … }, see README.md beside the files.
function recorded(language) {
    return Object.assign({ language }, JSON.parse(fs.readFileSync(path.join(DIR, language + '.json'), 'utf8')));
}

module.exports = { recorded };
