    // The two sides of a comparison: where their texts come from, and how they stay up to date.
    //
    //   const side = createDiffSide(source, { take(doc, changes, undone), reload(), signal });
    //   side.known()          what can be shown at once, null when it has to be read
    //   await side.load()     { doc, label, missing, binary, truncated, submodule, raw, mode, … }
    //   side.live             for a file: createDiffLive()
    //   side.stale            what has to happen for the text to be another one: 'git', 'disk', 'file' or '' (never)
    //
    // Sources are those of doc-sources.js.

    // The text of a tab with the line ends of the disk, undefined while it is not what lies there.
    function savedBytes(tab) {
        return tab.modified ? undefined : DOC.joinDiskText(tab.content, tab.eol);
    }

    function createDiffSide(source, { take, reload, signal }) {
        const target = state;
        const live = source.type === 'file' ? createDiffLive(source.path, { take, reload }) : null;
        const withDoc = answer => {
            answer.missing = !!answer.missing;
            if (!answer.doc) answer.doc = target.cmModule.Text.of(String(answer.text || '').split('\n'));
            return answer;
        };
        let last = null;
        return {
            source, live,
            stale: live ? 'file' : source.type === 'disk' ? 'disk' : source.type === 'git' && /^(HEAD|:\d)$/.test(source.ref) ? 'git' : '',
            known() {
                const answer = live ? live.known() : null;
                return answer && withDoc(answer);
            },
            async load() {
                const answer = live ? await live.load() : await loadDocSource(source, { signal, known: last });
                return withDoc(last = answer);
            },
            // The text of a side is another one, and nobody has to read it: it was just written.
            now(answer) {
                last = answer;
                return withDoc(answer);
            },
            dispose() { if (live) live.dispose(); }
        };
    }

    /* ---- What a pair is called ---- */

    function diffSideName(source, answer) {
        if (source.name) return source.name;
        if (source.label) return source.label;
        if (source.type === 'git') return gitVersionLabel(source.ref);
        if (source.type === 'file') return tr('codeStudio.fileNow', 'File now');
        if (source.type === 'disk') return tr('codeStudio.compareDisk', 'On disk');
        return answer && answer.label || '';
    }

    // The names above the two texts. Two files are told apart by their paths.
    function diffNames(tab, left, right) {
        const kind = DIFF.pairKind(tab.left, tab.right);
        if (kind === 'files') return { a: searchResultLabel(tab.left.path), b: searchResultLabel(tab.right.path) };
        if (kind === 'saved') return { a: tr('codeStudio.compareDisk', 'On disk'), b: tr('codeStudio.compareMine', 'Your text') };
        return { a: diffSideName(tab.left, left), b: diffSideName(tab.right, right) };
    }

    function diffTitle(tab) {
        const name = baseName(tab.path);
        switch (tab.left && tab.right ? DIFF.pairKind(tab.left, tab.right) : '') {
            case 'unstaged': case 'staged': case 'head': return tr('codeStudio.gitDiffTab', '{{name}} (changes)', { name });
            case 'conflict': return tr('codeStudio.conflictCompareTab', '{{name}} (both versions)', { name });
            case 'saved': return tr('codeStudio.diffSavedTab', '{{name}} (not saved yet)', { name });
            case 'files': return `${baseName(tab.left.path)} ↔ ${name}`;
            case 'history': case 'versions': {
                const [{ time }] = comparedVersions(tab);
                return time ? `${name} (${time})` : name;
            }
            default: return tab.title || name;
        }
    }
