    // Numbers in the language of the page: counts, sizes and "3 matches in 2 files".

    // Making one costs more than a hundred numbers, and a long list asks for thousands.
    const numberFormats = new Map();

    function formatNumber(value, options) {
        const key = `${document.documentElement.lang}|${options ? JSON.stringify(options) : ''}`;
        if (!numberFormats.has(key)) numberFormats.set(key, new Intl.NumberFormat(document.documentElement.lang || undefined, options));
        return numberFormats.get(key).format(value);
    }

    function formatBytes(size) {
        const units = ['desktop.bytes', 'desktop.kib', 'desktop.mib', 'desktop.gib', 'desktop.tib'];
        let count = Number(size || 0);
        let unit = 0;
        for (; count >= 1023.95 && unit < units.length - 1; unit += 1) count /= 1024;
        return tr(units[unit], undefined, { count: formatNumber(count, { maximumFractionDigits: 1 }) });
    }

    // Lines that are new and lines that are gone, in .cs-git-numbers, and the same as words. Zero is no news.
    function lineNumbersHTML(added, removed) {
        return (added ? `<b>+${formatNumber(added)}</b>` : '') + (removed ? `<i>−${formatNumber(removed)}</i>` : '');
    }

    function lineNumbersText(added, removed) {
        return added || removed ? tr('codeStudio.diffCounts', 'Lines: {{added}} added, {{removed}} removed', { added: formatNumber(added), removed: formatNumber(removed) }) : '';
    }

    // Numbers of things in files, as words: key + "One" for one thing, key + "OneFile" for several in one file, else key.
    // texts: the English for these three. More things than files are never counted, so one thing means one file.
    function countedText(key, texts, count, files, vars) {
        const [name, text] = count === 1 ? [key + 'One', texts[0]] : files === 1 ? [key + 'OneFile', texts[1]] : [key, texts[2]];
        return tr(name, text, Object.assign({ count: formatNumber(count), files: formatNumber(files) }, vars));
    }
