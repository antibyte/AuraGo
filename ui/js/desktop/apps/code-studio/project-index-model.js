// The list of all files of a workspace and the symbols of the project: the script that collects the names, how its answer is
// read, and the pattern that finds a definition. Pure functions, see project-index-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioProjectIndexModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const INDEX_LIMIT = 50000;       // names
    const INDEX_BYTES = 3900000;     // the server cuts an answer at 4 MiB
    const INDEX_NAME = 'aurago code-studio file index';

    // Folders of dependencies and caches are left out where Git does not decide. What a build puts out comes last, because
    // a folder can be called build and still hold sources.
    const DEPENDENCIES = 'node_modules bower_components .venv venv __pycache__ .tox site-packages .cache .local .cargo .rustup .gradle .m2 .npm .nvm .terraform .next .nuxt .svn .hg';
    const BUILT = 'target dist build out vendor coverage';

    // Runs in sh of any system, also in that of BusyBox. Git names the files of its repositories: tracked and new ones,
    // without ignored ones. find names the rest. A workspace can hold several repositories, also inside of each other.
    // "//index" and "//end" frame the answer, because a login shell can print something first and the end can be cut off.
    //   //in ./sub   the following names lie in this folder
    //   //gone       Git has answered; the following names are in its list, but are no files: deleted ones and submodules
    function indexScript(limit) {
        return `( # ${INDEX_NAME}
exec 2>/dev/null
LC_ALL=C GIT_OPTIONAL_LOCKS=0
export LC_ALL GIT_OPTIONAL_LOCKS
nl='
'
deps='${DEPENDENCIES}'
built='${BUILT}'
files() {
  set -- -name .git
  for name in $deps; do set -- "$@" -o -name "$name"; done
  while IFS= read -r folder; do
    if [ -n "$folder" ]; then set -- "$@" -o -path "$folder"; fi
  done <<END
$inner
END
  find . -type d \\( "$@" -o ${BUILT.split(' ').map(name => `-name ${name}`).join(' -o ')} \\) -prune -o \\( -type f -o -type l \\) ! -name .git ! -name "*$nl*" -print
  find . -type d \\( "$@" \\) -prune -o \\( -type f -o -type l \\) \\( ${BUILT.split(' ').map(name => `-path '*/${name}/*'`).join(' -o ')} \\) ! -name .git ! -name "*$nl*" -print
}
repository() {
  printf '//in %s\\n' "$1"
  if (cd "$1" && git -c core.quotePath=false ls-files -co --exclude-standard); then
    echo //gone
    (cd "$1" && git -c core.quotePath=false ls-files -d
      git -c core.quotePath=false ls-files -s | sed -n 's/^160000 [0-9a-f]* [0-9][[:space:]]//p')
  else
    (cd "$1" && inner= && files)
  fi
}
set -- -name "*$nl*"
for name in $deps $built; do set -- "$@" -o -name "$name"; done
repositories=$(find . -maxdepth 6 \\( "$@" \\) -prune -o -name .git -prune -print | sed 's,/\\.git$,,' | sort | head -n 100)
{
  echo '//index 1'
  case "$nl$repositories$nl" in
    *"$nl.$nl"*) ;;
    *)
      inner=$(printf '%s\\n' "$repositories" | sed 's/[][*?\\\\]/\\\\&/g')
      echo '//in .'
      files ;;
  esac
  while IFS= read -r folder; do
    if [ -n "$folder" ]; then repository "$folder"; fi
  done <<END
$repositories
END
  echo '//end'
} | head -n ${limit || INDEX_LIMIT} | head -c ${INDEX_BYTES}
)`;
    }

    // Git puts names with special characters into quotation marks. Those with a line break or a control character are left
    // out: nobody can type them, and no list can show them.
    function plainName(line) {
        if (line[0] !== '"') return line.startsWith('./') ? line.slice(2) : line;
        const inner = line.slice(1, -1);
        const backslash = String.fromCharCode(92);
        let name = '';
        for (let i = 0; i < inner.length; i += 1) {
            if (inner[i] !== backslash) { name += inner[i]; continue; }
            i += 1;
            if (inner[i] !== '"' && inner[i] !== backslash) return '';
            name += inner[i];
        }
        return name;
    }

    // Reads the answer in steps, so that a list of 50,000 names does not hold up the page: read(lines) returns true when the
    // end is reached, result() then has { paths, repositories, partial }, or null when the answer is not one of the script.
    function indexReader(output) {
        const text = String(output || '');
        const begin = /(?:^|\n)\/\/index 1\r?\n/.exec(text);
        const paths = new Set();
        const repositories = [];
        let at = begin ? begin.index + begin[0].length : text.length;
        let folder = '';
        let gone = false;
        let complete = false;
        const take = line => {
            if (line === '//end') { complete = true; return; }
            if (line === '//gone') { gone = true; repositories.push(folder.slice(0, -1)); return; }
            if (line.startsWith('//in ')) {
                folder = line === '//in .' ? '' : line.slice(7) + '/';
                gone = false;
                return;
            }
            const name = plainName(line);
            if (!name || name.endsWith('/')) return; // A repository inside of this one has a list of its own.
            if (gone) paths.delete(folder + name);
            else paths.add(folder + name);
        };
        return {
            read(lines) {
                for (let left = lines || Infinity; left > 0 && at < text.length && !complete; left -= 1) {
                    const end = text.indexOf('\n', at);
                    if (end < 0) { at = text.length; break; } // The last line is cut off.
                    const line = text[end - 1] === '\r' ? text.slice(at, end - 1) : text.slice(at, end);
                    at = end + 1;
                    if (line) take(line);
                }
                return complete || at >= text.length;
            },
            result: () => (begin ? { paths: Array.from(paths), repositories, partial: !complete } : null)
        };
    }

    function readIndex(output) {
        const reader = indexReader(output);
        reader.read();
        return reader.result();
    }

    /* ---- Symbols ---- */

    const WORD = '[A-Za-z0-9_$]';
    const DEFINES = ['func', 'function', 'fn', 'def', 'class', 'interface', 'struct', 'enum', 'trait', 'type', 'const', 'let', 'var', 'val', 'sub', 'property', 'module', 'namespace', 'typedef', '#define'];

    // An extended regular expression as grep -E reads it. It finds the lines that define a name with the query in it, or, with
    // loose, with the letters of the query in order. A line is only a candidate: the rules of its language decide.
    function symbolPattern(query, loose) {
        const word = String(query || '').split(/[.#:\s]+/).pop().replace(/[^\p{L}\p{N}_$]/gu, '');
        if (word.length < 2) return '';
        const letters = Array.from(word, letter => (letter === '$' ? '[$]' : letter));
        const name = `${WORD}*${letters.join(loose ? WORD + '*' : '')}${WORD}*`;
        // The second half is a function in C: the type at the beginning of the line, then the name.
        return `(^|[^A-Za-z0-9_$])(${DEFINES.join('|')})[*]?[[:space:]]+([(][^)]*[)][[:space:]]*)?${name}|^[A-Za-z_][A-Za-z0-9_ *]*[ *]${name}[[:space:]]*[(]`;
    }

    // "func (s *Store) Put(" belongs to Store.
    function receiverOf(line) {
        const match = /^\s*func\s+\(\s*(?:[A-Za-z_]\w*\s+)?\*?\s*([A-Za-z_]\w*)/.exec(line);
        return match ? match[1] : '';
    }

    // hits: the answer of the search. rulesFor(path) returns the rules of the outline: [{ kind, regex }].
    function symbolsFromHits(hits, rulesFor) {
        const symbols = [];
        (hits || []).forEach(hit => {
            const line = String(hit.preview || '');
            for (const rule of rulesFor(hit.path) || []) {
                const match = rule.regex.exec(line);
                if (!match) continue;
                symbols.push({ name: match[1], kind: rule.kind, container: receiverOf(line), path: hit.path, line: hit.line, column: Math.max(1, line.indexOf(match[1]) + 1) });
                break;
            }
        });
        return symbols;
    }

    const LSP_KINDS = { 5: 'class', 6: 'function', 9: 'function', 12: 'function', 10: 'type', 11: 'type', 23: 'type', 26: 'type' };

    // The answer of workspace/symbol. gopls writes "Store.Put" into the name and the package into the container.
    function symbolsFromServer(list, pathForUri) {
        return (Array.isArray(list) ? list : []).map(item => {
            const path = item && item.location && pathForUri(item.location.uri);
            const start = path && item.location.range && item.location.range.start;
            if (!start || !item.name) return null;
            const parts = String(item.name).replace(/\(.*$/, '').split('.');
            const name = parts.pop();
            return { name, kind: LSP_KINDS[item.kind] || 'variable', container: parts.pop() || '', path, line: start.line + 1, column: start.character + 1 };
        }).filter(Boolean);
    }

    // One entry per place, the first source wins.
    function mergeSymbols(...lists) {
        const known = new Set();
        return lists.flat().filter(symbol => {
            const key = `${symbol.path}:${symbol.line}:${symbol.name}`;
            if (known.has(key)) return false;
            known.add(key);
            return true;
        });
    }

    return { INDEX_LIMIT, INDEX_NAME, indexScript, indexReader, readIndex, symbolPattern, symbolsFromHits, symbolsFromServer, mergeSymbols };
});
