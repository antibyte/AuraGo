    // What the rows of a patch look like: the colours of the code, the words that differ, the head of a file, the row for lines
    // that are left out and the sentences for what has no lines. They look like those of a comparison (diff-rows.js).

    const PATCH = window.CodeStudioPatchModel;
    const PATCH_PORTION = 120;      // rows that get their colours together
    const PATCH_CONTEXT = 160;      // rows above them that are read along: a comment can have begun there
    const PATCH_COLOUR_WIDTH = 2000; // signs; a longer line is written by a program

    // { spans(row), parts(row) }: [{ from, to, role }] and [[from, to]] inside of a line. Worked out when it comes into sight.
    function createPatchColours(cm, patch) {
        const { rows, files } = patch;
        const portions = new Set();
        const spans = new Map();
        const parts = new Map();
        const readable = ({ kind, text }) => kind === 'line' && text.length <= PATCH_COLOUR_WIDTH;

        // Both texts of a part are read, each with its own lines. A line that is in both takes the colours of the new one.
        function colour({ part, file }, portion) {
            const language = languageForPath(files[file].path);
            const first = part.from + portion * PATCH_PORTION;
            const last = Math.min(part.to, first + PATCH_PORTION);
            ['del', 'add'].forEach(own => {
                const other = own === 'del' ? 'add' : 'del';
                const wanted = index => (own === 'del' ? rows[index].tone === 'del' : rows[index].tone !== 'del');
                const lines = [];
                let some = false;
                for (let index = Math.max(part.from, first - PATCH_CONTEXT); index < last; index += 1) {
                    if (rows[index].kind !== 'line' || rows[index].tone === other) continue;
                    lines.push(index);
                    some = some || (index >= first && wanted(index));
                }
                if (!some) return;
                const found = highlightText(cm, lines.map(index => (readable(rows[index]) ? rows[index].text : '')).join('\n'), language);
                let place = 0;
                let start = 0;
                lines.forEach(index => {
                    const { length } = readable(rows[index]) ? rows[index].text : '';
                    const end = start + length;
                    while (place < found.length && found[place].to <= start) place += 1;
                    if (index >= first && wanted(index)) {
                        const list = [];
                        for (let at = place; at < found.length && found[at].from < end; at += 1) {
                            const { from, to, role } = found[at];
                            if (role !== 'plain') list.push({ from: Math.max(from, start) - start, to: Math.min(to, end) - start, role });
                        }
                        spans.set(index, list);
                    }
                    start = end + 1;
                });
            });
        }

        function compare({ from, middle, to }) {
            const [before, after] = [[from, middle], [middle, to]].map(([start, end]) => rows.slice(start, end).filter(({ kind }) => kind === 'line').map(({ text }) => text));
            const found = before.length && after.length ? peekEmphasis(before.join('\n'), after.join('\n')) : [[], []];
            [[from, before], [middle, after]].forEach(([start, lines], side) => {
                let [place, row] = [0, start];
                lines.forEach(text => {
                    while (rows[row].kind !== 'line') row += 1;
                    const [begin, end] = [place, place + text.length];
                    parts.set(row, found[side].filter(([left, right]) => left < end && right > begin).map(([left, right]) => [Math.max(left, begin) - begin, Math.min(right, end) - begin]));
                    place = end + 1;
                    row += 1;
                });
            });
        }

        return {
            spans(index) {
                const row = rows[index];
                if (row.kind !== 'line') return [];
                const portion = Math.floor((index - row.part.from) / PATCH_PORTION);
                const name = `${row.part.from}/${portion}`;
                if (!portions.has(name)) {
                    portions.add(name);
                    colour(row, portion);
                }
                return spans.get(index) || [];
            },
            parts(index) {
                const { change } = rows[index];
                if (!change) return [];
                if (!parts.has(index)) compare(change);
                return parts.get(index) || [];
            }
        };
    }

    /* ---- Rows that are no code ---- */

    // The sentence of a row of the kind "note".
    function patchNoteText({ note }, { modes, status }) {
        return {
            mode: () => diffModeText(...modes),
            binary: () => `${tr('codeStudio.diffBinarySame', 'A binary file')}. ${tr('codeStudio.diffBinaryHint', 'It has no lines that could be compared.')}`,
            renamed: () => (status === 'copied' ? tr('codeStudio.patchCopied', 'A copy without any change') : tr('codeStudio.diffRenamed', 'Only the name has changed')),
            empty: () => (status === 'deleted' ? tr('codeStudio.diffGoneEmpty', 'An empty file was deleted') : tr('codeStudio.diffNewEmpty', 'A new file without any text')),
            'no-end': () => tr('codeStudio.patchNoEnd', 'No line break at the end of the file'),
            cut: () => tr('codeStudio.patchCut', 'The changes are too large and end here.')
        }[note]();
    }

    // "12 lines left out" with the function that Git names for the lines below it. Where they can be seen it is a button.
    function drawPatchSkip({ count, text }, canShow) {
        const row = document.createElement('div');
        row.className = 'cs-diff-fold';
        const says = countedText('codeStudio.patchSkipped', ['1 line left out', '1 line left out', '{{count}} lines left out'], count);
        const inside = `<span class="cs-diff-fold-count">${esc(says)}</span>${text ? `<code>${markedHTML(text)}</code>` : ''}`;
        const show = tr('codeStudio.patchShowSkipped', 'Show them in the comparison');
        row.innerHTML = `<div class="cs-diff-fold-room"><span class="cs-diff-fold-ways"></span>${canShow
            ? `<button type="button" class="cs-diff-fold-all" data-patch-skip title="${esc(show)}" aria-label="${esc(`${says}. ${show}`)}">${inside}</button>` : `<span class="cs-diff-fold-all">${inside}</span>`}</div>`;
        return row;
    }

    const PATCH_LETTERS = { added: 'A', deleted: 'D', renamed: 'R', copied: 'C' };

    // The head of a file: its name folds the lines below it. acts: [{ id, icon, title }], the buttons at its end.
    function drawPatchFile(file, index, open, acts) {
        const head = document.createElement('div');
        head.className = 'cs-patch-file';
        head.dataset.patchFile = index;
        const letter = PATCH_LETTERS[file.status];
        head.dataset.gitKind = letter ? GIT_MODEL.statusKind(letter) : '';
        const { name, folder } = GIT_MODEL.splitPath(file.path);
        const from = file.from && GIT_MODEL.splitPath(file.from);
        const before = !from ? '' : `<span class="cs-patch-from">${signHTML(from.folder === folder ? from.name : file.from)}</span>${csIcon('arrow-right', 12)}`;
        head.innerHTML = `<div class="cs-patch-file-room"><button type="button" class="cs-patch-fold" data-patch-fold title="${esc(signName(file.from ? `${file.from} \u2192 ${file.path}` : file.path))}">
                <span class="cs-patch-chevron">${csIcon('chevron-down', 14)}</span><span class="cs-git-badge">${fileBadge(name)}</span>${before}<b class="cs-patch-name">${fileNameHTML(name)}</b><span class="cs-git-folder">${signHTML(folder)}</span></button>
            ${letter ? `<span class="cs-patch-state">${esc(gitStatusText({}, letter))}</span>` : ''}<span class="cs-git-numbers" dir="ltr"></span>
            <span class="cs-patch-acts">${acts.map(({ id, icon, title }) => `<button type="button" class="cs-iconbtn is-small" data-patch-act="${id}" title="${esc(title)}" aria-label="${esc(`${title}: ${signName(file.path)}`)}">${csIcon(icon, 14)}</button>`).join('')}</span></div>`;
        if (!file.cut) drawLineNumbers(head.querySelector('.cs-git-numbers'), { added: file.added, deleted: file.removed });
        return foldPatchFile(head, open);
    }

    function foldPatchFile(head, open) {
        setAttribute(head.querySelector('[data-patch-fold]'), 'aria-expanded', String(open));
        head.classList.toggle('is-shut', !open);
        return head;
    }
