    // Numbers in the language of the page: counts, sizes and "3 matches in 2 files".

    function formatNumber(value, options) {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, options).format(value);
    }

    function formatBytes(size) {
        const units = ['desktop.bytes', 'desktop.kib', 'desktop.mib', 'desktop.gib', 'desktop.tib'];
        let count = Number(size || 0);
        let unit = 0;
        for (; count >= 1023.95 && unit < units.length - 1; unit += 1) count /= 1024;
        return tr(units[unit], undefined, { count: formatNumber(count, { maximumFractionDigits: 1 }) });
    }

    // Numbers of things in files, as words: key + "One" for one thing, key + "OneFile" for several in one file, else key.
    // texts: the English for these three. More things than files are never counted, so one thing means one file.
    function countedText(key, texts, count, files, vars) {
        const [name, text] = count === 1 ? [key + 'One', texts[0]] : files === 1 ? [key + 'OneFile', texts[1]] : [key, texts[2]];
        return tr(name, text, Object.assign({ count: formatNumber(count), files: formatNumber(files) }, vars));
    }
